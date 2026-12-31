package app.nemo.tv;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.Charset;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONArray;
import org.json.JSONObject;

/** Habla con un Chromecast o una tele con Google Cast, sin servicios de Google: mensajes cortos por una conexión cifrada. */
final class Chromecast implements Link {
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final String APP = "CC1AD845", ME = "sender-nemo", RECEIVER = "receiver-0", NS = "urn:x-cast:com.google.cast.";
    private final String host;
    private final int port;
    private Socket socket;
    private OutputStream out;
    private int ids;
    private volatile String transport, error;
    private volatile int session;
    private volatile JSONObject media;
    private volatile long at;
    private volatile boolean closed, ended, loaded;
    private final Object lock = new Object();

    Chromecast(String host, int port) { this.host = host; this.port = port; }

    @Override public void play(JSONObject m) throws Exception {
        error = null; ended = loaded = false; media = null; session = 0;
        if (socket == null || socket.isClosed() || transport == null) connect();
        JSONObject meta = new JSONObject().put("metadataType", 0).put("title", m.optString("title"));
        if (!m.optString("image").isEmpty()) meta.put("images", new JSONArray().put(new JSONObject().put("url", m.getString("image"))));
        send(transport, "media", new JSONObject().put("type", "LOAD").put("autoplay", true).put("currentTime", m.optDouble("pos", 0)).put("media",
            new JSONObject().put("contentId", m.getString("url")).put("streamType", "BUFFERED").put("contentType", m.optString("mime", "video/mp4")).put("metadata", meta)));
    }

