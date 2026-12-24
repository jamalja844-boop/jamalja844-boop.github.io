package nl.cleanschoonmaakbedrijf.tijdregistratie;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** NFC-tags lezen (app open, op de achtergrond of dicht), beschrijven en een telefoonmelding tonen. Zie web/src/nfc.ts. */
@CapacitorPlugin(name = "CleanNfc", permissions = @Permission(alias = "meldingen", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class CleanNfcPlugin extends Plugin implements NfcAdapter.ReaderCallback {

    private static final String CHANNEL = "registraties";
    private NfcAdapter nfc;
    private PluginCall writeCall;

    @Override
    public void load() {
        nfc = NfcAdapter.getDefaultAdapter(getContext());
        handleIntent(getActivity().getIntent());
    }

    @Override
    protected void handleOnResume() {
        if (nfc != null) {
            nfc.enableReaderMode(getActivity(), this, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B
                | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V, null);
        }
    }

    @Override
    protected void handleOnPause() {
        if (nfc != null) nfc.disableReaderMode(getActivity());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        handleIntent(intent);
    }

    /** De telefoon heeft de app geopend omdat er een tag of een eigen adres is gescand. */
    private void handleIntent(Intent intent) {
        // vanuit 'recente apps' geeft Android de oude scan nogmaals door; die telt niet
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        boolean tapped = NfcAdapter.ACTION_NDEF_DISCOVERED.equals(intent.getAction());
        Uri uri = intent.getData();
        if (uri == null || !(tapped || Intent.ACTION_VIEW.equals(intent.getAction()))) return;
        Tag tag = IntentCompat.getParcelableExtra(intent, NfcAdapter.EXTRA_TAG, Tag.class);
        emit(uri.toString(), tag == null ? "" : serial(tag), !tapped);
        getActivity().setIntent(new Intent());
    }

    private void emit(String text, String serial, boolean link) {
        JSObject data = new JSObject().put("text", text).put("serial", serial).put("at", System.currentTimeMillis()).put("link", link);
        // bewaard tot de webapp klaar is met opstarten en inloggen; op de thread waar ook de luisteraar wordt aangemeld
        getBridge().execute(() -> notifyListeners("tag", data, true));
    }

    @Override
    public void onTagDiscovered(Tag tag) {
        PluginCall call;
        synchronized (this) {
            call = writeCall;
            writeCall = null;
        }
        if (call != null) {
            String error = write(tag, call.getString("url", ""));
            if (error == null) call.resolve(new JSObject().put("serial", serial(tag)));
            else call.reject(error);
            return;
        }
        Ndef ndef = Ndef.get(tag);
        emit(text(ndef == null ? null : ndef.getCachedNdefMessage()), serial(tag), false);
    }

    private static String serial(Tag tag) {
        StringBuilder s = new StringBuilder();
        for (byte b : tag.getId()) s.append(String.format("%02x", b));
        return s.toString();
    }

    private static String text(NdefMessage message) {
        if (message == null) return "";
        for (NdefRecord r : message.getRecords()) {
            if (r.toUri() != null) return r.toUri().toString();
            byte[] p = r.getPayload();
            if (r.getTnf() == NdefRecord.TNF_WELL_KNOWN && Arrays.equals(r.getType(), NdefRecord.RTD_TEXT) && p.length > 0) {
                int skip = Math.min(p.length, 1 + (p[0] & 0x3F)); // taalcode staat voor de tekst
                return new String(p, skip, p.length - skip, StandardCharsets.UTF_8);
            }
        }
        return "";
    }

    /** Geeft null terug als het schrijven is gelukt en teruggelezen, anders de reden. */
    private String write(Tag tag, String url) {
        // eerst het adres (dat leest een iPhone), daarna de app-aanduiding voor Android
        NdefMessage message = new NdefMessage(NdefRecord.createUri(url), NdefRecord.createApplicationRecord(getContext().getPackageName()));
        Ndef ndef = Ndef.get(tag);
        NdefFormatable blank = ndef == null ? NdefFormatable.get(tag) : null;
        if (ndef == null && blank == null) return "deze tag wordt niet ondersteund";
        try {
            if (ndef != null) {
                try {
                    ndef.connect();
                    if (!ndef.isWritable()) return "deze tag is vergrendeld";
                    if (ndef.getMaxSize() < message.toByteArray().length) return "deze tag heeft te weinig geheugen (gebruik NTAG213, 215 of 216)";
                    ndef.writeNdefMessage(message);
                    if (!message.equals(ndef.getNdefMessage())) return "de tag is niet goed beschreven; probeer het opnieuw";
                } finally {
                    ndef.close();
                }
            } else {
                try {
                    blank.connect();
                    blank.format(message);
                } finally {
                    blank.close();
                }
            }
            return null;
        } catch (Exception e) {
            return "houd de telefoon langer stil tegen de tag";
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(new JSObject().put("state", nfc == null ? "geen" : nfc.isEnabled() ? "aan" : "uit"));
    }

    /** Android luistert vanzelf mee zolang de app open is; een iPhone heeft hier een knop voor nodig. */
    @PluginMethod
    public void scan(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void write(PluginCall call) {
        PluginCall old;
        synchronized (this) {
            old = writeCall;
            writeCall = call;
        }
        if (old != null) old.reject("geannuleerd");
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        PluginCall old;
        synchronized (this) {
            old = writeCall;
            writeCall = null;
        }
        if (old != null) old.reject("geannuleerd");
        call.resolve();
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_NFC_SETTINGS));
        call.resolve();
    }

    @PluginMethod
    public void notify(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("meldingen") != PermissionState.GRANTED) {
            requestPermissionForAlias("meldingen", call, "afterPermission");
        } else {
            show(call);
        }
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("meldingen") == PermissionState.GRANTED) show(call);
        else call.resolve(); // het scherm in de app toont de bevestiging ook
    }

    private void show(PluginCall call) {
        Context c = getContext();
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel(CHANNEL, "In- en uitklokken", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        String body = call.getString("body", "");
        m.notify(1, new NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_stat_clean).setContentTitle(call.getString("title", ""))
            .setContentText(body.replace("\n", " · ")).setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setContentIntent(open).build());
        call.resolve();
    }
}
