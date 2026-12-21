package nl.cleanschoonmaakbedrijf.rittenregistratie;

// CLEAN RITTENREGISTRATIE PRO — eigen Capacitor-plugin "CleanAuto" (Android).
// - Auto-Bluetooth: verbinding/verbreking met een gekoppeld Bluetooth-apparaat (ACTION_ACL_CONNECTED/DISCONNECTED).
//   De app vergelijkt het adres/de naam met de koppelingen die kantoor bij het voertuig heeft ingesteld; andere
//   apparaten (koptelefoon, horloge) worden in de app genegeerd.
// - Android Auto / autostand: UiModeManager ENTER/EXIT_CAR_MODE (waar het toestel dit meldt).
// - Bewegingsactiviteit: Activity Recognition Transition API (Google Play-services, gratis): in de auto, lopen,
//   rennen, fietsen, stilstaan.
// Er wordt niets opgeslagen of verzonden door deze plugin; hij geeft alleen gebeurtenissen door aan de app.
// Werkt zolang het app-proces draait; de achtergrondlocatie (voorgrondservice met vaste melding) houdt dat in leven.

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.app.UiModeManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.location.ActivityRecognition;
import com.google.android.gms.location.ActivityTransition;
import com.google.android.gms.location.ActivityTransitionEvent;
import com.google.android.gms.location.ActivityTransitionRequest;
import com.google.android.gms.location.ActivityTransitionResult;
import com.google.android.gms.location.DetectedActivity;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(
    name = "CleanAuto",
    permissions = {
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }),
    }
)
public class CleanAutoPlugin extends Plugin {

    private static final String ACTION_TRANSITION = "nl.cleanschoonmaakbedrijf.rittenregistratie.ACTIVITY_TRANSITION";
    private BroadcastReceiver btReceiver;
    private BroadcastReceiver carModeReceiver;
    private BroadcastReceiver activityReceiver;
    private PendingIntent activityIntent;
    private final Map<String, BluetoothDevice> connected = new HashMap<>();

    // ------------------------------------------------------------------ toestemmingen
    private boolean needsBtPermission() { return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S; }
    private boolean needsActivityPermission() { return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q; }

    private boolean hasBt() {
        return !needsBtPermission() || getPermissionState("bluetooth") == PermissionState.GRANTED;
    }

    private boolean hasActivity() {
        return !needsActivityPermission() || getPermissionState("activity") == PermissionState.GRANTED;
    }

    private JSObject permissionResult() {
        JSObject r = new JSObject();
        r.put("bluetooth", hasBt() ? "granted" : "denied");
        r.put("activity", hasActivity() ? "granted" : "denied");
        return r;
    }

    @Override
    @PluginMethod
    public void checkPermissions(PluginCall call) {
        call.resolve(permissionResult());
    }

    @Override
    @PluginMethod
    public void requestPermissions(PluginCall call) {
        List<String> aliases = new ArrayList<>();
        if (needsBtPermission() && !hasBt()) aliases.add("bluetooth");
        if (needsActivityPermission() && !hasActivity()) aliases.add("activity");
        if (aliases.isEmpty()) {
            call.resolve(permissionResult());
            return;
        }
        requestPermissionForAliases(aliases.toArray(new String[0]), call, "permissionsDone");
    }

    @PermissionCallback
    private void permissionsDone(PluginCall call) {
        call.resolve(permissionResult());
    }

