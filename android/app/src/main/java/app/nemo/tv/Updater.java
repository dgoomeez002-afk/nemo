package app.nemo.tv;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Descarga la versión nueva desde las Releases del proyecto y se la entrega al instalador de Android, que comprueba la firma. */
final class Updater {
    interface Progress { void at(int percent, String error); }

    private static final String BASE = "https://github.com/dgoomeez002-afk/nemo/releases/download/", ACTION = "app.nemo.tv.INSTALL";
    private final Activity activity;
    private final Progress progress;
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) activity.startActivity(ask);
            } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) progress.at(0, "Has cancelado la instalación.");
            else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE)
                progress.at(0, "Esta versión tiene otra firma. Hay que desinstalar Nemo e instalarlo de nuevo, solo esta vez.");
            else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) progress.at(0, "No queda espacio en el aparato.");
            else if (status != PackageInstaller.STATUS_SUCCESS) progress.at(0, "Android no ha podido instalar la actualización.");
        }
    };

    Updater(Activity activity, Progress progress) {
        this.activity = activity;
        this.progress = progress;
        IntentFilter f = new IntentFilter(ACTION);
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(receiver, f, Context.RECEIVER_NOT_EXPORTED);
        else activity.registerReceiver(receiver, f);
    }

    void close() { activity.unregisterReceiver(receiver); }

    /** Se ejecuta fuera del hilo principal. */
    void run(String tag) {
        if (!tag.matches("v\\d+\\.\\d+\\.\\d+")) { progress.at(0, "Versión no válida."); return; }
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            progress.at(0, "Permite que Nemo instale aplicaciones, vuelve aquí y pulsa Actualizar otra vez.");
            try { activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName()))); }
            catch (Exception e) {
                try { activity.startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS)); }
                catch (Exception e2) { progress.at(0, "En los ajustes de la tele, permite que Nemo instale aplicaciones desconocidas."); }
            }
            return;
        }
        PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
        PackageInstaller.Session session = null;
        try {
            HttpURLConnection c = open(new URL(BASE + tag + "/Nemo-AndroidTV.apk"));
            long total = c.getContentLength(), done = 0;
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(activity.getPackageName());
            int id = installer.createSession(p);
            session = installer.openSession(id);
            try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("nemo.apk", 0, total)) {
                byte[] b = new byte[65536];
                int last = -1;
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    done += n;
                    int pct = total > 0 ? (int) (done * 99 / total) : 0;
                    if (pct != last) progress.at(last = pct, null);
                }
                session.fsync(out);
            }
            if (total > 0 && done != total) throw new java.io.IOException("Descarga incompleta");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(activity, id, new Intent(ACTION).setPackage(activity.getPackageName()), flags).getIntentSender());
            progress.at(100, null);
        } catch (Exception e) {
            if (session != null) session.abandon();
            progress.at(0, "No se ha podido descargar la actualización. Comprueba la conexión.");
        } finally { if (session != null) session.close(); }
    }

    private static HttpURLConnection open(URL url) throws Exception {
        for (int hop = 0; hop < 6 && url.getProtocol().equals("https"); hop++) {
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "Nemo");
            c.setRequestProperty("Accept-Encoding", "identity");
            int code = c.getResponseCode();
            if (code == 200) return c;
            String next = c.getHeaderField("Location");
            c.disconnect();
            if (next == null || code < 300 || code >= 400) break;
            url = new URL(url, next);
        }
        throw new java.io.IOException("Sin descarga");
    }
}
