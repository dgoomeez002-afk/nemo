package app.nemo.tv;

import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.*;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;
import org.json.*;

/** Prueba los tres protocolos de «Ver en otra pantalla» contra aparatos de mentira que se comportan como los de verdad. */
public class Prueba {
    static int bad;
    static void ok(String n, boolean v, Object... x) { System.out.println((v ? "BIEN  " : "MAL   ") + n + (v || x.length == 0 ? "" : " " + Arrays.toString(x))); if (!v) bad++; }

    // ---------- un Chromecast ----------
    static List<JSONObject> got = new CopyOnWriteArrayList<>();
    static volatile boolean fails;
    static int varint(DataInputStream in) throws IOException { int v = 0; for (int s = 0; ; s += 7) { int b = in.readUnsignedByte(); v |= (b & 127) << s; if (b < 128) return v; } }
    static void put(ByteArrayOutputStream b, int field, String s) throws IOException { byte[] t = s.getBytes("UTF-8"); b.write(field << 3 | 2); int n = t.length; while (n > 127) { b.write(n & 127 | 128); n >>>= 7; } b.write(n); b.write(t); }
    static void say(OutputStream o, String from, String ns, JSONObject m) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); b.write(8); b.write(0); put(b, 2, from); put(b, 3, "sender-nemo"); put(b, 4, "urn:x-cast:com.google.cast." + ns); b.write(40); b.write(0); put(b, 6, m.toString());
        synchronized (o) { DataOutputStream d = new DataOutputStream(o); d.writeInt(b.size()); d.write(b.toByteArray()); d.flush(); }
    }
    static JSONObject status(double t, String state, String why) {
        JSONObject s = new JSONObject().put("mediaSessionId", 7).put("playerState", state).put("currentTime", t).put("playbackRate", 1); if (why != null) s.put("idleReason", why); else s.put("media", new JSONObject().put("duration", 5400));
        return new JSONObject().put("type", "MEDIA_STATUS").put("status", new JSONArray().put(s));
    }
    static int chromecast(String store) throws Exception {
        KeyStore k = KeyStore.getInstance("PKCS12"); try (InputStream in = new FileInputStream(store)) { k.load(in, "secreto".toCharArray()); }
        KeyManagerFactory f = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()); f.init(k, "secreto".toCharArray());
        SSLContext c = SSLContext.getInstance("TLS"); c.init(f.getKeyManagers(), null, null);
        ServerSocket s = c.getServerSocketFactory().createServerSocket(0);
        Thread t = new Thread(() -> { for (;;) try { Socket a = s.accept(); new Thread(() -> { try { serve(a); } catch (Exception e) { } }).start(); } catch (IOException e) { return; } }); t.setDaemon(true); t.start();
        return s.getLocalPort();
    }
    static void serve(Socket a) throws Exception {
        DataInputStream in = new DataInputStream(a.getInputStream()); OutputStream o = a.getOutputStream(); double pos = 0; String state = "PLAYING"; boolean open = false;
        say(o, "receiver-0", "tp.heartbeat", new JSONObject().put("type", "PING"));
        for (;;) {
            byte[] m = new byte[in.readInt()]; in.readFully(m); DataInputStream d = new DataInputStream(new ByteArrayInputStream(m)); Map<Integer, String> x = new HashMap<>();
            while (d.available() > 0) { int tag = varint(d); if ((tag & 7) == 0) varint(d); else { byte[] v = new byte[varint(d)]; d.readFully(v); x.put(tag >> 3, new String(v, "UTF-8")); } }
            JSONObject q = new JSONObject(x.get(6)).put("to", x.get(3)).put("ns", x.get(4)); if (!q.getString("type").equals("GET_STATUS")) got.add(q);
            switch (q.getString("type")) {
                case "LAUNCH": say(o, "receiver-0", "receiver", new JSONObject().put("type", "RECEIVER_STATUS").put("status", new JSONObject())); Thread.sleep(300); say(o, "receiver-0", "receiver", new JSONObject().put("type", "RECEIVER_STATUS").put("status", new JSONObject().put("applications", new JSONArray().put(new JSONObject().put("appId", "CC1AD845").put("transportId", "web-5"))))); break;
                case "LOAD": if (fails) { say(o, "web-5", "media", new JSONObject().put("type", "LOAD_FAILED")); break; } pos = q.getDouble("currentTime"); open = true; state = "PLAYING"; say(o, "web-5", "media", status(pos, state, null)); break;
                case "PAUSE": state = "PAUSED"; say(o, "web-5", "media", status(pos, state, null)); break;
                case "PLAY": state = "PLAYING"; say(o, "web-5", "media", status(pos, state, null)); break;
                case "SEEK": pos = q.getDouble("currentTime"); say(o, "web-5", "media", status(pos, state, null)); if (pos > 5390) { open = false; say(o, "web-5", "media", status(pos, "IDLE", "FINISHED")); } break;
                case "GET_STATUS": if (q.getString("to").equals("web-5") && open) say(o, "web-5", "media", status(pos, state, null)); break;
                default: break;
            }
        }
    }
    static JSONObject last(String type) { for (int i = got.size() - 1; i >= 0; i--) if (got.get(i).getString("type").equals(type)) return got.get(i); return null; }

    // ---------- una tele con DLNA ----------
    static List<String> soap = new CopyOnWriteArrayList<>();
    static volatile String transport = "STOPPED", rel = "0:00:00", target = "";
    static int dlna(String control) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/ficha.xml", e -> { byte[] b = ("<?xml version=\"1.0\"?><root xmlns=\"urn:schemas-upnp-org:device-1-0\"><device><friendlyName>Tele de Pepe &amp; Ana</friendlyName><serviceList><service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/rc</controlURL></service><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>" + control + "</controlURL></service></serviceList></device></root>").getBytes("UTF-8"); e.sendResponseHeaders(200, b.length); e.getResponseBody().write(b); e.close(); });
        s.createContext("/av", e -> {
            String a = e.getRequestHeaders().getFirst("SOAPAction").replaceAll(".*#|\"", ""), q = new String(e.getRequestBody().readAllBytes(), "UTF-8"), r = ""; soap.add(a + " " + q);
            if (a.equals("Play")) transport = "PLAYING"; if (a.equals("Pause")) transport = "PAUSED_PLAYBACK"; if (a.equals("Stop")) transport = "STOPPED"; if (a.equals("Seek")) rel = q.replaceAll("(?s).*<Target>(.*)</Target>.*", "$1");
            if (a.equals("GetTransportInfo")) r = "<CurrentTransportState>" + transport + "</CurrentTransportState>"; if (a.equals("GetPositionInfo")) r = "<TrackDuration>1:30:00</TrackDuration><RelTime>" + rel + "</RelTime>";
            byte[] b = ("<s:Envelope><s:Body><u:" + a + "Response>" + r + "</u:" + a + "Response></s:Body></s:Envelope>").getBytes("UTF-8"); e.sendResponseHeaders(200, b.length); e.getResponseBody().write(b); e.close();
        });
        s.start(); return s.getAddress().getPort();
    }

    public static void main(String[] args) throws Exception {
        JSONObject video = new JSONObject().put("url", "https://cdn.test/v%20e.mkv?a=1&b=2").put("title", "El faro & \"yo\" <ñ>").put("pos", 65).put("mime", "video/x-matroska").put("image", "https://cdn.test/i.jpg");
        Chromecast c = new Chromecast("127.0.0.1", chromecast(args[0])); c.play(video); Thread.sleep(600);
        JSONObject l = last("LOAD"), s = c.state();
        ok("Chromecast: abre y manda el vídeo", l != null && l.getString("to").equals("web-5") && l.getDouble("currentTime") == 65 && l.getJSONObject("media").getString("contentId").equals(video.getString("url")) && l.getJSONObject("media").getJSONObject("metadata").getString("title").equals(video.getString("title")), l);
        ok("Chromecast: estado", s.getBoolean("playing") && s.getDouble("dur") == 5400 && s.getDouble("pos") >= 65 && !s.getBoolean("ended"), s);
        ok("Chromecast: contesta al latido", last("PONG") != null);
        c.command("pause", 0, 0); Thread.sleep(300); s = c.state(); ok("Chromecast: pausa", !s.getBoolean("playing") && !s.getBoolean("buffering"), s);
        c.command("seek", 900, 0); Thread.sleep(300); s = c.state(); ok("Chromecast: salta", Math.abs(s.getDouble("pos") - 900) < 2, s);
        c.play(video.put("pos", 0)); Thread.sleep(400); s = c.state(); ok("Chromecast: otro vídeo sin reconectar", s.getBoolean("playing") && s.getDouble("pos") < 3 && got.stream().filter(x -> x.getString("type").equals("LAUNCH")).count() == 1, s);
        c.command("seek", 5395, 0); Thread.sleep(400); s = c.state(); ok("Chromecast: al acabar avisa", s.getBoolean("ended"), s);
        fails = true; c.play(video); Thread.sleep(400); s = c.state(); ok("Chromecast: formato no admitido", s.optString("error").contains("formato"), s); fails = false; c.close();
        try { new Chromecast("127.0.0.1", 9).play(video); ok("Chromecast apagado", false); } catch (Exception e) { ok("Chromecast apagado: da error", true); }

        Dlna d = Dlna.read("http://127.0.0.1:" + dlna("/av") + "/ficha.xml"); ok("DLNA: nombre", d != null && d.name.equals("Tele de Pepe & Ana"), d == null ? null : d.name);
        ok("DLNA: rechaza una ficha que manda a otro aparato", Dlna.read("http://127.0.0.1:" + dlna("http://10.0.0.9/av") + "/ficha.xml") == null);
        d.play(video.put("pos", 3725)); String set = soap.stream().filter(x -> x.startsWith("SetAV")).findFirst().orElse("");
        ok("DLNA: manda el enlace bien escrito", set.contains("<CurrentURI>https://cdn.test/v%20e.mkv?a=1&amp;b=2</CurrentURI>") && set.contains("video/x-matroska"), set);
        javax.xml.parsers.DocumentBuilder p = javax.xml.parsers.DocumentBuilderFactory.newInstance().newDocumentBuilder();
        String meta = p.parse(new org.xml.sax.InputSource(new StringReader(set.substring(set.indexOf(' ') + 1)))).getElementsByTagName("CurrentURIMetaData").item(0).getTextContent();
        ok("DLNA: título", p.parse(new org.xml.sax.InputSource(new StringReader(meta))).getElementsByTagName("dc:title").item(0).getTextContent().equals(video.getString("title")), meta);
        s = d.state(); ok("DLNA: empieza donde iba", rel.equals("01:02:05") && s.getDouble("pos") == 3725 && s.getDouble("dur") == 5400 && s.getBoolean("playing"), rel, s);
        d.command("pause", 0, 0); s = d.state(); ok("DLNA: pausa", !s.getBoolean("playing") && !s.getBoolean("ended"), s);
        transport = "STOPPED"; s = d.state(); ok("DLNA: al acabar avisa", s.getBoolean("ended"), s);

        SetupServer[] tv = new SetupServer[1]; List<String> asked = new CopyOnWriteArrayList<>();
        tv[0] = new SetupServer(new byte[0], NemoTv.PATH, (id, json) -> { asked.add(json); tv[0].reply(id, json.contains("infantil") ? "{\"refused\":\"Perfil infantil\"}" : "{\"pos\":12,\"playing\":true}"); });
        NemoTv n = new NemoTv("127.0.0.1", tv[0].port()); n.play(video); s = n.state();
        ok("Otra tele con Nemo", s.getDouble("pos") == 12 && new JSONObject(asked.get(0)).getJSONObject("media").getString("title").equals(video.getString("title")), s, asked);
        try { n.play(new JSONObject().put("title", "infantil")); ok("rechazo", false); } catch (IOException e) { ok("Otra tele: explica el rechazo", e.getMessage().equals("Perfil infantil")); }
        HttpURLConnection w = (HttpURLConnection) new URL("http://127.0.0.1:" + tv[0].port() + "/nemo-cast/api").openConnection(); w.setRequestMethod("POST"); w.setDoOutput(true); w.getOutputStream().write("{}".getBytes());
        ok("Una web no puede mandar vídeos a la tele", w.getResponseCode() == 403 && asked.size() == 3, asked.size());
        System.exit(bad == 0 ? 0 : 1);
    }
}