    private void connect() throws Exception {
        close(); closed = false; transport = null;
        // Los Chromecast usan un certificado propio: la conexión va cifrada, pero no se puede comprobar contra una autoridad.
        TrustManager[] any = { new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] c, String a) { }
            @Override public void checkServerTrusted(X509Certificate[] c, String a) { }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } };
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, any, new SecureRandom());
        Socket plain = new Socket();
        plain.connect(new InetSocketAddress(host, port), 6000);
        socket = tls.getSocketFactory().createSocket(plain, host, port, true);
        out = socket.getOutputStream();
        DataInputStream in = new DataInputStream(socket.getInputStream());
        Socket mine = socket;
        Thread t = new Thread(() -> listen(in, mine), "nemo-cast");
        t.setDaemon(true); t.start();
        send(RECEIVER, "tp.connection", new JSONObject().put("type", "CONNECT"));
        send(RECEIVER, "receiver", new JSONObject().put("type", "LAUNCH").put("appId", APP));
        synchronized (lock) { for (long end = System.currentTimeMillis() + 15000; transport == null && error == null && !closed && System.currentTimeMillis() < end; ) lock.wait(500); }
        if (transport == null) { close(); throw new IOException(error == null ? "El dispositivo no responde." : error); }
        send(transport, "tp.connection", new JSONObject().put("type", "CONNECT"));
    }

    @Override public void command(String name, double a, double b) throws Exception {
        if (name.equals("stop")) {
            if (transport != null && session != 0) send(transport, "media", new JSONObject().put("type", "STOP").put("mediaSessionId", session));
            return;
        }
        if (session == 0 || transport == null) return;
        JSONObject o = new JSONObject().put("mediaSessionId", session);
        switch (name) {
            case "play": o.put("type", "PLAY"); break;
            case "pause": o.put("type", "PAUSE"); break;
            case "seek": o.put("type", "SEEK").put("currentTime", a); break;
            case "speed": o.put("type", "SET_PLAYBACK_RATE").put("playbackRate", a); break;
            default: return;
        }
        send(transport, "media", o);
    }

    @Override public JSONObject state() throws Exception {
        if (closed || socket == null) return new JSONObject().put("error", error == null ? "Se ha perdido la conexión." : error);
        if (transport != null) send(transport, "media", new JSONObject().put("type", "GET_STATUS"));
        JSONObject m = media, o = new JSONObject();
        if (error != null) return o.put("error", error);
        String s = m == null ? "" : m.optString("playerState");
        boolean on = s.equals("PLAYING");
        double pos = m == null ? 0 : m.optDouble("currentTime", 0) + (on ? (System.currentTimeMillis() - at) / 1000.0 * m.optDouble("playbackRate", 1) : 0);
        JSONObject info = m == null ? null : m.optJSONObject("media");
        double dur = info == null ? 0 : info.optDouble("duration", 0);
        return o.put("pos", dur > 0 ? Math.min(pos, dur) : pos).put("dur", Double.isNaN(dur) ? 0 : dur).put("playing", on).put("buffering", !ended && !on && !s.equals("PAUSED")).put("ended", ended);
    }

    @Override public void close() {
        closed = true; transport = null;
        try { if (socket != null) socket.close(); } catch (IOException ignored) { }
        socket = null;
    }

    private void listen(DataInputStream in, Socket mine) {
        try {
            for (;;) {
                int n = in.readInt();
                if (n < 0 || n > 1 << 20) throw new IOException("mensaje");
                byte[] b = new byte[n];
                in.readFully(b);
                take(b);
            }
        } catch (Exception e) { if (mine == socket) closed = true; synchronized (lock) { lock.notifyAll(); } }
    }

    private void take(byte[] b) throws Exception {
        String from = "", space = "", text = "";
        for (int p = 0; p < b.length; ) {
            int[] at = { p };
            long tag = varint(b, at);
            int field = (int) (tag >> 3);
            if ((tag & 7) == 0) varint(b, at);
            else if ((tag & 7) == 2) {
                int len = (int) varint(b, at);
                if (len < 0 || at[0] + len > b.length) return;
                String s = new String(b, at[0], len, UTF8);
                if (field == 2) from = s; else if (field == 4) space = s; else if (field == 6) text = s;
                at[0] += len;
            } else return;
            p = at[0];
        }
        if (text.isEmpty()) return;
        JSONObject o = new JSONObject(text);
        String type = o.optString("type");
        if (type.equals("PING")) { send(from, "tp.heartbeat", new JSONObject().put("type", "PONG")); return; }
        if (type.equals("CLOSE") && from.equals(transport)) { ended = true; transport = null; return; }
        if (type.equals("LAUNCH_ERROR")) error = "El dispositivo no ha podido abrir el reproductor.";
        if (type.equals("LOAD_FAILED") || type.equals("LOAD_CANCELLED")) error = "Ese dispositivo no admite el formato de este vídeo.";
        if (type.equals("RECEIVER_STATUS") && space.endsWith("receiver")) {
            JSONArray apps = o.getJSONObject("status").optJSONArray("applications");
            for (int i = 0; apps != null && i < apps.length(); i++) if (APP.equals(apps.getJSONObject(i).optString("appId"))) transport = apps.getJSONObject(i).getString("transportId");
        }
        if (type.equals("MEDIA_STATUS")) {
            JSONArray l = o.optJSONArray("status");
            if (l != null && l.length() > 0) {
                JSONObject s = l.getJSONObject(0), old = media;
                if (!s.has("media") && old != null && old.has("media")) s.put("media", old.get("media"));
                String state = s.optString("playerState"), why = s.optString("idleReason");
                if (!state.equals("IDLE")) { loaded = true; session = s.optInt("mediaSessionId"); }
                media = s; at = System.currentTimeMillis();
                if (state.equals("IDLE") && loaded) { if (why.equals("ERROR")) error = "Ese dispositivo no admite el formato de este vídeo."; else ended = true; }
            }
        }
        synchronized (lock) { lock.notifyAll(); }
    }

    private void send(String to, String space, JSONObject o) throws Exception {
        if (!space.startsWith("tp.")) o.put("requestId", ++ids);
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(8); b.write(0); text(b, 2, ME); text(b, 3, to); text(b, 4, NS + space); b.write(40); b.write(0); text(b, 6, o.toString());
        byte[] m = b.toByteArray(), all = new byte[m.length + 4];
        for (int i = 0; i < 4; i++) all[i] = (byte) (m.length >> (24 - 8 * i));
        System.arraycopy(m, 0, all, 4, m.length);
        OutputStream o2 = out;
        if (o2 == null) throw new IOException("Sin conexión");
        synchronized (o2) { o2.write(all); o2.flush(); }
    }

    private static void text(ByteArrayOutputStream b, int field, String s) {
        byte[] t = s.getBytes(UTF8);
        b.write(field << 3 | 2);
        int n = t.length;
        while (n > 127) { b.write(n & 127 | 128); n >>>= 7; }
        b.write(n);
        b.write(t, 0, t.length);
    }

    private static long varint(byte[] b, int[] p) {
        long v = 0;
        for (int s = 0; p[0] < b.length && s < 64; s += 7) { byte x = b[p[0]++]; v |= (long) (x & 127) << s; if (x >= 0) break; }
        return v;
    }
}
