package ai.sajo.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioPlaybackCaptureConfiguration;
import android.media.AudioRecord;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

public final class DeviceRecorder extends Service {
    private static final String STOP = "ai.sajo.studio.STOP_DEVICE_RECORDING";
    private static final int NOTIFICATION_ID = 41;
    private static final int WAIT_MS = 45000;
    static volatile String status = "idle";
    static volatile boolean stopRequested;
    static volatile boolean waitingForVideo;
    private static volatile boolean discard;
    private static boolean serviceRequested;
    private static byte[] completedTake;
    private volatile MediaProjection projection;
    private volatile AudioRecord recorder;
    private PendingIntent returnToStudio;
    private PendingIntent stopTake;
    private boolean timedTake;

    static synchronized byte[] take() {
        byte[] result = completedTake;
        completedTake = null;
        return result;
    }

    static boolean busy() {
        return "starting".equals(status) || "armed".equals(status) || "recording".equals(status);
    }

    static synchronized boolean prepare() {
        if (busy()) return false;
        completedTake = null;
        stopRequested = false;
        waitingForVideo = false;
        discard = false;
        serviceRequested = false;
        status = "starting";
        return true;
    }

    static synchronized boolean requestService() {
        if (stopRequested || !"starting".equals(status) || serviceRequested) return false;
        serviceRequested = true;
        return true;
    }

    static synchronized void cancel() {
        stopRequested = true;
        discard = true;
        completedTake = null;
        if (!serviceRequested) status = "idle";
    }

    private static synchronized void finish(byte[] bytes, String failure) {
        serviceRequested = false;
        if (discard) status = "idle";
        else if (bytes != null) {
            completedTake = bytes;
            status = "ready";
        } else status = failure;
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            if (recorder != null || projection != null) stopRequested = true;
            else if (!busy()) stopSelf();
            return START_NOT_STICKY;
        }
        if (Build.VERSION.SDK_INT < 29 || intent == null || stopRequested) {
            finish(null, "error:Device audio was cancelled or is unavailable.");
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            NotificationManager notifications = getSystemService(NotificationManager.class);
            notifications.createNotificationChannel(new NotificationChannel("device-audio", "Live device recording", NotificationManager.IMPORTANCE_LOW));
            boolean videoWindow = intent.getBooleanExtra("videoWindow", false);
            timedTake = videoWindow;
            Class<?> target = videoWindow ? YoutubeActivity.class : MainActivity.class;
            returnToStudio = PendingIntent.getActivity(this, videoWindow ? 1 : 0,
                    new Intent(this, target).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            stopTake = PendingIntent.getService(this, 2, new Intent(this, DeviceRecorder.class).setAction(STOP),
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            startForeground(NOTIFICATION_ID, notification(false), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            Intent grant = intent.getParcelableExtra("grant");
            int result = intent.getIntExtra("result", 0);
            if (grant == null) throw new IllegalArgumentException();
            MediaProjectionManager manager = getSystemService(MediaProjectionManager.class);
            projection = manager.getMediaProjection(result, grant);
            if (projection == null) throw new IllegalStateException();
            final MediaProjection session = projection;
            projection.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { if (projection == session) stopRequested = true; }
            }, new Handler(Looper.getMainLooper()));
            int durationMs = videoWindow ? Math.max(250, Math.min(59000, intent.getIntExtra("durationMs", 59000))) : 0;
            waitingForVideo = videoWindow;
            Thread worker = new Thread(() -> record(durationMs), "sajo-device-audio");
            worker.start();
        } catch (RuntimeException error) {
            finish(null, "error:Android could not start device recording. Try granting system audio capture again.");
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private Notification notification(boolean audible) {
        return new Notification.Builder(this, "device-audio")
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle(audible ? "SAJKO Pocket BeatStudio is recording device audio" : "SAJKO Pocket BeatStudio is waiting for device audio")
                .setContentText(audible ? (timedTake ? "The take will load automatically at OUT." : "Stop & load saves the take to your pad.")
                        : "Start playback in an app that allows audio capture.")
                .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(returnToStudio)
                .addAction(new Notification.Action.Builder(null, timedTake ? "Cancel" : "Stop & load", stopTake).build()).build();
    }

    private static final class Input {
        final AudioRecord source;
        final int rate;
        final int channels;

        Input(AudioRecord source, int rate, int channels) {
            this.source = source;
            this.rate = rate;
            this.channels = channels;
        }
    }

    private static Input openInput(AudioPlaybackCaptureConfiguration config) {
        for (int channels : new int[]{2, 1}) {
            int mask = channels == 2 ? AudioFormat.CHANNEL_IN_STEREO : AudioFormat.CHANNEL_IN_MONO;
            for (int rate : new int[]{48000, 44100}) {
                if (stopRequested) return null;
                AudioRecord candidate = null;
                boolean started = false;
                try {
                    int size = AudioRecord.getMinBufferSize(rate, mask, AudioFormat.ENCODING_PCM_16BIT);
                    if (size <= 0) continue;
                    candidate = new AudioRecord.Builder().setAudioPlaybackCaptureConfig(config)
                            .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate)
                                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(mask).build())
                            .setBufferSizeInBytes(Math.max(size * 2, 8192)).build();
                    if (candidate.getState() != AudioRecord.STATE_INITIALIZED) continue;
                    candidate.startRecording();
                    started = candidate.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING;
                    if (started) return new Input(candidate, rate, channels);
                } catch (RuntimeException ignored) {
                    // Some Android builds only accept a particular sample rate or mono.
                } finally {
                    if (!started && candidate != null) candidate.release();
                }
            }
        }
        return null;
    }

