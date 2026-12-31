package app.nemo.tv;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Teles y aparatos con DLNA (Samsung, LG, Sony…): órdenes sencillas por HTTP. */
final class Dlna implements Link {
    private static final String AV = "urn:schemas-upnp-org:service:AVTransport:1";
    final String name;
    private final URL control;
    private boolean started;
    private long since;

    private Dlna(String name, URL control) { this.name = name; this.control = control; }

    /** Lee la ficha del aparato. Null si no sabe reproducir. */
    static Dlna read(String location) throws Exception {
        URL at = new URL(location);
        if (!at.getProtocol().equals("http")) return null;
        String x = http("GET", at, null, null), name = tag(x, "friendlyName");
        Matcher m = Pattern.compile("<service>(.*?)</service>", Pattern.DOTALL).matcher(x);
        while (m.find()) if (m.group(1).contains("service:AVTransport:")) {
            String base = tag(x, "URLBase"), path = tag(m.group(1), "controlURL");
            if (path == null) continue;
            URL control = new URL(base == null || base.isEmpty() ? at : new URL(base), plain(path));
            return at.getHost().equals(control.getHost()) ? new Dlna(name == null ? at.getHost() : plain(name), control) : null; // las órdenes, solo al propio aparato
        }
        return null;
    }

    @Override public void play(JSONObject m) throws Exception {
        started = false; since = System.currentTimeMillis();
        String url = m.getString("url"), mime = m.optString("mime", "video/mp4");
        String meta = "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\"><item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>"
            + safe(m.optString("title", "Vídeo")) + "</dc:title><upnp:class>object.item.videoItem.movie</upnp:class><res protocolInfo=\"http-get:*:" + mime + ":*\">" + safe(url) + "</res></item></DIDL-Lite>";
        try { call("Stop", ""); } catch (IOException ignored) { }
        call("SetAVTransportURI", "<CurrentURI>" + safe(url) + "</CurrentURI><CurrentURIMetaData>" + safe(meta) + "</CurrentURIMetaData>");
        call("Play", "<Speed>1</Speed>");
        double pos = m.optDouble("pos", 0);
        if (pos > 5) for (int i = 0; i < 12; i++) { // solo acepta saltar cuando ya ha empezado
            Thread.sleep(700);
            if ("PLAYING".equals(tag(call("GetTransportInfo", ""), "CurrentTransportState"))) { try { command("seek", pos, 0); } catch (IOException ignored) { } break; }
        }
    }

    @Override public void command(String n, double a, double b) throws Exception {
        switch (n) {
            case "play": call("Play", "<Speed>1</Speed>"); break;
            case "pause": call("Pause", ""); break;
            case "stop": call("Stop", ""); break;
            case "seek": call("Seek", "<Unit>REL_TIME</Unit><Target>" + clock(a) + "</Target>"); break;
            default: break;
        }
    }

    @Override public JSONObject state() throws Exception {
        String t = tag(call("GetTransportInfo", ""), "CurrentTransportState"), p = call("GetPositionInfo", "");
        boolean on = "PLAYING".equals(t), idle = "STOPPED".equals(t) || "NO_MEDIA_PRESENT".equals(t);
        if (on) started = true;
        JSONObject o = new JSONObject().put("pos", seconds(tag(p, "RelTime"))).put("dur", seconds(tag(p, "TrackDuration"))).put("playing", on).put("buffering", "TRANSITIONING".equals(t) || (idle && !started)).put("ended", idle && started);
        if (idle && !started && System.currentTimeMillis() - since > 25000) o.put("error", "Ese dispositivo no ha podido abrir el vídeo. Puede que no admita su formato.");
        return o;
    }

    @Override public void close() { }

    private String call(String action, String args) throws Exception {
        return http("POST", control, "\"" + AV + "#" + action + "\"", "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:"
            + action + " xmlns:u=\"" + AV + "\"><InstanceID>0</InstanceID>" + args + "</u:" + action + "></s:Body></s:Envelope>");
    }

    private static String http(String method, URL url, String action, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        c.setConnectTimeout(4000); c.setReadTimeout(8000); c.setRequestMethod(method);
        if (body != null) {
            c.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\""); c.setRequestProperty("SOAPAction", action);
            c.setDoOutput(true); c.getOutputStream().write(body.getBytes("UTF-8"));
        }
        int code = c.getResponseCode();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream()) { byte[] b = new byte[8192]; for (int n; in != null && out.size() < 1 << 20 && (n = in.read(b)) > 0; ) out.write(b, 0, n); }
        c.disconnect();
        if (code >= 400) throw new IOException("El dispositivo ha rechazado la orden (" + code + ").");
        return out.toString("UTF-8");
    }

    static String tag(String x, String name) { Matcher m = Pattern.compile("<(?:\\w+:)?" + name + "(?:\\s[^>]*)?>(.*?)</(?:\\w+:)?" + name + ">", Pattern.DOTALL).matcher(x); return m.find() ? m.group(1).trim() : null; }
    static String safe(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;"); }
    private static String plain(String s) { return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&"); }
    static String clock(double t) { int s = (int) t; return String.format(Locale.ROOT, "%02d:%02d:%02d", s / 3600, s / 60 % 60, s % 60); }
    static double seconds(String t) {
        if (t == null) return 0;
        try { double v = 0; for (String p : t.split(":")) v = v * 60 + Double.parseDouble(p); return v; } catch (NumberFormatException e) { return 0; }
    }
}
