package app.nemo.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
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
    private static final int PLAYER = 1, MAX_BODY = 16 * 1024 * 1024;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);
    private WebView web;
    private SetupServer setup;
    private Updater updater;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF08191F);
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
        updater = new Updater(this, (percent, error) -> js("__update(" + percent + "," + (error == null ? "null" : JSONObject.quote(error)) + ")"));
        web.addJavascriptInterface(new Bridge(), "NemoNative");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
        web.requestFocus();
    }

    private void js(String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER)
            return super.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), KeyEvent.KEYCODE_ENTER, e.getRepeatCount()));
        return super.dispatchKeyEvent(e);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.__back && __back())", handled -> { if (!"true".equals(handled)) finish(); });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PLAYER) return;
        double pos = data == null ? 0 : data.getLongExtra("pos", 0) / 1000.0, dur = data == null ? 0 : data.getLongExtra("dur", 0) / 1000.0;
        String error = data == null ? null : data.getStringExtra("error");
        js("__playerClosed(" + pos + "," + dur + "," + (error == null ? "null" : JSONObject.quote(error)) + ")");
        web.requestFocus();
    }

    private synchronized void closeSetup() { if (setup != null) setup.stop(); setup = null; }

    @Override protected void onDestroy() {
        closeSetup();
        updater.close();
        pool.shutdownNow();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private class Bridge {
        /** Último punto que guardó el reproductor, por si la app se cerró a mitad. */
        @JavascriptInterface public String lastPosition() { return getSharedPreferences("player", MODE_PRIVATE).getString("last", "{}"); }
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
        @JavascriptInterface public void play(String json) {
            runOnUiThread(() -> startActivityForResult(new Intent(MainActivity.this, PlayerActivity.class).putExtra("media", json), PLAYER));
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
            if (method.equals("POST")) {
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
