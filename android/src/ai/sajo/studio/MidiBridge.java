package ai.sajo.studio;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

final class MidiBridge {
    static final int PERMISSION = 26;
    private static final ParcelUuid MIDI_SERVICE = new ParcelUuid(UUID.fromString("03b80e5a-ede8-4b33-a751-6ce34ec4c700"));
    private final Activity activity;
    private final WebView web;
    private final MidiManager manager;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, ScanResult> results = new LinkedHashMap<>();
    private BluetoothLeScanner scanner;
    private MidiDevice device;
    private MidiOutputPort port;
    private volatile int generation;
    private boolean observing;

    MidiBridge(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        manager = activity.getSystemService(MidiManager.class);
    }

    private void send(String function, String args) {
        web.evaluateJavascript("window." + function + "?.(" + args + ")", null);
    }

    private final MidiManager.DeviceCallback devices = new MidiManager.DeviceCallback() {
        @Override public void onDeviceAdded(MidiDeviceInfo info) { publish(""); }
        @Override public void onDeviceRemoved(MidiDeviceInfo info) {
            if (device != null && device.getInfo().getId() == info.getId()) {
                disconnect();
                send("sajoMidiLost", "");
                publish("Controller disconnected.");
            } else publish("");
        }
    };

    @SuppressWarnings("deprecation")
    private MidiDeviceInfo[] inputs() { return manager == null ? new MidiDeviceInfo[0] : manager.getDevices(); }

