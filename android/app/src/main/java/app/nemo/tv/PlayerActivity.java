package app.nemo.tv;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import java.util.ArrayList;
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
    private String error;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        view = new PlayerView(this);
        view.setKeepScreenOn(true);
        view.setShowSubtitleButton(true);
        view.setShowNextButton(false);
        view.setShowPreviousButton(false);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        view.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        setContentView(view);
        try { start(new JSONObject(getIntent().getStringExtra("media"))); }
        catch (Exception e) { error = "los datos del vídeo no son válidos."; finish(); }
    }

    private void start(JSONObject m) throws Exception {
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
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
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

    @Override protected void onStop() { super.onStop(); if (player != null) player.pause(); }
    @Override protected void onDestroy() { if (player != null) player.release(); super.onDestroy(); }
}
