package app.nemo.tv;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.ColorInfo;
import androidx.media3.common.Format;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.TrackSelectionDialogBuilder;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** Reproductor nativo: 4K, HDR y audio envolvente según lo que admita el aparato. */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView view;
    private String error, tags = "", episode = "";
    private LinearLayout top;
    private TextView info, clock, ends;
    private Button skip, jump;
    private JSONArray skips = new JSONArray();
    private long skipTo;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() { @Override public void run() { tick(); handler.postDelayed(this, 500); } };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        view = new PlayerView(this);
        view.setKeepScreenOn(true);
        view.setShowSubtitleButton(true);
        view.setShowNextButton(false);
        view.setShowPreviousButton(false);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        view.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        FrameLayout root = new FrameLayout(this);
        root.addView(view);
        buildTop(root);
        setContentView(root);
        try { start(new JSONObject(getIntent().getStringExtra("media"))); }
        catch (Exception e) { error = "los datos del vídeo no son válidos."; finish(); }
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    /** Barra superior con título, calidad real, audio y subtítulos. Aparece y se va con los controles. */
    private void buildTop(FrameLayout root) {
        top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(40), dp(22), dp(40), dp(30));
        top.setBackground(new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xD9000000, 0}));
        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        TextView title = text(20, 0xFFEEF5F0);
        title.setId(android.R.id.title);
        info = text(14, 0xFFEAB558);
        names.addView(title);
        names.addView(info);
        top.addView(names, new LinearLayout.LayoutParams(0, -2, 1));
        jump = new Button(this);
        jump.setText("Avanzar 1:25");
        jump.setAllCaps(false);
        jump.setVisibility(View.GONE);
        jump.setOnClickListener(v -> { if (player != null) player.seekTo(player.getCurrentPosition() + 85000); });
        top.addView(jump);
        top.addView(button("Audio", C.TRACK_TYPE_AUDIO));
        top.addView(button("Subtítulos", C.TRACK_TYPE_TEXT));
        LinearLayout times = new LinearLayout(this);
        times.setOrientation(LinearLayout.VERTICAL);
        times.setGravity(Gravity.END);
        times.setPadding(dp(24), 0, 0, 0);
        times.addView(clock = text(20, 0xFFEEF5F0));
        times.addView(ends = text(14, 0xFFC4D8DA));
        top.addView(times);
        skip = new Button(this);
        skip.setAllCaps(false);
        skip.setVisibility(View.GONE);
        skip.setOnClickListener(v -> doSkip());
        FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.END);
        at.setMargins(0, 0, dp(48), dp(120));
        root.addView(skip, at);
        top.setVisibility(View.GONE);
        root.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) shown -> {
            if (shown != View.VISIBLE && top.hasFocus()) view.requestFocus();
            top.setVisibility(shown);
        });
    }
    private int ticks;
    private String key = "";
    private void keep() {
        if (player == null || player.getDuration() == C.TIME_UNSET || player.getCurrentPosition() < 5000) return;
        try {
            getSharedPreferences("player", MODE_PRIVATE).edit().putString("last", new JSONObject().put("key", key)
                .put("pos", player.getCurrentPosition() / 1000.0).put("dur", player.getDuration() / 1000.0).toString()).apply();
        } catch (org.json.JSONException ignored) { }
    }
    private void doSkip() { if (player != null) player.seekTo(skipTo); skip.setVisibility(View.GONE); view.requestFocus(); }
    /** Hora actual, hora de fin y botón de saltar mientras dura la introducción o el resumen. */
    private void tick() {
        if (player == null) return;
        if (++ticks % 20 == 0) keep();
        java.text.DateFormat hm = android.text.format.DateFormat.getTimeFormat(this);
        long now = System.currentTimeMillis(), pos = player.getCurrentPosition(), dur = player.getDuration();
        clock.setText(hm.format(new Date(now)));
        ends.setText(dur == C.TIME_UNSET ? "" : "Termina a las " + hm.format(new Date(now + (long) ((dur - pos) / player.getPlaybackParameters().speed))));
        JSONObject in = null;
        for (int i = 0; i < skips.length(); i++) {
            JSONObject s = skips.optJSONObject(i);
            if (s != null && pos >= s.optDouble("start") * 1000 && pos < s.optDouble("end") * 1000 - 1000) in = s;
        }
        if (in != null) { skip.setText(in.optString("label")); skipTo = (long) (in.optDouble("end") * 1000); }
        int show = in == null ? View.GONE : View.VISIBLE;
        if (skip.getVisibility() != show) {
            boolean had = skip.hasFocus();
            skip.setVisibility(show);
            if (had) view.requestFocus();
        }
    }
    private TextView text(int size, int color) {
        TextView t = new TextView(this);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        t.setTextColor(color);
        t.setSingleLine(true);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        return t;
    }
    private Button button(String name, int type) {
        Button b = new Button(this);
        b.setText(name);
        b.setAllCaps(false);
        b.setOnClickListener(v -> {
            if (player == null) return;
            boolean any = false;
            for (androidx.media3.common.Tracks.Group g : player.getCurrentTracks().getGroups()) any |= g.getType() == type;
            if (!any) { android.widget.Toast.makeText(this, type == C.TRACK_TYPE_TEXT ? "Este vídeo no trae subtítulos." : "Este vídeo no trae pistas de audio.", android.widget.Toast.LENGTH_SHORT).show(); return; }
            new TrackSelectionDialogBuilder(this, name, player, type).setShowDisableOption(type == C.TRACK_TYPE_TEXT).build().show();
        });
        return b;
    }
    private void showInfo() {
        Format f = player == null ? null : player.getVideoFormat();
        String q = f == null || f.width <= 0 ? "" : f.width >= 3200 ? "4K" : f.width >= 2400 ? "1440p" : f.width >= 1800 ? "1080p" : f.width >= 1200 ? "720p" : "SD";
        if (f != null && MimeTypes.VIDEO_DOLBY_VISION.equals(f.sampleMimeType)) q += " · Dolby Vision";
        else if (f != null && ColorInfo.isTransferHdr(f.colorInfo)) q += " · HDR";
        Format a = player == null ? null : player.getAudioFormat();
        String lang = a == null || a.language == null || a.language.equals("und") ? "" : new Locale(a.language).getDisplayLanguage(new Locale("es"));
        StringBuilder all = new StringBuilder(episode);
        if (q.isEmpty()) q = tags; else if (!lang.isEmpty()) q += " · Audio en " + lang; else if (tags.contains("Castellano")) q += " · Castellano";
        if (all.length() > 0 && !q.isEmpty()) all.append("  ·  ");
        info.setText(all.append(q));
    }

    private void start(JSONObject m) throws Exception {
        ((TextView) findViewById(android.R.id.title)).setText(m.optString("heading", m.getString("title")));
        key = m.optString("key");
        tags = m.optString("quality");
        episode = m.optString("episode");
        if (m.optJSONArray("skips") != null) skips = m.getJSONArray("skips");
        if (m.optBoolean("series") && skips.length() == 0) jump.setVisibility(View.VISIBLE);
        showInfo();
        Map<String, String> headers = new HashMap<>();
        JSONObject h = m.getJSONObject("headers");
        for (Iterator<String> k = h.keys(); k.hasNext(); ) { String n = k.next(); headers.put(n, h.getString(n)); }
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent("Nemo/1.0")
            .setAllowCrossProtocolRedirects(true).setDefaultRequestProperties(headers);

        List<MediaItem.SubtitleConfiguration> subs = new ArrayList<>();
        JSONArray list = m.getJSONArray("subtitles");
        for (int i = 0; i < list.length(); i++) {
            JSONObject s = list.getJSONObject(i);
            Uri u = Uri.parse(s.getString("url"));
            String p = String.valueOf(u.getPath()).toLowerCase(Locale.ROOT);
            subs.add(new MediaItem.SubtitleConfiguration.Builder(u).setLanguage(s.getString("lang"))
                .setMimeType(p.endsWith(".vtt") ? MimeTypes.TEXT_VTT : p.endsWith(".ass") || p.endsWith(".ssa") ? MimeTypes.TEXT_SSA : MimeTypes.APPLICATION_SUBRIP).build());
        }
        MediaItem item = new MediaItem.Builder().setUri(m.getString("url")).setSubtitleConfigurations(subs)
            .setMediaMetadata(new MediaMetadata.Builder().setTitle(m.getString("title")).build()).build();

        player = new ExoPlayer.Builder(this, new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
            .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(this, http)))
            .setSeekBackIncrementMs(10000).setSeekForwardIncrementMs(10000).build();
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
            .setPreferredAudioLanguages("es", "spa").build());
        player.addListener(new Player.Listener() {
            @Override public void onVideoSizeChanged(VideoSize s) { showInfo(); }
            @Override public void onTracksChanged(androidx.media3.common.Tracks t) { handler.postDelayed(PlayerActivity.this::showInfo, 700); }
            @Override public void onPlaybackStateChanged(int s) { if (s == Player.STATE_ENDED) finish(); }
            @Override public void onPlayerError(PlaybackException e) {
                error = e.errorCode >= 2000 && e.errorCode < 3000 ? "el enlace no responde." : "este aparato no admite el formato (" + e.getErrorCodeName() + ").";
                finish();
            }
        });
        view.setPlayer(player);
        player.setMediaItem(item, (long) (m.optDouble("pos", 0) * 1000));
        player.setPlayWhenReady(true);
        player.prepare();
        view.requestFocus();
        handler.post(ticker);
    }

    private boolean skipping;
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        // Con los controles ocultos, OK pulsa directamente el botón de saltar.
        boolean ok = e.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER || e.getKeyCode() == KeyEvent.KEYCODE_ENTER;
        if (ok && e.getAction() == KeyEvent.ACTION_DOWN && skip.getVisibility() == View.VISIBLE && !view.isControllerFullyVisible()) { skipping = true; doSkip(); return true; }
        if (ok && skipping) { if (e.getAction() == KeyEvent.ACTION_UP) skipping = false; return true; }
        return e.getKeyCode() == KeyEvent.KEYCODE_BACK ? super.dispatchKeyEvent(e) : view.dispatchKeyEvent(e) || super.dispatchKeyEvent(e);
    }

    @Override public void onBackPressed() {
        if (error == null && player != null && player.isPlaying() && view.isControllerFullyVisible()) view.hideController(); else finish();
    }

    @Override public void finish() {
        Intent r = new Intent();
        if (player != null) {
            long d = player.getDuration();
            r.putExtra("pos", player.getCurrentPosition()).putExtra("dur", d == C.TIME_UNSET ? 0 : d);
        }
        setResult(RESULT_OK, r.putExtra("error", error));
        super.finish();
    }

    @Override protected void onStop() { super.onStop(); keep(); if (player != null) player.pause(); }
    @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); if (player != null) player.release(); super.onDestroy(); }
}