    private void record(int durationMs) {
        AudioRecord source = null;
        byte[] output = null;
        String failure = "error:Android could not open a compatible device audio input.";
        try {
            AudioPlaybackCaptureConfiguration config = new AudioPlaybackCaptureConfiguration.Builder(projection)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA).addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .excludeUid(getApplicationInfo().uid).build();
            Input input = openInput(config);
            if (input == null) return;
            source = input.source;
            recorder = source;
            status = "armed";
            CaptureGate take = new CaptureGate(input.rate, input.channels, durationMs > 0 ? durationMs : 59000, durationMs == 0);
            byte[] block = new byte[4096];
            long deadline = SystemClock.elapsedRealtime() + WAIT_MS;
            failure = "error:No recordable audio reached SAJKO Pocket BeatStudio. The built-in preview is for listening; an external player can also block Android capture. Try a file from Find Sample.";
            while (!stopRequested && !take.full() && SystemClock.elapsedRealtime() < deadline) {
                int count = source.read(block, 0, block.length, AudioRecord.READ_NON_BLOCKING);
                if (count < 0) {
                    failure = "error:Android stopped sending device audio. Reopen Device Record and try again.";
                    break;
                }
                if (count == 0) { SystemClock.sleep(10); continue; }
                if (waitingForVideo) continue;
                boolean before = take.started();
                take.append(block, count);
                if (!before && take.started()) {
                    status = "recording";
                    deadline = SystemClock.elapsedRealtime() + (durationMs > 0 ? durationMs + 2000 : 59000);
                    getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, notification(true));
                }
            }
            if (take.started()) {
                if (durationMs == 0 || take.full()) output = PcmWav.encode(take.bytes(), input.rate, input.channels);
                else failure = "error:Timed recording stopped before OUT; no partial take was saved.";
            }
        } catch (RuntimeException error) {
            // Report the state after releasing the Android audio resources.
        } finally {
            recorder = null;
            if (source != null) {
                try { source.stop(); } catch (IllegalStateException ignored) { }
                source.release();
            }
            MediaProjection capture = projection;
            projection = null;
            if (capture != null) capture.stop();
            finish(output, failure);
            stopSelf();
        }
    }

    @Override public void onDestroy() {
        if (recorder != null) stopRequested = true;
        MediaProjection capture = projection;
        if (capture != null) capture.stop();
        super.onDestroy();
    }
}
