package app.nemo.tv;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.SystemClock;
import java.io.File;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Descargas para ver sin conexión. Las hace el gestor de Android: siguen con Nemo cerrado, aguantan los cortes y salen en sus notificaciones. */
final class Downloads {
    private static final long SPARE = 300L << 20;
    private final Context context;
    private final DownloadManager manager;
    private final SharedPreferences box;
    private final Map<Long, double[]> pace = new HashMap<>(); // por descarga: cuándo se miró, cuánto llevaba y a qué velocidad iba

    Downloads(Context context) {
        this.context = context;
        manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        box = context.getSharedPreferences("descargas", Context.MODE_PRIVATE);
    }

    File folder() { return context.getExternalFilesDir(Environment.DIRECTORY_MOVIES); }

    /** La dirección file:// de un vídeo descargado, o null si no es uno de los nuestros. */
    File mine(String url) {
        try {
            File dir = folder(), f = new File(Uri.parse(url).getPath()).getCanonicalFile();
            return dir != null && f.getPath().startsWith(dir.getCanonicalPath() + File.separator) && f.isFile() ? f : null;
        } catch (Exception e) { return null; }
    }

    synchronized String run(String what, String value) {
        try {
            JSONArray in = new JSONArray("[" + value + "]");
            switch (what) {
                case "list": return view().toString();
                case "folder": return about().toString();
                case "add": return add(in.getJSONObject(0)).toString();
                case "drop": drop(in.getString(0)); return view().toString();
                case "mobile": box.edit().putBoolean("mobile", in.getBoolean(0)).apply(); return about().toString();
                default: return "null";
            }
        } catch (Exception e) { return "{\"error\":\"No se ha podido usar el gestor de descargas de este aparato.\"}"; }
    }

    private JSONObject about() throws JSONException {
        File dir = folder();
        return new JSONObject().put("free", dir == null ? 0 : dir.getUsableSpace()).put("mobile", box.getBoolean("mobile", false));
    }

    private JSONArray items() { try { return new JSONArray(box.getString("list", "[]")); } catch (JSONException e) { return new JSONArray(); } }
    private void keep(JSONArray list) { box.edit().putString("list", list.toString()).apply(); }

