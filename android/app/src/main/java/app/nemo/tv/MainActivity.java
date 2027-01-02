package app.nemo.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.media3.ui.PlayerView;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Muestra la interfaz web incluida en la app y le presta red, teclado y reproductor nativos. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int BACK = 0xFF08191F, MAX_BODY = 16 * 1024 * 1024;
    private final ExecutorService frames = Executors.newSingleThreadExecutor();
    private NativePlayer video;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);
    private WebView web;
    private PlayerView screen;
    private FrameLayout root;
    private boolean small;
    private SetupServer setup;
    private Updater updater;
    private Casting casting;
    private Downloads downloads;
    private SetupServer receiver;
    private boolean phone, watching;
    private ValueCallback<Uri[]> picking;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        phone = isPhone();
        // En la tele, a pantalla completa siempre; en el móvil, con la barra de estado salvo al ver un vídeo.
        if (phone) { getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN); getWindow().setStatusBarColor(BACK); getWindow().setNavigationBarColor(BACK); }
        web = new WebView(this);
        web.setBackgroundColor(BACK);
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        // El vídeo va debajo y la interfaz encima, transparente mientras se reproduce.
        // No se toca ni coge el foco: en pequeño va delante de la interfaz, y los toques son para ella.
        screen = new PlayerView(this) { @Override public boolean dispatchTouchEvent(MotionEvent e) { return false; } };
        screen.setFocusable(false);
        screen.setDescendantFocusability(FrameLayout.FOCUS_BLOCK_DESCENDANTS);
        video = new NativePlayer(this, screen, s -> js("window.__player && __player(" + s + ")"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return assets.shouldInterceptRequest(r.getUrl());
            }
            // El puente solo existe para la interfaz incluida: cualquier otra web se abre fuera.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                try { startActivityForResult(p.createIntent(), 7); return true; } catch (ActivityNotFoundException e) { picking = null; return false; }
            }
        });
        downloads = new Downloads(getApplicationContext());
        casting = new Casting(this, new Casting.Listener() {
            @Override public void list(String json) { js("window.__castList && __castList(" + json + ")"); }
            @Override public void state(String json) { js("window.__castState && __castState(" + json + ")"); }
        });
        updater = new Updater(this, (percent, error) -> js("__update(" + percent + "," + (error == null ? "null" : JSONObject.quote(error)) + ")"));
        web.addJavascriptInterface(new Bridge(), "NemoNative");
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addView(screen);
        root.addView(web);
        setContentView(root);
        web.loadUrl("https://" + HOST + "/index.html");
        web.requestFocus();
    }

    /** Un móvil o una tableta: pantalla táctil y batería, y sin interfaz de tele. Muchos aparatos para la tele dicen tener pantalla táctil, pero ninguno lleva batería. */
    private boolean isPhone() {
        PackageManager p = getPackageManager();
        UiModeManager u = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        if (p.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || (u != null && u.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) || !p.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)) return false;
        Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        return b == null || b.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == 7 && picking != null) { picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); picking = null; }
    }

    /** En el móvil, el vídeo se ve apaisado y sin barras; al salir, todo vuelve a su sitio. */
    private void screen(boolean on) {
        if (!phone || watching == on) return;
        watching = on;
        setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        bars();
    }
    @SuppressWarnings("deprecation") private void bars() {
        getWindow().getDecorView().setSystemUiVisibility(watching ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION : View.SYSTEM_UI_FLAG_VISIBLE);
    }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has && watching) bars(); }

    // La tele solo recibe vídeos de la red mientras Nemo está en pantalla.
    private synchronized void openReceiver() {
        if (phone || receiver != null) return;
        try { receiver = new SetupServer(new byte[0], NemoTv.PATH, (id, json) -> js("window.__castIn && __castIn(" + id + "," + JSONObject.quote(json) + ")")); casting.announce(receiver.port()); } catch (Exception ignored) { }
    }
    private synchronized void closeReceiver() { if (receiver != null) receiver.stop(); receiver = null; casting.silence(); }

    private void js(String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER)
            return super.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), KeyEvent.KEYCODE_ENTER, e.getRepeatCount()));
        String media = !video.active() ? null : e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ? "toggle" : e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PLAY ? "play"
            : e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PAUSE || e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_STOP ? "pause" : e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ? "next" : e.getKeyCode() == KeyEvent.KEYCODE_MEDIA_REWIND ? "prev" : null;
        if (media != null) { if (e.getAction() == KeyEvent.ACTION_DOWN) js("window.__media && __media('" + media + "')"); return true; }
        return super.dispatchKeyEvent(e);
    }

    /** Con un vídeo en pequeño, mantener Atrás lo vuelve a poner a pantalla completa. */
    @Override public boolean onKeyLongPress(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK && small) { js("window.__small && __small()"); return true; }
        return super.onKeyLongPress(code, e);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.__back && __back())", handled -> { if (!"true".equals(handled)) finish(); });
    }

    @Override protected void onStart() { super.onStart(); web.onResume(); openReceiver(); }
    // En segundo plano no gasta: se para el vídeo y la interfaz, salvo que el móvil esté haciendo de mando.
    @Override protected void onStop() { super.onStop(); video.pause(); closeReceiver(); casting.stopFinding(); if (!casting.active()) web.onPause(); }
    @Override public void onTrimMemory(int level) { super.onTrimMemory(level); if (level >= TRIM_MEMORY_RUNNING_LOW && level != TRIM_MEMORY_UI_HIDDEN) js("window.__lean && __lean()"); }

    private void place(double x, double y, double w, double h, boolean over) {
        boolean on = w > 0;
        if (!on && !small) return;
        int W = web.getWidth(), H = web.getHeight();
        FrameLayout.LayoutParams p = on ? new FrameLayout.LayoutParams((int) Math.round(w * W), (int) Math.round(h * H)) : new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        if (on) { p.leftMargin = web.getLeft() + (int) Math.round(x * W); p.topMargin = web.getTop() + (int) Math.round(y * H); }
        p.gravity = android.view.Gravity.TOP | android.view.Gravity.LEFT;
        small = on;
        web.setBackgroundColor(on ? BACK : Color.TRANSPARENT);
        View top = on && over ? screen : web;
        if (root.getChildAt(root.getChildCount() - 1) != top) root.bringChildToFront(top);
        screen.setLayoutParams(p);
    }

    private synchronized void closeSetup() { if (setup != null) setup.stop(); setup = null; }

    @Override protected void onDestroy() {
        closeSetup();
        closeReceiver();
        casting.close();
        updater.close();
        video.release();
        frames.shutdownNow();
        pool.shutdownNow();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private class Bridge {
        @JavascriptInterface public boolean phone() { return phone; }
        /** Cierra la app. La interfaz lo pregunta antes. */
        @JavascriptInterface public void exit() { runOnUiThread(MainActivity.this::finish); }
        @JavascriptInterface public void screen(boolean on) { runOnUiThread(() -> MainActivity.this.screen(on)); }
        /** Lo copiado. Solo se lee cuando se pulsa «Pegar». */
        @JavascriptInterface public String clip() {
            java.util.concurrent.FutureTask<String> t = new java.util.concurrent.FutureTask<>(() -> {
                ClipData d = ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).getPrimaryClip();
                return d == null || d.getItemCount() == 0 ? "" : String.valueOf(d.getItemAt(0).coerceToText(MainActivity.this));
            });
            runOnUiThread(t);
            try { return t.get(3, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public void castFind() { pool.execute(casting::find); }
        @JavascriptInterface public void castStop() { pool.execute(casting::stopFinding); }
        @JavascriptInterface public void castPlay(String id, String json) { casting.play(id, json); }
        @JavascriptInterface public void castCmd(String name, double a, double b) { casting.command(name, a, b); }
        @JavascriptInterface public void castReply(int id, String json) { synchronized (MainActivity.this) { if (receiver != null) receiver.reply(id, json); } }
        /** Abre el vídeo en otra app, como VLC. Devuelve true si no hay ninguna. */
        @JavascriptInterface public boolean open(String url, String title) {
            try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "video/*").putExtra("title", title)); return false; } catch (ActivityNotFoundException e) { return true; }
        }
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public void update(String tag) { pool.execute(() -> updater.run(tag)); }
        /** Abre la página para el móvil y devuelve su dirección, o "" si no hay red local. */
        @JavascriptInterface public String setupStart() {
            synchronized (MainActivity.this) {
                closeSetup();
                try (InputStream in = getAssets().open("phone.html")) {
                    setup = new SetupServer(read(in).getBytes("UTF-8"), (id, json) -> js("__remote(" + id + "," + JSONObject.quote(json) + ")"));
                    String url = setup.url();
                    if (url != null) return url;
                } catch (Exception ignored) { }
                closeSetup();
                return "";
            }
        }
        @JavascriptInterface public void setupStop() { closeSetup(); }
        @JavascriptInterface public void setupReply(int id, String json) {
            synchronized (MainActivity.this) { if (setup != null) setup.reply(id, json); }
        }
        @JavascriptInterface public void keyboard() {
            runOnUiThread(() -> ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE)).showSoftInput(web, 0));
        }
        @JavascriptInterface public void load(String json) {
            runOnUiThread(() -> { web.setBackgroundColor(Color.TRANSPARENT); video.load(json); });
        }
        @JavascriptInterface public void player(String name, double a, double b) {
            runOnUiThread(() -> { if (name.equals("stop")) { place(0, 0, 0, 0, false); web.setBackgroundColor(BACK); } video.command(name, a, b); });
        }
        /** Descargas: list, folder, add, drop y mobile. Pide y devuelve JSON. */
        @JavascriptInterface public String down(String what, String value) { return downloads.run(what, value); }
        /** El vídeo en pequeño: dónde va, en partes de la pantalla. Con ancho 0 vuelve a ocuparla entera. */
        @JavascriptInterface public void mini(double x, double y, double w, double h, boolean over) { runOnUiThread(() -> place(x, y, w, h, over)); }
        /** Un trozo de un archivo en base64, para leer los capítulos sin descargarlo entero. */
        @JavascriptInterface public void bytes(int id, String url, double start, double length, String headers) {
            pool.execute(() -> {
                int status = 0;
                String text = "";
                try {
                    int max = (int) Math.min(length, 1 << 20);
                    if (url.startsWith("file:")) { // un vídeo descargado
                        java.io.File f = downloads.mine(url);
                        byte[] b = new byte[(int) Math.max(0, Math.min(max, f == null ? 0 : f.length() - (long) start))];
                        try (java.io.RandomAccessFile r = new java.io.RandomAccessFile(f, "r")) { r.seek((long) start); r.readFully(b); }
                        js("__http(" + id + ",206," + JSONObject.quote(Base64.encodeToString(b, Base64.NO_WRAP)) + ")");
                        return;
                    }
                    JSONObject h = new JSONObject(headers).put("Range", "bytes=" + (long) start + "-" + ((long) start + max - 1));
                    HttpURLConnection c = connect("GET", new URL(url), h, "");
                    if (c.getResponseCode() == 206 || (c.getResponseCode() == 200 && start == 0)) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] b = new byte[16384];
                        try (InputStream in = c.getInputStream()) { for (int n; out.size() < max && (n = in.read(b, 0, Math.min(b.length, max - out.size()))) > 0; ) out.write(b, 0, n); }
                        text = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                        status = 206;
                    }
                    c.disconnect();
                } catch (Exception e) { status = 0; }
                js("__http(" + id + "," + status + "," + JSONObject.quote(text) + ")");
            });
        }
        @JavascriptInterface public void frame(int id, String url, double second, String headers) {
            frames.execute(() -> {
                String text = "";
                try { text = video.frame(url, second, headers); } catch (Exception | OutOfMemoryError e) { text = ""; }
                js("__http(" + id + "," + (text.isEmpty() ? 0 : 200) + "," + JSONObject.quote(text) + ")");
            });
        }
        @JavascriptInterface public void http(int id, String method, String url, String headers, String body) {
            pool.execute(() -> {
                int status = 0;
                String text = "";
                try {
                    HttpURLConnection c = connect(method, new URL(url), new JSONObject(headers), body);
                    status = c.getResponseCode();
                    try (InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream()) { text = read(in); }
                    c.disconnect();
                } catch (Exception e) { status = 0; }
                js("__http(" + id + "," + status + "," + JSONObject.quote(text) + ")");
            });
        }
    }

    private static HttpURLConnection connect(String method, URL url, JSONObject headers, String body) throws Exception {
        String home = url.getHost();
        for (int hop = 0; hop < 6; hop++) {
            if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) break;
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(18000);
            c.setRequestMethod(method);
            c.setRequestProperty("User-Agent", "Nemo/1.0");
            for (Iterator<String> k = headers.keys(); k.hasNext(); ) {
                String name = k.next();
                // La clave nunca viaja a otro dominio tras una redirección.
                if (name.equalsIgnoreCase("Authorization") && !home.equalsIgnoreCase(url.getHost())) continue;
                c.setRequestProperty(name, headers.getString(name));
            }
            if (method.equals("POST") || method.equals("PUT")) {
                c.setDoOutput(true);
                c.getOutputStream().write(body.getBytes("UTF-8"));
            }
            int code = c.getResponseCode();
            String next = c.getHeaderField("Location");
            if (code < 300 || code >= 400 || next == null) return c;
            url = new URL(url, next);
            c.disconnect();
            if (code != 307 && code != 308) method = "GET";
        }
        throw new java.io.IOException("Demasiadas redirecciones");
    }

    private static String read(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) {
            out.write(b, 0, n);
            if (out.size() > MAX_BODY) throw new java.io.IOException("Respuesta demasiado grande");
        }
        return out.toString("UTF-8");
    }
}
