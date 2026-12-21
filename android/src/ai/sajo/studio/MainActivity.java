package ai.sajo.studio;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.AudioDeviceInfo;
import org.json.JSONArray;
import org.json.JSONObject;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.webkit.PermissionRequest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.MalformedURLException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://sajo.local";
    private static final int LOAD_FILE = 10;
    private static final int SAVE_FILE = 11;
    private static final int MAX_SAMPLE_BYTES = 25 * 1024 * 1024;
    private static final int MAX_SAVE_BYTES = 64 * 1024 * 1024;
    private static final int MICROPHONE = 21;
    private static final int DEVICE_PERMISSION = 22;
    private static final int DEVICE_CAPTURE = 23;
    private static final int NATIVE_MICROPHONE = 24;
    private static final int VIDEO = 25;
    private volatile String videoStatus = "cancelled";
    private byte[] videoTake;
    private final MicrophoneRecorder microphone = new MicrophoneRecorder();
    private PermissionRequest pendingMicrophone;
    private WebView web;
    private MidiBridge midi;
    private ValueCallback<Uri[]> picker;
    private byte[] pendingSave;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(16, 17, 19));
        getWindow().setNavigationBarColor(Color.rgb(16, 17, 19));
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(14, 15, 17));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // Always reload bundled assets after an app update; project data remains in storage.
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setTextZoom(100);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.addJavascriptInterface(new Files(), "SajoFiles");
        midi = new MidiBridge(this, web);
        web.addJavascriptInterface(midi, "SajoMidi");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                Uri origin = request.getOrigin();
                if (!"https".equals(origin.getScheme()) || !"sajo.local".equals(origin.getHost()) ||
                        (origin.getPort() != -1 && origin.getPort() != 443) ||
                        !java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else if (pendingMicrophone == null) {
                    pendingMicrophone = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MICROPHONE);
                } else {
                    request.deny();
                }
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMicrophone == request) pendingMicrophone = null;
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                boolean project = ProjectFileSupport.isPickerType(params.getAcceptTypes());
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(project ? "*/*" : "audio/*")
                        .addCategory(Intent.CATEGORY_OPENABLE);
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(intent, LOAD_FILE);
                } catch (ActivityNotFoundException error) {
                    picker.onReceiveValue(null);
                    picker = null;
                    toast("No file picker available.");
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (request.isForMainFrame() && "https".equals(url.getScheme()) &&
                        "sajo.local".equals(url.getHost()) && url.getPort() == -1 &&
                        ("/".equals(url.getPath()) || "/index.html".equals(url.getPath()))) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())
                        && !"sajo.local".equals(url.getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException error) { toast("No browser available."); }
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!"https".equals(url.getScheme()) || !"sajo.local".equals(url.getHost()) || url.getPort() != -1) {
                    if (!request.isForMainFrame() && ("commons.wikimedia.org".equals(url.getHost()) ||
                            ("api.openverse.org".equals(url.getHost()) || "www.googleapis.com".equals(url.getHost()))) && "https".equals(url.getScheme())) return null;
                    if (!request.isForMainFrame() && "GET".equals(request.getMethod()) && separationAsset(url)) return null;
                    return error(403, "This connection is not available.");
                }
                String path = url.getPath();
                if ("/__recording".equals(path) || "/__microphone".equals(path) || "/__video-recording".equals(path)) {
                    if (request.isForMainFrame() || !"GET".equals(request.getMethod())) return error(403, "Use Live Record.");
                    byte[] data = "/__video-recording".equals(path) ? consumeVideoTake() :
                            "/__microphone".equals(path) ? microphone.take() : DeviceRecorder.take();
                    if (data == null) return error(404, "No recording available.");
                    Map<String,String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-store");
                    return new WebResourceResponse("audio/wav", null, 200, "OK", headers, new ByteArrayInputStream(data));
                }
                if ("/__remote".equals(path) || "/__catalog".equals(path)) {
                    if (request.isForMainFrame() || !"GET".equals(request.getMethod())) return error(403, "Open links from Import.");
                    return download(url.getQueryParameter("url"), "/__catalog".equals(path), "pcm".equals(url.getQueryParameter("decode")));
                }
                String name = "/".equals(path) || "/index.html".equals(path) ? "index.html" :
                        path == null ? "" : path.substring(1);
                boolean demucsModule = name.matches("vendor/demucs-web/(constants|fft|processor)\\.js");
                boolean curatedAudio = name.matches("curated-audio/[0-9]{1,10}\\.mp3");
                if (!demucsModule && !curatedAudio && !name.matches("[a-z-]+\\.(html|js|css|svg)")) return error(404, "Not found.");
                try {
                    String type = curatedAudio ? "audio/mpeg" : name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" :
                            name.endsWith(".svg") ? "image/svg+xml" : "text/html";
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Content-Security-Policy", "default-src 'self'; connect-src 'self' https://commons.wikimedia.org https://api.openverse.org https://www.googleapis.com; " +
                            "style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
                    if ("stem-worker.js".equals(name)) headers.put("Content-Security-Policy",
                            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; " +
                            "connect-src 'self' https://huggingface.co https://us.aws.cdn.hf.co https://cdn.jsdelivr.net; object-src 'none'");
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Cache-Control", "no-store");
                    return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, getAssets().open(name));
                } catch (IOException error) {
                    return error(404, "Not found.");
                }
            }
        });
        setContentView(web);
        web.loadUrl(ORIGIN + "/");
    }

    private static boolean separationAsset(Uri uri) {
        if (!"https".equals(uri.getScheme()) || uri.getPort() != -1 || uri.getUserInfo() != null) return false;
        String path = uri.getPath();
        if (path == null) return false;
        String host = uri.getHost();
        if ("cdn.jsdelivr.net".equals(host))
            return path.matches("/npm/onnxruntime-web@1\\.22\\.0/dist/ort(\\.wasm\\.min\\.mjs|-wasm-simd-threaded\\.(mjs|wasm))");
        if ("huggingface.co".equals(host))
            return path.equals("/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx");
        return "us.aws.cdn.hf.co".equals(host) &&
                path.equals("/xet-bridge-us/692c68862bf4fe993c0e6256/a8dbff958c75869f99db77405429a9e89ad1abf68a9aae68cb7612a5bb476a77");
    }

    private synchronized byte[] consumeVideoTake() {
        byte[] result = videoTake;
        videoTake = null;
        return result;
    }

    private final class Files {
        @JavascriptInterface public String videoCaptureStatus() { return videoStatus; }
        @JavascriptInterface public void playVideo(String id, String pad) {
            if (id == null || !id.matches("[A-Za-z0-9_-]{11}")) return;
            videoStatus = "open";
            runOnUiThread(() -> {
                consumeVideoTake();
                YoutubeActivity.consumeTake();
                try {
                    startActivityForResult(new Intent(MainActivity.this, YoutubeActivity.class)
                            .putExtra("video", id).putExtra("pad", pad), VIDEO);
                } catch (RuntimeException failure) { videoStatus = "error"; }
            });
        }
        @JavascriptInterface public String micStatus() { return microphone.state(); }
        @JavascriptInterface public void stopMic(boolean cancel) { runOnUiThread(() -> microphone.stop(cancel)); }
        @JavascriptInterface public double micPeak() { return microphone.peak(); }
        @JavascriptInterface public String micInputs() {
            JSONArray inputs = new JSONArray();
            AudioManager audio = getSystemService(AudioManager.class);
            for (AudioDeviceInfo device : audio.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                int type = device.getType();
                if (type == AudioDeviceInfo.TYPE_TELEPHONY || type == AudioDeviceInfo.TYPE_REMOTE_SUBMIX ||
                        type == AudioDeviceInfo.TYPE_FM_TUNER || type == AudioDeviceInfo.TYPE_TV_TUNER) continue;
                try {
                    String label = type == AudioDeviceInfo.TYPE_BUILTIN_MIC ? "Built-in mic" :
                            (type == AudioDeviceInfo.TYPE_USB_DEVICE || type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                             type == AudioDeviceInfo.TYPE_USB_ACCESSORY) ? "USB audio" : "Audio input";
                    inputs.put(new JSONObject().put("id", String.valueOf(device.getId()))
                            .put("name", label + " · " + device.getProductName() + " (" + device.getId() + ")"));
                } catch (org.json.JSONException ignored) { }
            }
            return inputs.toString();
        }
        @JavascriptInterface public void startMic() { startMicInput(0, false); }
        @JavascriptInterface public void startMicInput(int id, boolean monitor) {
            runOnUiThread(() -> {
                AudioDeviceInfo selected = null;
                if (id != 0) {
                    for (AudioDeviceInfo device : getSystemService(AudioManager.class).getDevices(AudioManager.GET_DEVICES_INPUTS))
                        if (device.getId() == id) selected = device;
                    if (selected == null) { microphone.fail("The selected input is disconnected."); return; }
                }
                if (!microphone.prepare(selected, monitor)) return;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) microphone.start();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, NATIVE_MICROPHONE);
            });
        }
        @JavascriptInterface public boolean deviceAudioAvailable() { return Build.VERSION.SDK_INT >= 29; }
        @JavascriptInterface public String deviceAudioStatus() { return DeviceRecorder.status; }
        @JavascriptInterface public void cancelDeviceAudio() { DeviceRecorder.cancel(); }
        @JavascriptInterface public void stopDeviceAudio() { DeviceRecorder.stopRequested = true; }
        @JavascriptInterface public void startDeviceAudio() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < 29 || !DeviceRecorder.prepare()) return;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, DEVICE_PERMISSION);
                } else requestProjection();
            });
        }

        @JavascriptInterface public boolean saveWav(String filename, String encoded) {
            return saveFile(filename, "wav", encoded);
        }

        @JavascriptInterface public boolean saveFile(String filename, String kind, String encoded) {
            if (encoded == null || encoded.length() > MAX_SAVE_BYTES * 4L / 3L + 4L ||
                    filename == null || filename.length() > 80 || kind == null) return false;
            final String type;
            if ("wav".equals(kind) && filename.endsWith(".wav")) type = "audio/wav";
            else if ("mp3".equals(kind) && filename.endsWith(".mp3")) type = "audio/mpeg";
            else if ("aiff".equals(kind) && filename.endsWith(".aiff")) type = "audio/aiff";
            else if ("midi".equals(kind) && filename.endsWith(".mid")) type = "audio/midi";
            else if ("zip".equals(kind) && filename.endsWith(".zip")) type = "application/zip";
            else if ("project".equals(kind) && ProjectFileSupport.isFilename(filename)) type = "application/octet-stream";
            else return false;
            final byte[] bytes;
            try { bytes = Base64.decode(encoded, Base64.DEFAULT); }
            catch (IllegalArgumentException error) { return false; }
            if (bytes.length > MAX_SAVE_BYTES || !matchesFile(bytes, kind)) return false;
            synchronized (MainActivity.this) {
                if (pendingSave != null) return false;
                pendingSave = bytes;
            }
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(type)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_TITLE, filename.replace('/', '_').replace('\\', '_'));
                try { startActivityForResult(intent, SAVE_FILE); }
                catch (ActivityNotFoundException | SecurityException error) {
                    clearPendingSave();
                    toast("No file picker available.");
                }
            });
            return true;
        }
    }

    private static boolean matchesFile(byte[] bytes, String kind) {
        if ("wav".equals(kind)) return bytes.length >= 44 &&
                bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F' &&
                bytes[8] == 'W' && bytes[9] == 'A' && bytes[10] == 'V' && bytes[11] == 'E';
        if ("mp3".equals(kind)) return bytes.length > 4 &&
                (((bytes[0] & 255) == 255 && (bytes[1] & 224) == 224) ||
                        (bytes[0] == 'I' && bytes[1] == 'D' && bytes[2] == '3'));
        if ("aiff".equals(kind)) return bytes.length >= 54 && new String(bytes, 0, 4, StandardCharsets.US_ASCII).equals("FORM") &&
                new String(bytes, 8, 4, StandardCharsets.US_ASCII).equals("AIFF");
        if ("midi".equals(kind)) return bytes.length >= 14 && new String(bytes, 0, 4, StandardCharsets.US_ASCII).equals("MThd");
        if ("zip".equals(kind)) return bytes.length >= 30 && bytes[0] == 'P' && bytes[1] == 'K' && bytes[2] == 3 && bytes[3] == 4;
        return "project".equals(kind) && ProjectFileSupport.matches(bytes);
    }

    private synchronized byte[] clearPendingSave() {
        byte[] bytes = pendingSave;
        pendingSave = null;
        return bytes;
    }

    private void requestProjection() {
        try {
            MediaProjectionManager manager = getSystemService(MediaProjectionManager.class);
            startActivityForResult(manager.createScreenCaptureIntent(), DEVICE_CAPTURE);
        } catch (RuntimeException error) {
            DeviceRecorder.status = "error:Android capture prompt was unavailable.";
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        boolean allowed = grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED;
        if (request == MidiBridge.PERMISSION) {
            midi.permissionResult(grants);
        } else if (request == MICROPHONE && pendingMicrophone != null) {
            if (allowed) pendingMicrophone.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingMicrophone.deny();
            pendingMicrophone = null;
        } else if (request == NATIVE_MICROPHONE) {
            if (allowed) microphone.start();
            else microphone.fail("Microphone permission is off. Allow it in Android app settings.");
        } else if (request == DEVICE_PERMISSION) {
            if (allowed && !DeviceRecorder.stopRequested) requestProjection();
            else DeviceRecorder.status = "error:Recording permission cancelled.";
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == VIDEO) {
            byte[] recorded = YoutubeActivity.consumeTake();
            if (result == RESULT_OK && recorded != null) {
                synchronized (this) { videoTake = recorded; }
                videoStatus = "ready";
            } else videoStatus = "cancelled";
        }
        if (request == DEVICE_CAPTURE) {
            if (result != RESULT_OK || data == null || !DeviceRecorder.requestService()) {
                DeviceRecorder.status = "error:Device audio permission cancelled.";
            } else {
                try {
                    startForegroundService(new Intent(this, DeviceRecorder.class).putExtra("grant", data).putExtra("result", result));
                } catch (RuntimeException error) {
                    DeviceRecorder.status = "error:Android could not start the recording service.";
                }
            }
        }
        if (request == LOAD_FILE && picker != null) {
            ValueCallback<Uri[]> callback = picker;
            picker = null;
            Uri[] selected = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = Math.min(17, data.getClipData().getItemCount());
                    selected = new Uri[count];
                    for (int i = 0; i < count; i++) selected[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) selected = new Uri[]{data.getData()};
            }
            if (callback != null) callback.onReceiveValue(selected);
        }
        if (request == SAVE_FILE) {
            byte[] saved = clearPendingSave();
            if (result != RESULT_OK || data == null || data.getData() == null || saved == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                if (out == null) throw new IOException("No stream");
                out.write(saved);
                toast("File saved.");
            } catch (IOException | SecurityException error) {
                toast("Could not save the file.");
            }
        }
    }

    @Override protected void onDestroy() {
        midi.close();
        super.onDestroy();
    }

    @Override protected void onPause() {
        midi.pause();
        if ("recording".equals(microphone.state())) microphone.stop(false);
        super.onPause();
    }

    @Override protected void onStop() {
        super.onStop();
        if (web != null) web.evaluateJavascript(
                "window.dispatchEvent(new Event('sajo-android-background'));", null);
    }

    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    private static WebResourceResponse error(int code, String message) {
        Map<String, String> headers = new HashMap<>();
        headers.put("X-Sajo-Error", message);
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "UTF-8", code, "Import error", headers,
                new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8)));
    }

    private static boolean publicHttps(URL url) throws IOException {
        if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
                (url.getPort() != -1 && url.getPort() != 443) || url.getHost().isEmpty()) return false;
        String host = url.getHost().toLowerCase(Locale.ROOT).replaceFirst("\\.$", "");
        for (String blocked : new String[]{"youtube.com", "youtu.be", "googlevideo.com", "youtube-nocookie.com",
                "spotify.com", "spotify.link", "scdn.co"}) {
            if (host.equals(blocked) || host.endsWith("." + blocked)) return false;
        }
        for (InetAddress ip : InetAddress.getAllByName(host)) {
            if (ip.isAnyLocalAddress() || ip.isLoopbackAddress() || ip.isLinkLocalAddress()
                    || ip.isSiteLocalAddress() || ip.isMulticastAddress()) return false;
            byte[] bytes = ip.getAddress();
            if ((bytes.length == 4 && (bytes[0] == 0 || ((bytes[0] & 255) == 100 && (bytes[1] & 192) == 64))) ||
                    (bytes.length == 16 && (bytes[0] & 254) == 252)) return false;
        }
        return true;
    }

    private static boolean catalogUrl(URL url) {
        return (url.getHost().equals("commons.wikimedia.org") && url.getPath().equals("/w/api.php")) ||
                (url.getHost().equals("api.openverse.org") && url.getPath().equals("/v1/audio/")) ||
                (url.getHost().equals("archive.org") && (url.getPath().equals("/advancedsearch.php") ||
                        url.getPath().matches("/metadata/[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}")));
    }

    private static WebResourceResponse download(String address) {
        return download(address, false, false);
    }

    private static WebResourceResponse download(String address, boolean catalog, boolean pcm) {
        if (address == null || address.length() > 8192) return error(400, "Paste a full, public HTTPS audio link.");
        final long deadline = SystemClock.elapsedRealtime() + (catalog ? 10_000 : 18_000);
        final int maximum = catalog ? 2 * 1024 * 1024 : MAX_SAMPLE_BYTES;
        try {
            URL url = new URL(address);
            for (int i = 0; i < 5 && SystemClock.elapsedRealtime() < deadline; i++) {
                if (!publicHttps(url) || (catalog && !catalogUrl(url))) return error(403, "Use a public HTTPS audio link.");
                HttpsURLConnection connection = (HttpsURLConnection) url.openConnection(java.net.Proxy.NO_PROXY);
                try {
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(5000);
                    connection.setReadTimeout(5000);
                    connection.setRequestProperty("User-Agent", "SAJKOPocketBeatStudio/0.14.2 (https://github.com/crptsajko/Sajo)");
                    connection.setRequestProperty("Accept", catalog ? "application/json" : "audio/*, application/ogg, application/octet-stream");
                    connection.setRequestProperty("Accept-Encoding", "identity");
                    int status = connection.getResponseCode();
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                        String next = connection.getHeaderField("Location");
                        if (next == null) return error(502, "The link redirects to an unavailable file.");
                        url = new URL(url, next);
                        continue;
                    }
                    if (status != 200) return error(502, "The host returned HTTP " + status + ". Check that the link is public.");
                    if (connection.getContentLengthLong() > maximum) return error(413, "Choose an audio file up to 25 MB.");
                    String type = connection.getContentType();
                    if (!catalog && type != null && type.toLowerCase(Locale.ROOT).matches("^(text/.*|application/(xhtml.*|json.*|xml.*))")) {
                        return error(415, "This link opens a page. Paste the direct link to the audio file.");
                    }
                    try (InputStream in = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                        byte[] block = new byte[16384];
                        int read;
                        while ((read = in.read(block)) != -1) {
                            if (SystemClock.elapsedRealtime() > deadline) return error(504, "The download timed out.");
                            if (bytes.size() + read > maximum) return error(413, "Choose an audio file up to 25 MB.");
                            bytes.write(block, 0, read);
                        }
                        byte[] payload = bytes.toByteArray();
                        if (pcm && !catalog) {
                            try { payload = AudioDecode.wav(payload); }
                            catch (IOException failure) { return error(422, failure.getMessage()); }
                        }
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Cache-Control", "no-store");
                        headers.put("X-Content-Type-Options", "nosniff");
                        headers.put("X-Sajo-Final-Url", url.toExternalForm());
                        headers.put("Content-Length", String.valueOf(payload.length));
                        return new WebResourceResponse(catalog ? "application/json" : pcm ? "audio/wav" : "application/octet-stream",
                                catalog ? "UTF-8" : null, 200, "OK", headers, new ByteArrayInputStream(payload));
                    }
                } finally { connection.disconnect(); }
            }
            return error(504, "The download timed out or redirected too many times.");
        } catch (MalformedURLException error) {
            return error(400, "Paste a full, public HTTPS audio link.");
        } catch (IOException | IllegalArgumentException error) {
            return error(502, "Could not reach the host. Check the link and your internet connection.");
        }
    }
}