    private JSONObject add(JSONObject o) throws JSONException {
        File dir = folder();
        if (dir == null) return new JSONObject().put("error", "Este aparato no tiene memoria disponible para descargas.");
        String link = o.getString("link");
        JSONArray seen = view(), list = items();
        for (int i = 0; i < seen.length(); i++) {
            JSONObject x = seen.getJSONObject(i);
            if (!x.getString("link").equals(link)) continue;
            String s = x.getString("state");
            if (s.equals("lista") || s.equals("baja") || s.equals("espera")) return new JSONObject().put("id", x.getString("id"));
            drop(x.getString("id"));
            list = items();
        }
        long size = o.optLong("size");
        if (size > 0 && dir.getUsableSpace() < size + SPARE) return new JSONObject().put("error", "No cabe: ocupa " + gigas(size) + " y quedan " + gigas(dir.getUsableSpace()) + " libres.");
        File file = spare(dir, clean(o.optString("name")), list);
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(o.getString("url")));
        r.setTitle(file.getName()).setDescription("Nemo").setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        r.addRequestHeader("User-Agent", "Nemo/1.0");
        r.setAllowedOverMetered(box.getBoolean("mobile", false)).setAllowedOverRoaming(false);
        r.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_MOVIES, file.getName());
        long id = manager.enqueue(r);
        list.put(new JSONObject().put("dm", id).put("link", link).put("name", o.optString("name")).put("size", size).put("file", file.getPath()).put("at", System.currentTimeMillis()));
        keep(list);
        return new JSONObject().put("id", String.valueOf(id));
    }

    private void drop(String id) throws JSONException {
        JSONArray list = items(), left = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.getJSONObject(i);
            if (!String.valueOf(x.getLong("dm")).equals(id)) { left.put(x); continue; }
            manager.remove(x.getLong("dm"));
            File f = new File(x.getString("file"));
            if (f.exists() && !f.delete()) f.deleteOnExit();
            pace.remove(x.getLong("dm"));
        }
        keep(left);
    }

    private JSONArray view() throws JSONException {
        JSONArray list = items(), out = new JSONArray();
        if (list.length() == 0) return out;
        long[] ids = new long[list.length()];
        for (int i = 0; i < ids.length; i++) ids[i] = list.getJSONObject(i).getLong("dm");
        Map<Long, long[]> now = new HashMap<>();
        Map<Long, String> paths = new HashMap<>();
        try (Cursor c = manager.query(new DownloadManager.Query().setFilterById(ids))) {
            while (c != null && c.moveToNext()) {
                long id = number(c, DownloadManager.COLUMN_ID);
                now.put(id, new long[] { number(c, DownloadManager.COLUMN_STATUS), number(c, DownloadManager.COLUMN_REASON), number(c, DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR), number(c, DownloadManager.COLUMN_TOTAL_SIZE_BYTES) });
                int at = c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
                String u = at < 0 ? null : c.getString(at);
                if (u != null && u.startsWith("file:")) paths.put(id, Uri.parse(u).getPath());
            }
        }
        boolean changed = false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.getJSONObject(i);
            long id = x.getLong("dm");
            long[] d = now.get(id);
            if (paths.get(id) != null && !paths.get(id).equals(x.getString("file"))) { x.put("file", paths.get(id)); changed = true; }
            File f = new File(x.getString("file"));
            int status = d == null ? 0 : (int) d[0];
            long size = d != null && d[3] > 0 ? d[3] : x.optLong("size"), done = d == null ? 0 : Math.max(0, d[2]);
            String state, error = "", note = "";
            double speed = 0;
            if (x.optBoolean("ok") || status == DownloadManager.STATUS_SUCCESSFUL) {
                if (!x.optBoolean("ok")) { x.put("ok", true); changed = true; }
                long there = f.isFile() ? f.length() : 0, want = x.optLong("size");
                // Un enlace caducado puede responder con una página en vez del vídeo.
                if (there > 0 && want > 50 << 20 && there < want / 2) { state = "error"; error = "El enlace ya no vale. Pulsa Reintentar para pedir otro."; }
                else { state = there > 0 ? "lista" : "falta"; if (there > 0) size = there; done = there; }
            } else if (status == DownloadManager.STATUS_RUNNING) {
                state = "baja";
                speed = speed(id, done);
            } else if (status == DownloadManager.STATUS_PENDING || status == DownloadManager.STATUS_PAUSED) {
                state = "espera";
                int why = (int) d[1];
                note = status == DownloadManager.STATUS_PENDING ? "" : why == DownloadManager.PAUSED_QUEUED_FOR_WIFI ? "Esperando a la wifi" : why == DownloadManager.PAUSED_WAITING_FOR_NETWORK ? "Esperando conexión" : "Vuelve a intentarlo en un momento";
            } else {
                state = "error";
                int why = d == null ? 0 : (int) d[1];
                error = d == null ? "La descarga se canceló." : why == DownloadManager.ERROR_INSUFFICIENT_SPACE ? "No queda espacio en este aparato." : why >= 400 && why < 500 ? "El enlace ya no vale. Pulsa Reintentar para pedir otro." : "No se ha podido descargar. Pulsa Reintentar.";
            }
            out.put(new JSONObject().put("id", String.valueOf(id)).put("link", x.getString("link")).put("name", x.getString("name")).put("size", size).put("done", done).put("state", state)
                .put("error", error).put("note", note).put("at", x.optLong("at")).put("speed", speed).put("url", state.equals("lista") ? Uri.fromFile(f).toString() : ""));
        }
        if (changed) keep(list);
        return out;
    }

    private double speed(long id, long done) {
        double t = SystemClock.elapsedRealtime() / 1000.0;
        double[] p = pace.get(id);
        if (p == null || done < p[1]) { pace.put(id, new double[] { t, done, 0 }); return 0; }
        if (t - p[0] < 1) return p[2];
        double v = (done - p[1]) / (t - p[0]);
        p[2] = p[2] > 0 ? p[2] * .6 + v * .4 : v;
        p[0] = t;
        p[1] = done;
        return p[2];
    }

    private static long number(Cursor c, String column) { int i = c.getColumnIndex(column); return i < 0 ? 0 : c.getLong(i); }
    private static String gigas(long n) { return n >= 1L << 30 ? String.format(java.util.Locale.GERMANY, "%.1f GB", n / (double) (1L << 30)) : (n >> 20) + " MB"; }

    private static String clean(String name) {
        String s = name.replaceAll("[\\\\/:*?\"<>|%#\\p{Cntrl}]+", " ").replaceAll("\\s+", " ").trim();
        while (s.startsWith(".")) s = s.substring(1).trim();
        int dot = s.lastIndexOf('.');
        String end = dot > 0 && s.length() - dot <= 6 ? s.substring(dot) : "", head = end.isEmpty() ? s : s.substring(0, dot);
        if (head.length() > 90) head = head.substring(0, 90).trim(); // el sistema limita el nombre en bytes, y una tilde ocupa dos
        return (head.isEmpty() ? "Vídeo" : head) + end;
    }

    private static File spare(File dir, String name, JSONArray list) throws JSONException {
        int dot = name.lastIndexOf('.');
        String head = dot > 0 ? name.substring(0, dot) : name, end = dot > 0 ? name.substring(dot) : "";
        for (int n = 1; ; n++) {
            File f = new File(dir, n == 1 ? name : head + " (" + n + ")" + end);
            boolean taken = f.exists();
            for (int i = 0; i < list.length() && !taken; i++) taken = list.getJSONObject(i).getString("file").equals(f.getPath());
            if (!taken) return f;
        }
    }
}