    // ------------------------------------------------------------------ bewaken
    @PluginMethod
    public void startMonitoring(PluginCall call) {
        Context ctx = getContext();
        boolean bt = false;
        boolean act = false;
        stopAll();
        // onthouden voor CleanAutoBootReceiver (melding "hervatten" na een herstart); eventuele melding weghalen
        CleanAutoBootReceiver.setEnabled(ctx, true);
        try { androidx.core.app.NotificationManagerCompat.from(ctx).cancel(CleanAutoBootReceiver.NOTIFICATION_ID); } catch (Exception ignored) { }

        if (hasBt() && ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH)) {
            btReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context c, Intent intent) {
                    BluetoothDevice dev = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (dev == null) return;
                    boolean on = BluetoothDevice.ACTION_ACL_CONNECTED.equals(intent.getAction());
                    if (on) connected.put(dev.getAddress(), dev); else connected.remove(dev.getAddress());
                    notifyListeners("car", carEvent(dev, on, "bluetooth"), true);
                }
            };
            IntentFilter f = new IntentFilter();
            f.addAction(BluetoothDevice.ACTION_ACL_CONNECTED);
            f.addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED);
            ContextCompat.registerReceiver(ctx, btReceiver, f, ContextCompat.RECEIVER_EXPORTED); // systeem-broadcast
            bt = true;
        }

        carModeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent intent) {
                JSObject e = new JSObject();
                e.put("connected", UiModeManager.ACTION_ENTER_CAR_MODE.equals(intent.getAction()));
                e.put("id", "android_auto");
                e.put("name", "Android Auto");
                e.put("kind", "android_auto");
                notifyListeners("car", e, true);
            }
        };
        IntentFilter cf = new IntentFilter();
        cf.addAction(UiModeManager.ACTION_ENTER_CAR_MODE);
        cf.addAction(UiModeManager.ACTION_EXIT_CAR_MODE);
        ContextCompat.registerReceiver(ctx, carModeReceiver, cf, ContextCompat.RECEIVER_EXPORTED);

        if (hasActivity()) {
            try {
                activityReceiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context c, Intent intent) {
                        if (!ActivityTransitionResult.hasResult(intent)) return;
                        ActivityTransitionResult res = ActivityTransitionResult.extractResult(intent);
                        if (res == null) return;
                        for (ActivityTransitionEvent ev : res.getTransitionEvents()) {
                            if (ev.getTransitionType() != ActivityTransition.ACTIVITY_TRANSITION_ENTER) continue;
                            JSObject e = new JSObject();
                            e.put("kind", activityName(ev.getActivityType()));
                            notifyListeners("activity", e, true);
                        }
                    }
                };
                ContextCompat.registerReceiver(ctx, activityReceiver, new IntentFilter(ACTION_TRANSITION), ContextCompat.RECEIVER_NOT_EXPORTED);
                List<ActivityTransition> list = new ArrayList<>();
                int[] types = { DetectedActivity.IN_VEHICLE, DetectedActivity.ON_BICYCLE, DetectedActivity.WALKING,
                                DetectedActivity.RUNNING, DetectedActivity.STILL };
                for (int t : types) {
                    list.add(new ActivityTransition.Builder().setActivityType(t)
                        .setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER).build());
                }
                Intent i = new Intent(ACTION_TRANSITION).setPackage(ctx.getPackageName());
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
                activityIntent = PendingIntent.getBroadcast(ctx, 4711, i, flags);
                requestTransitions(ctx, new ActivityTransitionRequest(list));
                act = true;
            } catch (Exception e) {
                act = false;
            }
        }
        JSObject r = new JSObject();
        r.put("bluetooth", bt);
        r.put("activity", act);
        call.resolve(r);
    }

    @SuppressLint("MissingPermission") // toestemming is hierboven gecontroleerd (hasActivity)
    private void requestTransitions(Context ctx, ActivityTransitionRequest req) {
        ActivityRecognition.getClient(ctx).requestActivityTransitionUpdates(req, activityIntent);
    }

    @PluginMethod
    public void stopMonitoring(PluginCall call) {
        stopAll();
        CleanAutoBootReceiver.setEnabled(getContext(), false);
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void stopAll() {
        Context ctx = getContext();
        try { if (btReceiver != null) ctx.unregisterReceiver(btReceiver); } catch (Exception ignored) { }
        try { if (carModeReceiver != null) ctx.unregisterReceiver(carModeReceiver); } catch (Exception ignored) { }
        try { if (activityReceiver != null) ctx.unregisterReceiver(activityReceiver); } catch (Exception ignored) { }
        try { if (activityIntent != null && hasActivity()) ActivityRecognition.getClient(ctx).removeActivityTransitionUpdates(activityIntent); } catch (Exception ignored) { }
        btReceiver = null;
        carModeReceiver = null;
        activityReceiver = null;
        activityIntent = null;
    }

    @Override
    protected void handleOnDestroy() {
        stopAll();
        super.handleOnDestroy();
    }

    // ------------------------------------------------------------------ opvragen
    @PluginMethod
    public void getConnected(PluginCall call) {
        JSArray arr = new JSArray();
        if (!hasBt()) {
            JSObject r = new JSObject();
            r.put("devices", arr);
            call.resolve(r);
            return;
        }
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) {
            JSObject r = new JSObject();
            r.put("devices", arr);
            call.resolve(r);
            return;
        }
        final int[] profiles = { BluetoothProfile.A2DP, BluetoothProfile.HEADSET };
        final int[] pending = { profiles.length };
        final Map<String, BluetoothDevice> found = new HashMap<>(connected);
        for (int p : profiles) {
            boolean ok = adapter.getProfileProxy(getContext(), new BluetoothProfile.ServiceListener() {
                @Override
                public void onServiceConnected(int profile, BluetoothProfile proxy) {
                    try {
                        for (BluetoothDevice d : proxy.getConnectedDevices()) found.put(d.getAddress(), d);
                    } catch (SecurityException ignored) { }
                    adapter.closeProfileProxy(profile, proxy);
                    done();
                }

                @Override
                public void onServiceDisconnected(int profile) { }

                private void done() {
                    synchronized (pending) {
                        pending[0] -= 1;
                        if (pending[0] == 0) resolveDevices(call, found);
                    }
                }
            }, p);
            if (!ok) {
                synchronized (pending) {
                    pending[0] -= 1;
                    if (pending[0] == 0) resolveDevices(call, found);
                }
            }
        }
    }

    private void resolveDevices(PluginCall call, Map<String, BluetoothDevice> devs) {
        JSArray arr = new JSArray();
        for (BluetoothDevice d : devs.values()) arr.put(carEvent(d, true, "bluetooth"));
        JSObject r = new JSObject();
        r.put("devices", arr);
        call.resolve(r);
    }

    @PluginMethod
    public void listPairedDevices(PluginCall call) {
        JSArray arr = new JSArray();
        BluetoothAdapter adapter = adapter();
        if (adapter != null && hasBt()) {
            try {
                Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                for (BluetoothDevice d : bonded) {
                    JSObject o = new JSObject();
                    o.put("id", d.getAddress());
                    o.put("name", safeName(d));
                    arr.put(o);
                }
            } catch (SecurityException ignored) { }
        }
        JSObject r = new JSObject();
        r.put("devices", arr);
        call.resolve(r);
    }

    // ------------------------------------------------------------------ hulpfuncties
    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m != null ? m.getAdapter() : null;
    }

    private String safeName(BluetoothDevice d) {
        try {
            String n = d.getName();
            return n != null ? n : "";
        } catch (SecurityException e) {
            return "";
        }
    }

    private JSObject carEvent(BluetoothDevice d, boolean on, String kind) {
        JSObject e = new JSObject();
        e.put("connected", on);
        e.put("id", d.getAddress());
        e.put("name", safeName(d));
        e.put("kind", kind);
        return e;
    }

    private static String activityName(int type) {
        switch (type) {
            case DetectedActivity.IN_VEHICLE: return "automotive";
            case DetectedActivity.ON_BICYCLE: return "cycling";
            case DetectedActivity.WALKING: return "walking";
            case DetectedActivity.RUNNING: return "running";
            case DetectedActivity.STILL: return "still";
            default: return "unknown";
        }
    }
}
