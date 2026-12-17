package ai.sajo.studio;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public final class YoutubeActivity extends Activity {
    private static final int RECORD_PERMISSION = 60;
    private static final int DEVICE_GRANT = 61;
    private static final int NOTIFICATION_PERMISSION = 62;
    private static byte[] completedRecording;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView player;
    private Button record;
    private CheckBox splitScreen;
    private TextView status;
    private String pad;
    private boolean recordingRequested;
    private boolean promptStarted;
    private boolean openPending;
    private boolean resumed;
    private EditText in;
    private EditText out;
    private TakeRange range;
    private String videoId;

    static synchronized byte[] consumeTake() {
        byte[] result = completedRecording;
        completedRecording = null;
        return result;
    }

    private static synchronized void storeTake(byte[] bytes) {
        completedRecording = bytes;
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setFinishOnTouchOutside(true);
        String id = getIntent().getStringExtra("video");
        String destination = getIntent().getStringExtra("pad");
        pad = "Sample Editor".equals(destination) || (destination != null && destination.matches("[A-D](0[1-9]|1[0-6])"))
                ? destination : "selected pad";
        if (id == null || !id.matches("[A-Za-z0-9_-]{11}")) { finish(); return; }
        videoId = id;
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(14), dp(12), dp(14), dp(10));
        TextView title = new TextView(this);
        title.setText("YouTube · " + pad);
        title.setTextSize(18);
        layout.addView(title);
        player = new WebView(this);
        player.getSettings().setJavaScriptEnabled(true);
        player.getSettings().setDomStorageEnabled(true);
        player.getSettings().setAllowContentAccess(false);
        player.getSettings().setAllowFileAccess(false);
        player.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(request.getUrl().getScheme())) {
                    open(request.getUrl().toString());
                }
                return request.isForMainFrame();
            }
        });
        layout.addView(player, new LinearLayout.LayoutParams(-1, dp(218)));
        LinearLayout timing = new LinearLayout(this);
        in = secondsField(timing, "IN (s)", "0", false);
        out = secondsField(timing, "OUT (s)", "5", true);
        layout.addView(timing);
        Button usePosition = new Button(this);
        usePosition.setText("Use preview position as IN");
        usePosition.setOnClickListener(view -> player.evaluateJavascript(
                "typeof sajoPosition==='function'?sajoPosition():0", result -> {
                    if (isFinishing() || recordingRequested) return;
                    int position = position(result);
                    in.setText(String.valueOf(position));
                    out.setText(String.valueOf(position + 5));
                }));
        layout.addView(usePosition);
        splitScreen = new CheckBox(this);
        splitScreen.setText("Try split screen when recording");
        splitScreen.setChecked(true);
        if (Build.VERSION.SDK_INT >= 32 || (Build.VERSION.SDK_INT >= 29 && isInMultiWindowMode())) {
            layout.addView(splitScreen);
        } else {
            splitScreen.setChecked(false);
        }
        record = new Button(this);
        record.setText("Play & record to " + pad);
        record.setOnClickListener(view -> toggleRecord());
        layout.addView(record);
        status = new TextView(this);
        status.setText(Build.VERSION.SDK_INT >= 29 ? "Preview the video, then choose IN and OUT. After Android grants capture, SAJKO Pocket BeatStudio opens the external player at IN and saves the take automatically. Press Play there if needed." : "Device audio capture requires Android 10 or later.");
        record.setEnabled(Build.VERSION.SDK_INT >= 29);
        layout.addView(status);
        LinearLayout actions = new LinearLayout(this);
        Button external = new Button(this);
        external.setText("Open in YouTube");
        external.setOnClickListener(view -> openVideo(id));
        actions.addView(external, new LinearLayout.LayoutParams(0, -2, 1));
        Button close = new Button(this);
        close.setText("✕ Close");
        close.setOnClickListener(view -> finish());
        actions.addView(close, new LinearLayout.LayoutParams(0, -2, 1));
        layout.addView(actions);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            Button notification = new Button(this);
            notification.setText("Enable recording notifications");
            notification.setOnClickListener(view ->
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION));
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                layout.addView(notification);
            }
            notification.setId(2462);
        }
        ScrollView content = new ScrollView(this);
        content.setScrollbarFadingEnabled(false);
        content.addView(layout);
        setContentView(content);
        // The player has no access to the app's JavaScript bridge or to the microphone.
        player.loadDataWithBaseURL("https://ai.sajo.studio/",
                "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<style>html,body{height:100%;margin:0;background:#242721}iframe{display:block;width:100%;height:100%;border:0}</style>" +
                "<iframe id='yt' title='YouTube player' allow='encrypted-media' src='https://www.youtube-nocookie.com/embed/" +
                id + "?enablejsapi=1&amp;origin=https%3A%2F%2Fai.sajo.studio' referrerpolicy='strict-origin-when-cross-origin'></iframe>" +
                "<script>let sajoPlayer;function onYouTubeIframeAPIReady(){sajoPlayer=new YT.Player('yt');}" +
                "function sajoPosition(){return sajoPlayer&&sajoPlayer.getCurrentTime?Math.floor(sajoPlayer.getCurrentTime()):0;}</script>" +
                "<script src='https://www.youtube.com/iframe_api'></script>", "text/html", "UTF-8", null);
    }

    @Override protected void onStart() {
        super.onStart();
        sizeWindow();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        sizeWindow();
    }

    private void sizeWindow() {
        Window window = getWindow();
        int width = getResources().getDisplayMetrics().widthPixels;
        if (window != null) window.setLayout(Math.min(width - dp(16), dp(480)), WindowManager.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }

    private EditText secondsField(LinearLayout row, String label, String value, boolean decimal) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        TextView title = new TextView(this);
        title.setText(label);
        EditText field = new EditText(this);
        field.setId(android.view.View.generateViewId());
        title.setLabelFor(field.getId());
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_NUMBER | (decimal ? InputType.TYPE_NUMBER_FLAG_DECIMAL : 0));
        field.setText(value);
        column.addView(title);
        column.addView(field);
        row.addView(column, new LinearLayout.LayoutParams(0, -2, 1));
        return field;
    }

    private void toggleRecord() {
        if (recordingRequested && ("recording".equals(DeviceRecorder.status) || "armed".equals(DeviceRecorder.status))) {
            DeviceRecorder.stopRequested = true;
            openPending = false;
            status.setText("Cancelling the take…");
            record.setEnabled(false);
            return;
        }
        if (Build.VERSION.SDK_INT < 29 || recordingRequested) return;
        range = TakeRange.parse(in.getText().toString(), out.getText().toString());
        if (range == null) {
            status.setText("Choose an IN in whole seconds and an OUT 0.25 to 59 seconds later.");
            return;
        }
        if (!DeviceRecorder.prepare()) {
            status.setText("Another device recording is already running.");
            return;
        }
        recordingRequested = true;
        promptStarted = false;
        openPending = true;
        in.setEnabled(false);
        out.setEnabled(false);
        record.setEnabled(false);
        status.setText("Waiting for Android audio capture permission…");
        player.evaluateJavascript("if(sajoPlayer&&sajoPlayer.pauseVideo)sajoPlayer.pauseVideo();", null);
        beginPrompt();
        handler.post(checkRecording);
    }

    private void beginPrompt() {
        if (!recordingRequested || promptStarted || isFinishing()) return;
        promptStarted = true;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, RECORD_PERMISSION);
        } else requestCapture();
    }

    private void requestCapture() {
        try {
            MediaProjectionManager manager = getSystemService(MediaProjectionManager.class);
            startActivityForResult(manager.createScreenCaptureIntent(), DEVICE_GRANT);
        } catch (RuntimeException failure) {
            DeviceRecorder.status = "error:Android capture prompt was unavailable.";
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == NOTIFICATION_PERMISSION) {
            android.view.View button = findViewById(2462);
            if (button != null && grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) {
                button.setVisibility(android.view.View.GONE);
            }
            return;
        }
        if (request != RECORD_PERMISSION || isFinishing()) return;
        if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) requestCapture();
        else DeviceRecorder.status = "error:Android audio capture permission was denied.";
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != DEVICE_GRANT) return;
        if (result != RESULT_OK || data == null || isFinishing() || !DeviceRecorder.requestService()) {
            DeviceRecorder.status = "error:Device audio permission cancelled.";
            return;
        }
        try {
            startForegroundService(new Intent(this, DeviceRecorder.class).putExtra("grant", data)
                    .putExtra("result", result).putExtra("videoWindow", true).putExtra("durationMs", range.durationMs));
        } catch (RuntimeException failure) {
            DeviceRecorder.status = "error:Android could not start device audio recording.";
        }
    }

    private final Runnable checkRecording = new Runnable() {
        @Override public void run() {
            if (isFinishing() || !recordingRequested) return;
            String state = DeviceRecorder.status;
            if ("ready".equals(state)) {
                byte[] take = DeviceRecorder.take();
                if (take != null) {
                    recordingRequested = false;
                    storeTake(take);
                    setResult(RESULT_OK);
                    finish();
                    return;
                }
                DeviceRecorder.status = "error:No device audio was saved.";
            } else if (state.startsWith("error:")) {
                recordingRequested = false;
                openPending = false;
                status.setText(state.substring(6));
                record.setText("Play & record to " + pad);
                in.setEnabled(true);
                out.setEnabled(true);
                record.setEnabled(true);
                return;
            } else if (("armed".equals(state) || "recording".equals(state)) && !DeviceRecorder.stopRequested) {
                boolean audible = "recording".equals(state);
                record.setText("Cancel recording");
                record.setEnabled(true);
                status.setText(audible ? "Recording. The take will load automatically when it reaches OUT."
                        : "Waiting for audio from the external player. Press Play there if needed.");
                if (openPending && resumed) {
                    openPending = false;
                    if (!openAt(videoId, range.startSeconds, splitScreen.isChecked())) {
                        DeviceRecorder.stopRequested = true;
                        status.setText("No external video player was found.");
                    } else DeviceRecorder.waitingForVideo = false;
                }
            }
            handler.postDelayed(this, 200);
        }
    };

    private void openVideo(String id) {
        if (player == null) { openAt(id, 0, false); return; }
        player.evaluateJavascript("typeof sajoPosition==='function'?sajoPosition():0", result -> {
            if (!isFinishing()) openAt(id, position(result), false);
        });
    }

    private int position(String result) {
        return result != null && result.matches("[0-9]{1,7}") ? Integer.parseInt(result) : 0;
    }

    private boolean openAt(String id, int position, boolean adjacent) {
        final String base = "https://www.youtube.com/watch?v=" + id;
        final String url = position > 0 ? base + "&t=" + position + "s" : base;
        if (adjacent) {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT);
            try { startActivity(intent); return true; }
            catch (ActivityNotFoundException | SecurityException ignored) { /* Try normal playback. */ }
        }
        return open(url);
    }

    private boolean open(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; }
        catch (ActivityNotFoundException ignored) { return false; }
    }

    @Override protected void onPause() {
        resumed = false;
        if (player != null) player.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (player != null) player.onResume();
    }

    @Override protected void onDestroy() {
        handler.removeCallbacks(checkRecording);
        if (recordingRequested) DeviceRecorder.cancel();
        if (player != null) player.destroy();
        super.onDestroy();
    }
}
