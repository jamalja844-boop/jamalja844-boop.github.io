package nl.cleanschoonmaakbedrijf.tijdregistratie;

import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.json.JSONException;
import org.json.JSONObject;

/** Leest NFC-stickers zolang de app open is en geeft ze door aan de webapp (zie web/src/nfc.ts). */
public class MainActivity extends BridgeActivity implements NfcAdapter.ReaderCallback {

    private NfcAdapter nfc;
    private volatile String pendingWrite = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        nfc = NfcAdapter.getDefaultAdapter(this);
        getBridge().getWebView().addJavascriptInterface(new NfcBridge(), "CleanNfc");
    }

    @Override
    public void onResume() {
        super.onResume();
        if (nfc != null) {
            nfc.enableReaderMode(this, this, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B
                | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V, null);
        }
    }

    @Override
    public void onPause() {
        if (nfc != null) nfc.disableReaderMode(this);
        super.onPause();
    }

    @Override
    public void onTagDiscovered(Tag tag) {
        String url = pendingWrite;
        if (!url.isEmpty()) {
            pendingWrite = "";
            send("clean-nfc-written", "error", write(tag, url), "serial", "");
            return;
        }
        Ndef ndef = Ndef.get(tag);
        StringBuilder serial = new StringBuilder();
        for (byte b : tag.getId()) serial.append(String.format("%02x", b));
        send("clean-nfc", "text", text(ndef == null ? null : ndef.getCachedNdefMessage()), "serial", serial.toString());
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

    /** Geeft een lege tekst terug als het schrijven is gelukt, anders de reden. */
    private static String write(Tag tag, String url) {
        NdefMessage message = new NdefMessage(NdefRecord.createUri(url));
        Ndef ndef = Ndef.get(tag);
        try {
            if (ndef != null) {
                try {
                    ndef.connect();
                    if (!ndef.isWritable()) return "deze sticker is vergrendeld";
                    if (ndef.getMaxSize() < message.toByteArray().length) return "deze sticker heeft te weinig geheugen";
                    ndef.writeNdefMessage(message);
                } finally {
                    ndef.close();
                }
                return "";
            }
            NdefFormatable blank = NdefFormatable.get(tag);
            if (blank == null) return "deze sticker wordt niet ondersteund";
            try {
                blank.connect();
                blank.format(message);
            } finally {
                blank.close();
            }
            return "";
        } catch (Exception e) {
            return "houd de telefoon langer stil tegen de sticker";
        }
    }

    private void send(String event, String key1, String value1, String key2, String value2) {
        try {
            String detail = new JSONObject().put(key1, value1).put(key2, value2).toString();
            String js = "window.dispatchEvent(new CustomEvent('" + event + "',{detail:" + detail + "}))";
            runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private class NfcBridge {

        @JavascriptInterface
        public String status() {
            return nfc == null ? "geen" : nfc.isEnabled() ? "aan" : "uit";
        }

        @JavascriptInterface
        public void write(String url) {
            pendingWrite = url;
        }
    }
}
