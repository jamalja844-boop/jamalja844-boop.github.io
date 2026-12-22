package nl.cleanschoonmaakbedrijf.rittenregistratie;

// Na een herstart van de telefoon (of een app-update) mag Android een locatiedienst niet zelf starten zonder
// achtergrondlocatie-toestemming, en die vragen we bewust niet (geen verborgen tracking). Daarom: als de bestuurder
// automatische ritten aan had staan, tonen we alleen een melding "tik om te hervatten". Er wordt hier niets gemeten.

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

public class CleanAutoBootReceiver extends BroadcastReceiver {
    static final String PREFS = "clean_auto";
    static final String KEY_ENABLED = "enabled";
    private static final String CHANNEL = "clean_auto_resume";
    static final int NOTIFICATION_ID = 7301;

    static void setEnabled(Context ctx, boolean on) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ENABLED, on).apply();
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;
        if (!ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Automatische ritten hervatten",
                    NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Melding na het opnieuw opstarten van de telefoon");
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open == null) return;
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(ctx.getApplicationInfo().icon)
                .setContentTitle("Automatische rittenregistratie staat stil")
                .setContentText("De telefoon is opnieuw opgestart. Tik om de app te openen en het registreren te hervatten.")
                .setStyle(new NotificationCompat.BigTextStyle().bigText(
                        "De telefoon is opnieuw opgestart. Tik om de app te openen en het registreren te hervatten."))
                .setContentIntent(pi)
                .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(ctx).notify(NOTIFICATION_ID, b.build());
        } catch (SecurityException ignored) { }
    }
}
