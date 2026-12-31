package app.nemo.tv;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Busca dónde se puede ver un vídeo en la red de casa y lleva el mando a distancia. Solo busca mientras la lista está abierta. */
final class Casting {
    interface Listener { void list(String json); void state(String json); }
    private static final String NEMO = "_nemo._tcp.", CAST = "_googlecast._tcp.";

    private static final class Device { final String id, name, kind; final Link link; Device(String id, String name, String kind, Link link) { this.id = id; this.name = name; this.kind = kind; this.link = link; } }

    private final Context context;
    private final NsdManager nsd;
    private final Listener listener;
    private final Map<String, Device> found = new LinkedHashMap<>();
    private final List<NsdManager.DiscoveryListener> searches = new ArrayList<>();
    private final ArrayDeque<NsdServiceInfo> queue = new ArrayDeque<>();
    private final ScheduledExecutorService line = Executors.newSingleThreadScheduledExecutor();
    private ExecutorService readers;
    private boolean resolving;
    private volatile DatagramSocket ssdp;
    private NsdManager.RegistrationListener announced;
    private WifiManager.MulticastLock wifi;
    private volatile Device current;
    private ScheduledFuture<?> poll;
    private int misses;

    Casting(Context c, Listener l) { context = c.getApplicationContext(); listener = l; nsd = (NsdManager) context.getSystemService(Context.NSD_SERVICE); }

    // ---------- la tele se anuncia ----------
    synchronized void announce(int port) {
        silence();
        if (nsd == null) return;
        NsdServiceInfo i = new NsdServiceInfo();
        i.setServiceName("Nemo · " + model()); i.setServiceType(NEMO); i.setPort(port);
        announced = new NsdManager.RegistrationListener() {
            @Override public void onRegistrationFailed(NsdServiceInfo s, int e) { }
            @Override public void onUnregistrationFailed(NsdServiceInfo s, int e) { }
            @Override public void onServiceRegistered(NsdServiceInfo s) { }
            @Override public void onServiceUnregistered(NsdServiceInfo s) { }
        };
        try { nsd.registerService(i, NsdManager.PROTOCOL_DNS_SD, announced); } catch (RuntimeException e) { announced = null; }
    }
    synchronized void silence() {
        if (announced != null) try { nsd.unregisterService(announced); } catch (RuntimeException ignored) { }
        announced = null;
    }
    private static String model() {
        String m = Build.MODEL == null ? "Android TV" : Build.MODEL, b = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
        return b.isEmpty() || m.toLowerCase().startsWith(b.toLowerCase()) ? m : b + " " + m;
    }