    private void publish(String status) {
        JSONArray ports = new JSONArray();
        JSONArray bluetooth = new JSONArray();
        try {
            for (MidiDeviceInfo info : inputs()) {
                for (MidiDeviceInfo.PortInfo p : info.getPorts()) {
                    if (p.getType() != MidiDeviceInfo.PortInfo.TYPE_OUTPUT) continue;
                    String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME, "MIDI");
                    ports.put(new JSONObject().put("id", info.getId() + ":" + p.getPortNumber())
                            .put("name", name + (p.getName() == null ? "" : " · " + p.getName())));
                }
            }
            for (Map.Entry<String, ScanResult> entry : results.entrySet()) {
                ScanResult result = entry.getValue();
                String name = result.getScanRecord() == null ? null : result.getScanRecord().getDeviceName();
                bluetooth.put(new JSONObject().put("id", "ble:" + entry.getKey())
                        .put("name", (name == null ? "MIDI controller" : name) + " · Bluetooth"));
            }
        } catch (JSONException ignored) { }
        send("sajoMidiDevices", ports + "," + bluetooth + "," + JSONObject.quote(status));
    }

    private void observe() {
        if (!observing && manager != null) {
            manager.registerDeviceCallback(devices, ui);
            observing = true;
        }
    }

    @JavascriptInterface public void list() {
        ui.post(() -> { observe(); publish(manager == null ? "This device does not provide Android MIDI." : "Choose a connected MIDI input."); });
    }

    @JavascriptInterface public void select(String id) {
        ui.post(() -> {
            disconnect();
            if (manager == null || id == null || id.isEmpty()) { publish(""); return; }
            observe();
            final int request = generation;
            try {
                if (id.startsWith("ble:")) {
                    ScanResult result = results.get(id.substring(4));
                    if (result == null) { publish("Scan again to find this controller."); return; }
                    stopScan();
                    BluetoothDevice remote = result.getDevice();
                    manager.openBluetoothDevice(remote, opened -> attach(request, opened, 0), ui);
                    return;
                }
                for (MidiDeviceInfo info : inputs()) {
                    for (MidiDeviceInfo.PortInfo p : info.getPorts()) {
                        if (p.getType() == MidiDeviceInfo.PortInfo.TYPE_OUTPUT && id.equals(info.getId() + ":" + p.getPortNumber())) {
                            manager.openDevice(info, opened -> attach(request, opened, p.getPortNumber()), ui);
                            return;
                        }
                    }
                }
                publish("That MIDI input is no longer available.");
            } catch (RuntimeException error) { publish("Android could not open that MIDI input."); }
        });
    }

    private void attach(int request, MidiDevice opened, int portNumber) {
        if (request != generation || opened == null) {
            closeDevice(opened);
            if (request == generation) publish("Could not open the MIDI controller.");
            return;
        }
        try { port = opened.openOutputPort(portNumber); }
        catch (RuntimeException ignored) { port = null; }
        if (port == null) { closeDevice(opened); publish("This controller has no readable MIDI port."); return; }
        device = opened;
        port.connect(new MidiReceiver() {
            @Override public void onSend(byte[] bytes, int offset, int count, long timestamp) {
                if (request != generation || count <= 0) return;
                StringBuilder data = new StringBuilder("[");
                for (int i = 0; i < count; i++) {
                    if (i > 0) data.append(',');
                    data.append(bytes[offset + i] & 255);
                }
                double millis = (timestamp > 0 ? timestamp : System.nanoTime()) / 1e6;
                String args = data.append("],").append(millis).toString();
                ui.post(() -> { if (request == generation) MidiBridge.this.send("sajoMidiBytes", args); });
            }
        });
        publish("MIDI controller connected.");
    }

    @JavascriptInterface public void scan() { ui.post(this::requestScan); }

    private void requestScan() {
        if (manager == null) { publish("Android MIDI is unavailable."); return; }
        String[] permissions = Build.VERSION.SDK_INT >= 31
                ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
                : new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        for (String permission : permissions) {
            if (activity.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                activity.requestPermissions(permissions, PERMISSION);
                return;
            }
        }
        startScan();
    }

    void permissionResult(int[] grants) {
        if (grants.length == 0) { publish("Bluetooth permission was denied."); return; }
        for (int grant : grants) if (grant != PackageManager.PERMISSION_GRANTED) {
            publish("Bluetooth permission was denied."); return;
        }
        startScan();
    }

    private final ScanCallback scanResults = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult result) {
            ui.post(() -> {
                if (scanner == null || results.size() >= 40) return;
                String id = result.getDevice().getAddress();
                if (results.put(id, result) == null) publish("Choose a Bluetooth MIDI controller.");
            });
        }
        @Override public void onScanFailed(int code) {
            ui.post(() -> { stopScan(); publish("Bluetooth scan failed (" + code + ")."); });
        }
    };

    private final Runnable finishScan = () -> {
        stopScan();
        publish(results.isEmpty() ? "No Bluetooth MIDI controller found. Check its pairing mode." : "Choose a Bluetooth MIDI controller.");
    };

    private void startScan() {
        observe();
        stopScan();
        // Preserve the selected BLE ID while refreshing, so scanning does not disconnect a port.
        try {
            BluetoothManager service = activity.getSystemService(BluetoothManager.class);
            BluetoothAdapter adapter = service == null ? null : service.getAdapter();
            if (adapter == null || !adapter.isEnabled()) { publish("Turn on Bluetooth to scan."); return; }
            scanner = adapter.getBluetoothLeScanner();
            if (scanner == null) { publish("Bluetooth LE is unavailable."); return; }
            ScanFilter filter = new ScanFilter.Builder().setServiceUuid(MIDI_SERVICE).build();
            scanner.startScan(Collections.singletonList(filter),
                    new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanResults);
            ui.postDelayed(finishScan, 8000);
            publish("Scanning for Bluetooth MIDI…");
        } catch (RuntimeException error) { stopScan(); publish("Android could not start the Bluetooth scan."); }
    }

    private void stopScan() {
        ui.removeCallbacks(finishScan);
        if (scanner != null) {
            try { scanner.stopScan(scanResults); } catch (RuntimeException ignored) { }
            scanner = null;
        }
    }

    private void closeDevice(MidiDevice item) {
        if (item != null) try { item.close(); } catch (IOException ignored) { }
    }

    private void disconnect() {
        generation++;
        if (port != null) try { port.close(); } catch (IOException ignored) { }
        closeDevice(device);
        port = null;
        device = null;
    }

    void pause() { stopScan(); }

    void close() {
        stopScan();
        disconnect();
        if (observing) manager.unregisterDeviceCallback(devices);
        observing = false;
    }
}
