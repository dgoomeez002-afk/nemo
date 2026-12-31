package app.nemo.tv;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** Otra tele con Nemo abierto: reproduce con su propio motor, así que admite lo mismo que ella. */
final class NemoTv implements Link {
    static final String PATH = "nemo-cast";
    private final URL api;

    NemoTv(String host, int port) throws Exception { api = new URL("http://" + host + ":" + port + "/" + PATH + "/api"); }

    @Override public void play(JSONObject m) throws Exception { ask(new JSONObject().put("action", "play").put("media", m)); }
    @Override public void command(String name, double a, double b) throws Exception { ask(new JSONObject().put("action", "cmd").put("name", name).put("a", a).put("b", b)); }
    @Override public JSONObject state() throws Exception { return ask(new JSONObject().put("action", "state")); }
    @Override public void close() { }

    private JSONObject ask(JSONObject o) throws Exception {
        HttpURLConnection c = (HttpURLConnection) api.openConnection();
        c.setConnectTimeout(4000); c.setReadTimeout(12000); c.setRequestMethod("POST");
        c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("X-Nemo", "1"); c.setDoOutput(true);
        c.getOutputStream().write(o.toString().getBytes("UTF-8"));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) { byte[] b = new byte[8192]; for (int n; out.size() < 1 << 20 && (n = in.read(b)) > 0; ) out.write(b, 0, n); }
        c.disconnect();
        JSONObject r = new JSONObject(out.toString("UTF-8"));
        if (r.has("refused")) throw new IOException(r.getString("refused"));
        return r;
    }
}