    // ---------- buscar ----------
    synchronized void find() {
        stopFinding();
        found.clear(); queue.clear(); resolving = false;
        if (current != null) found.put(current.id, current);
        WifiManager w = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
        if (w != null) try { wifi = w.createMulticastLock("nemo"); wifi.setReferenceCounted(false); wifi.acquire(); } catch (RuntimeException ignored) { wifi = null; }
        if (nsd != null) for (String type : new String[] { NEMO, CAST }) {
            NsdManager.DiscoveryListener d = new NsdManager.DiscoveryListener() {
                @Override public void onStartDiscoveryFailed(String t, int e) { }
                @Override public void onStopDiscoveryFailed(String t, int e) { }
                @Override public void onDiscoveryStarted(String t) { }
                @Override public void onDiscoveryStopped(String t) { }
                @Override public void onServiceFound(NsdServiceInfo i) { synchronized (Casting.this) { queue.add(i); next(); } }
                @Override public void onServiceLost(NsdServiceInfo i) { }
            };
            try { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, d); searches.add(d); } catch (RuntimeException ignored) { }
        }
        readers = Executors.newFixedThreadPool(4);
        ExecutorService mine = readers;
        mine.execute(() -> searchDlna(mine));
        tell();
    }
    // Android solo resuelve una dirección a la vez.
    private void next() {
        if (resolving || queue.isEmpty()) return;
        resolving = true;
        try {
            nsd.resolveService(queue.poll(), new NsdManager.ResolveListener() {
                @Override public void onResolveFailed(NsdServiceInfo i, int e) { done(); }
                @Override public void onServiceResolved(NsdServiceInfo i) {
                    try {
                        InetAddress h = i.getHost();
                        String host = h.getHostAddress();
                        if (host != null && host.indexOf(':') < 0) {
                            boolean nemo = i.getServiceType().contains("_nemo");
                            byte[] fn = i.getAttributes() == null ? null : i.getAttributes().get("fn");
                            String name = nemo ? i.getServiceName().replace("\\032", " ") : fn != null ? new String(fn, "UTF-8") : i.getServiceName();
                            add(new Device((nemo ? "nemo:" : "cast:") + host + ":" + i.getPort(), name, nemo ? "Nemo" : "Chromecast", nemo ? new NemoTv(host, i.getPort()) : new Chromecast(host, i.getPort())));
                        }
                    } catch (Exception ignored) { }
                    done();
                }
                private void done() { synchronized (Casting.this) { resolving = false; next(); } }
            });
        } catch (RuntimeException e) { resolving = false; }
    }
    private void searchDlna(ExecutorService mine) {
        Set<String> seen = new HashSet<>();
        try (DatagramSocket s = new DatagramSocket()) {
            ssdp = s;
            s.setSoTimeout(1500);
            byte[] ask = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n").getBytes("UTF-8");
            byte[] b = new byte[4096];
            for (int round = 0; round < 6 && !mine.isShutdown(); round++) {
                if (round < 3) s.send(new DatagramPacket(ask, ask.length, InetAddress.getByName("239.255.255.250"), 1900));
                for (long end = System.currentTimeMillis() + 2500; System.currentTimeMillis() < end; ) {
                    DatagramPacket p = new DatagramPacket(b, b.length);
                    try { s.receive(p); } catch (java.net.SocketTimeoutException e) { continue; }
                    for (String l : new String(b, 0, p.getLength(), "UTF-8").split("\r\n")) if (l.toLowerCase().startsWith("location:")) {
                        String at = l.substring(9).trim(), from = p.getAddress().getHostAddress();
                        if (!(at.startsWith("http://" + from + ":") || at.startsWith("http://" + from + "/")) || !seen.add(at)) continue; // solo la ficha del propio aparato que contesta
                        mine.execute(() -> { try { Dlna d = Dlna.read(at); if (d != null) add(new Device("dlna:" + from + ":" + d.name, d.name, "DLNA", d)); } catch (Exception ignored) { } });
                    }
                }
            }
        } catch (Exception ignored) { } finally { ssdp = null; }
    }
    private synchronized void add(Device d) { if (found.containsKey(d.id)) return; found.put(d.id, d); tell(); }
    private void tell() {
        JSONArray l = new JSONArray();
        try { for (Device d : found.values()) l.put(new JSONObject().put("id", d.id).put("name", d.name).put("kind", d.kind)); } catch (Exception ignored) { }
        listener.list(l.toString());
    }
    synchronized void stopFinding() {
        for (NsdManager.DiscoveryListener d : searches) try { nsd.stopServiceDiscovery(d); } catch (RuntimeException ignored) { }
        searches.clear();
        DatagramSocket s = ssdp; if (s != null) s.close();
        if (readers != null) readers.shutdownNow(); readers = null;
        if (wifi != null) try { wifi.release(); } catch (RuntimeException ignored) { } wifi = null;
    }

    // ---------- mando ----------
    void play(String id, String json) {
        Device d; synchronized (this) { d = found.get(id); }
        if (d == null) { error("Ese dispositivo ya no está."); return; }
        run(() -> {
            if (current != null && current != d) { try { current.link.command("stop", 0, 0); } catch (Exception ignored) { } current.link.close(); }
            current = d; misses = 0;
            if (poll != null) poll.cancel(false);
            try { d.link.play(new JSONObject(json)); } catch (Exception e) { current = null; d.link.close(); error(message(e)); return; }
            poll = line.scheduleWithFixedDelay(this::look, 300, 1000, TimeUnit.MILLISECONDS);
        });
    }
    void command(String name, double a, double b) {
        run(() -> {
            Device d = current; if (d == null) return;
            try { d.link.command(name, a, b); } catch (Exception e) { if (!name.equals("stop")) error(message(e)); }
            if (name.equals("stop")) { if (poll != null) poll.cancel(false); d.link.close(); current = null; } else look();
        });
    }
    private void look() {
        Device d = current; if (d == null) return;
        try { listener.state(d.link.state().toString()); misses = 0; }
        catch (Exception e) { if (++misses >= 6) { if (poll != null) poll.cancel(false); d.link.close(); current = null; error("Se ha perdido la conexión con " + d.name + "."); } }
    }
    boolean active() { return current != null; }
    private void error(String text) { try { listener.state(new JSONObject().put("error", text).toString()); } catch (Exception ignored) { } }
    private static String message(Exception e) { String m = e.getMessage(); return e instanceof java.net.SocketTimeoutException || e instanceof java.net.ConnectException || m == null ? "El dispositivo no responde." : m; }
    private void run(Runnable r) { try { line.execute(r); } catch (RejectedExecutionException ignored) { } }

    void close() {
        stopFinding(); silence();
        Device d = current; current = null;
        if (d != null) new Thread(d.link::close).start();
        line.shutdownNow();
    }
}
