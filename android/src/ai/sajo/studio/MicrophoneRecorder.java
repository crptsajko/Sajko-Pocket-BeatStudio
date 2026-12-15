package ai.sajo.studio;

import android.media.AudioFormat;
import android.media.AudioDeviceInfo;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.SystemClock;

import java.io.ByteArrayOutputStream;

final class MicrophoneRecorder {
    private static final int RATE = 44100;
    private static final int MAX_BYTES = RATE * 2 * 59;
    private volatile String state = "idle";
    private volatile boolean stop;
    private volatile boolean discard;
    private byte[] take;
    private AudioDeviceInfo device;
    private boolean monitor;
    private volatile double peak;

    String state() { return state; }

    double peak() { return peak; }

    synchronized boolean prepare(AudioDeviceInfo device, boolean monitor) {
        if ("starting".equals(state) || "recording".equals(state)) return false;
        stop = false;
        discard = false;
        take = null;
        this.device = device;
        this.monitor = monitor;
        peak = 0;
        state = "starting";
        return true;
    }

    synchronized void fail(String message) { state = "error:" + message; }

    void stop(boolean cancel) {
        if (cancel) discard = true;
        stop = true;
    }

    synchronized byte[] take() {
        byte[] result = take;
        take = null;
        return result;
    }

    void start() {
        new Thread(this::record, "sajo-microphone").start();
    }

    private void record() {
        AudioRecord source = null;
        byte[] result = null;
        String message = "Could not start the microphone. Check Android’s microphone access.";
        try {
            if (stop) return;
            int minimum = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minimum <= 0) throw new IllegalStateException();
            source = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(8192, minimum * 2));
            if (source.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException();
            if (device != null && !source.setPreferredDevice(device)) {
                message = "Selected input is unavailable.";
                return;
            }
            source.startRecording();
            if (source.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException();
            state = "recording";
            ByteArrayOutputStream samples = new ByteArrayOutputStream(64 * 1024);
            byte[] block = new byte[4096];
            boolean audible = false;
            long deadline = SystemClock.elapsedRealtime() + 59000L;
            while (!stop && (monitor || samples.size() < MAX_BYTES) && SystemClock.elapsedRealtime() < deadline) {
                int count = source.read(block, 0, Math.min(block.length, MAX_BYTES - samples.size()), AudioRecord.READ_NON_BLOCKING);
                if (count < 0) break;
                if (count == 0) { SystemClock.sleep(12); continue; }
                count -= count % 2;
                if (device != null && (source.getRoutedDevice() == null || source.getRoutedDevice().getId() != device.getId())) {
                    message = "Android did not route audio to the selected input.";
                    break;
                }
                int max = 0;
                for (int i = 0; i < count; i += 2) {
                    int signal = (short) ((block[i] & 255) | (block[i + 1] << 8));
                    max = Math.max(max, Math.abs(signal));
                }
                peak = Math.max(max / 32768.0, peak * .82);
                audible |= max > 3;
                if (!monitor) samples.write(block, 0, count);
            }
            if (monitor) { if (SystemClock.elapsedRealtime() >= deadline) message = "Input check timed out."; return; }
            if (message.startsWith("Android did not route")) return;
            message = "No microphone audio was recorded. Check microphone access and try again.";
            if (audible && !discard) result = PcmWav.encode(samples.toByteArray(), RATE, 1);
        } catch (RuntimeException ignored) {
            // Report the recording state after the AudioRecord has been released.
        } finally {
            if (source != null) {
                try { source.stop(); } catch (RuntimeException ignored) { }
                source.release();
            }
            synchronized (this) {
                take = discard ? null : result;
                state = take != null ? "ready" : discard ? "idle" : "error:" + message;
            }
        }
    }
}
