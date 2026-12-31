package app.nemo.tv;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.Charset;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Página para configurar Nemo desde el móvil en la misma red. Solo vive mientras la tele muestra el QR,
 * y todo cuelga de un código aleatorio que va dentro de ese QR. Nunca devuelve claves guardadas.
 */
final class SetupServer {
    interface Handler { void ask(int id, String json); }

    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final int MAX_HEAD = 16384, MAX_BODY = 2 << 20;
    private final byte[] page;
    private final Handler handler;
    private final String token;
    private final boolean cast; // recibe vídeos de otros Nemo de la red, en vez de servir la página del QR
    private final ServerSocket socket;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final AtomicInteger ids = new AtomicInteger();
    private final Map<Integer, BlockingQueue<String>> waiting = new ConcurrentHashMap<>();

    SetupServer(byte[] page, Handler handler) throws IOException { this(page, null, handler); }
    SetupServer(byte[] page, String fixed, Handler handler) throws IOException {
        this.token = fixed == null ? randomToken() : fixed;
        this.cast = fixed != null;
        this.page = page;
        this.handler = handler;
        socket = new ServerSocket(0);
        Thread t = new Thread(this::accept, "nemo-setup");
        t.setDaemon(true);
        t.start();
    }

    /** Dirección para el QR, o null si no hay red local. */
    String url() {
        String ip = localAddress();
        return ip == null ? null : "http://" + ip + ":" + socket.getLocalPort() + "/" + token;
    }

    int port() { return socket.getLocalPort(); }

    void reply(int id, String json) {
        BlockingQueue<String> q = waiting.get(id);
        if (q != null) q.offer(json);
    }

    void stop() {
        try { socket.close(); } catch (IOException ignored) { }
        pool.shutdownNow();
    }

    private void accept() {
        while (!socket.isClosed()) {
            try {
                Socket s = socket.accept();
                pool.execute(() -> { try (Socket c = s) { c.setSoTimeout(8000); serve(c); } catch (Exception ignored) { } });
            } catch (Exception e) { if (socket.isClosed()) return; }
        }
    }

    private void serve(Socket c) throws Exception {
        InputStream in = new BufferedInputStream(c.getInputStream());
        OutputStream out = c.getOutputStream();
        String head = readHead(in);
        String[] lines = head.split("\r\n"), first = lines[0].split(" ");
        if (first.length < 2) return;
        String path = first[1];
        if (!cast && first[0].equals("GET") && path.equals("/" + token)) { send(out, 200, "text/html; charset=utf-8", page); return; }
        if (!first[0].equals("POST") || !path.equals("/" + token + "/api")) { send(out, 404, "text/plain; charset=utf-8", "No existe".getBytes(UTF8)); return; }
        // Una página web abierta en casa no puede poner esta cabecera, así que no puede mandar vídeos a la tele.
        if (cast && !head.toLowerCase(Locale.ROOT).contains("\r\nx-nemo: 1")) { send(out, 403, "text/plain", new byte[0]); return; }
        int length = 0;
        for (String l : lines) if (l.toLowerCase(Locale.ROOT).startsWith("content-length:")) length = Integer.parseInt(l.substring(15).trim());
        if (length <= 0 || length > MAX_BODY) { send(out, 413, "text/plain", new byte[0]); return; }
        byte[] body = new byte[length];
        for (int n = 0; n < length; ) { int r = in.read(body, n, length - n); if (r < 0) return; n += r; }

        int id = ids.incrementAndGet();
        BlockingQueue<String> q = new ArrayBlockingQueue<>(1);
        waiting.put(id, q);
        try {
            handler.ask(id, new String(body, UTF8));
            String answer = q.poll(45, TimeUnit.SECONDS);
            send(out, 200, "application/json; charset=utf-8", (answer == null ? "{\"error\":\"La tele no responde.\"}" : answer).getBytes(UTF8));
        } finally { waiting.remove(id); }
    }

    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        for (int state = 0, c; state < 4; ) {
            if ((c = in.read()) < 0 || b.size() > MAX_HEAD) throw new IOException("Petición no válida");
            b.write(c);
            state = c == (state % 2 == 0 ? '\r' : '\n') ? state + 1 : c == '\r' ? 1 : 0;
        }
        return b.toString("UTF-8");
    }

    private static void send(OutputStream out, int code, String type, byte[] body) throws IOException {
        out.write(("HTTP/1.1 " + code + (code == 200 ? " OK" : " Error") + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
            + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n").getBytes(UTF8));
        out.write(body);
        out.flush();
    }

    private static String randomToken() {
        String abc = "abcdefghjkmnpqrstuvwxyz23456789";
        SecureRandom r = new SecureRandom();
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < 12; i++) s.append(abc.charAt(r.nextInt(abc.length())));
        return s.toString();
    }

    private static String localAddress() {
        String other = null;
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    if (n.getName().startsWith("wlan") || n.getName().startsWith("eth")) return a.getHostAddress();
                    other = a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return other;
    }
}
