package app.nemo.tv;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.ColorInfo;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.SeekParameters;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** El vídeo en la tele. No tiene botones: los dibuja la interfaz web encima y le manda órdenes. Todo en el hilo principal, salvo frame(). */
@OptIn(markerClass = UnstableApi.class)
final class NativePlayer {
    interface Listener { void state(String json); }

    private final Activity activity;
    private final PlayerView view;
    private final Listener listener;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() { @Override public void run() { send(null, false); handler.postDelayed(this, 500); } };
    private ExoPlayer player;
    private int number;
    private boolean rate;

    NativePlayer(Activity activity, PlayerView view, Listener listener) {
        this.activity = activity;
        this.view = view;
        this.listener = listener;
        view.setUseController(false);
        view.setVisibility(View.GONE);
    }

    boolean active() { return player != null; }

    void load(String json) {
        try {
            JSONObject m = new JSONObject(json);
            Map<String, String> headers = headers(m.optJSONObject("headers"));
            release();
            number = m.optInt("n");
            rate = m.optBoolean("rate");
            DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent("Nemo/1.0")
                .setAllowCrossProtocolRedirects(true).setDefaultRequestProperties(headers);
            // El búfer se ajusta a la memoria del aparato: en teles modestas, el de serie puede agotarla con vídeos 4K.
            int mb = ((ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE)).getLargeMemoryClass(), room = Math.max(24, Math.min(120, mb / 3));
            DefaultLoadControl load = new DefaultLoadControl.Builder().setBufferDurationsMs(20000, 60000, 1500, 3000).setTargetBufferBytes(room << 20).setPrioritizeTimeOverSizeThresholds(false).build();
            player = new ExoPlayer.Builder(activity, new DefaultRenderersFactory(activity).setEnableDecoderFallback(true)).setLoadControl(load)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(activity, http))).build();
            player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setPreferredAudioLanguages("es", "spa").build());
            player.addListener(new Player.Listener() {
                @Override public void onEvents(Player p, Player.Events e) { if (player != null) send(null, player.getPlaybackState() == Player.STATE_ENDED); }
                @Override public void onPlayerError(PlaybackException e) {
                    send(e.errorCode >= 2000 && e.errorCode < 3000 ? "el enlace no responde." : "este aparato no admite el formato (" + e.getErrorCodeName() + ").", false);
                }
            });
            view.setPlayer(player);
            view.setVisibility(View.VISIBLE);
            view.setKeepScreenOn(true);
            player.setMediaItem(MediaItem.fromUri(m.getString("url")), (long) (m.optDouble("pos", 0) * 1000));
            player.setPlayWhenReady(true);
            player.prepare();
            handler.post(ticker);
        } catch (JSONException e) { listener.state("{\"error\":\"los datos del vídeo no son válidos.\"}"); }
    }

    void command(String name, double a, double b) {
        if (player == null) return;
        switch (name) {
            case "play": player.play(); break;
            case "pause": player.pause(); break;
            case "seek": player.setSeekParameters(SeekParameters.EXACT); player.seekTo((long) (a * 1000)); break;
            // Vista previa al buscar: en pausa y con 3 segundos de margen, para enseñar antes una imagen completa.
            case "peek": player.setPlayWhenReady(false); player.setSeekParameters(new SeekParameters(3000000, 3000000)); player.seekTo((long) (a * 1000)); break;
            case "speed": player.setPlaybackSpeed((float) a); break;
            case "volume": player.setVolume((float) Math.max(0, Math.min(1, a))); break;
            case "fit": view.setResizeMode(a == 1 ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM : a == 2 ? AspectRatioFrameLayout.RESIZE_MODE_FILL : AspectRatioFrameLayout.RESIZE_MODE_FIT); break;
            case "audio": select(C.TRACK_TYPE_AUDIO, (int) a, (int) b); break;
            case "text": select(C.TRACK_TYPE_TEXT, (int) a, (int) b); break;
            case "sub": subtitles((float) a, b > 0); break;
            case "stop": release(); break;
            default: break;
        }
        if (player != null) send(null, false);
    }

    private void subtitles(float size, boolean box) {
        SubtitleView v = view.getSubtitleView();
        if (v == null) return;
        v.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * Math.max(.5f, Math.min(2f, size)));
        v.setStyle(new CaptionStyleCompat(Color.WHITE, box ? 0xB3000000 : Color.TRANSPARENT, Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, null));
    }

    /** Pone la pantalla a la frecuencia del vídeo, o a un múltiplo, sin cambiar la resolución. */
    private void matchRate(float fps) {
        if (Build.VERSION.SDK_INT < 23 || !(fps > 10)) return;
        Display d = activity.getWindowManager().getDefaultDisplay();
        Display.Mode now = d.getMode(), best = null;
        double off = .02;
        for (Display.Mode m : d.getSupportedModes()) {
            if (m.getPhysicalWidth() != now.getPhysicalWidth() || m.getPhysicalHeight() != now.getPhysicalHeight()) continue;
            double times = m.getRefreshRate() / fps, x = Math.round(times) < 1 ? 1 : Math.abs(times - Math.round(times)) / times;
            if (x < off - .0005 || (best != null && x < off + .0005 && m.getRefreshRate() > best.getRefreshRate())) { off = Math.min(off, x); best = m; }
        }
        if (best != null) mode(best.getModeId());
    }

    private void mode(int id) {
        WindowManager.LayoutParams p = activity.getWindow().getAttributes();
        if (Build.VERSION.SDK_INT < 23 || p.preferredDisplayModeId == id) return;
        p.preferredDisplayModeId = id;
        activity.getWindow().setAttributes(p);
    }

    private void select(int type, int group, int track) {
        List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
        androidx.media3.common.TrackSelectionParameters.Builder p = player.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type).setTrackTypeDisabled(type, group < 0);
        if (group >= 0 && group < groups.size() && groups.get(group).getType() == type && track < groups.get(group).length)
            p.setOverrideForType(new TrackSelectionOverride(groups.get(group).getMediaTrackGroup(), track));
        player.setTrackSelectionParameters(p.build());
    }

    private void send(String error, boolean ended) {
        if (player == null) return;
        try {
            Format v = player.getVideoFormat();
            if (rate && v != null && v.frameRate > 0) { rate = false; matchRate(v.frameRate); }
            JSONArray audio = new JSONArray(), text = new JSONArray();
            List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
            for (int g = 0; g < groups.size(); g++) {
                Tracks.Group group = groups.get(g);
                if (group.getType() != C.TRACK_TYPE_AUDIO && group.getType() != C.TRACK_TYPE_TEXT) continue;
                for (int t = 0; t < group.length; t++) {
                    if (!group.isTrackSupported(t)) continue;
                    Format f = group.getTrackFormat(t);
                    (group.getType() == C.TRACK_TYPE_AUDIO ? audio : text).put(new JSONObject().put("g", g).put("t", t).put("lang", f.language == null ? "" : f.language)
                        .put("label", f.label == null ? "" : f.label).put("mime", f.codecs != null && MimeTypes.APPLICATION_MEDIA3_CUES.equals(f.sampleMimeType) ? f.codecs : f.sampleMimeType)
                        .put("ch", f.channelCount).put("forced", (f.selectionFlags & C.SELECTION_FLAG_FORCED) != 0).put("on", group.isTrackSelected(t)));
                }
            }
            boolean dv = v != null && MimeTypes.VIDEO_DOLBY_VISION.equals(v.sampleMimeType);
            long d = player.getDuration();
            JSONObject o = new JSONObject().put("n", number).put("pos", player.getCurrentPosition() / 1000.0).put("dur", d == C.TIME_UNSET ? 0 : d / 1000.0).put("playing", player.isPlaying())
                .put("buffering", player.getPlaybackState() == Player.STATE_BUFFERING).put("ended", ended).put("w", v == null ? 0 : Math.max(0, v.width)).put("h", v == null ? 0 : Math.max(0, v.height))
                .put("mime", v == null || dv ? "" : v.sampleMimeType).put("hdr", dv ? "Dolby Vision" : v != null && ColorInfo.isTransferHdr(v.colorInfo) ? "HDR" : "").put("audio", audio).put("text", text);
            if (error != null) o.put("error", error);
            listener.state(o.toString());
        } catch (JSONException ignored) { }
    }

    void pause() { if (player != null) player.pause(); }

    void release() {
        handler.removeCallbacks(ticker);
        view.setPlayer(null);
        view.setVisibility(View.GONE);
        view.setKeepScreenOn(false);
        view.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        if (player != null) player.release();
        player = null;
        rate = false;
        mode(0);
        synchronized (eyeLock) { stale = true; }
    }

    static Map<String, String> headers(JSONObject h) throws JSONException {
        Map<String, String> out = new HashMap<>();
        if (h != null) for (Iterator<String> k = h.keys(); k.hasNext(); ) { String n = k.next(); out.put(n, h.getString(n)); }
        return out;
    }

    // ---------- miniaturas: siempre desde el mismo hilo ----------
    private final Object eyeLock = new Object();
    private MediaMetadataRetriever eye;
    private String eyeUrl = "";
    private boolean stale;

    String frame(String url, double second, String headers) throws Exception {
        synchronized (eyeLock) { if (stale) { closeEye(); stale = false; } }
        if (eye == null || !eyeUrl.equals(url)) {
            closeEye();
            eye = new MediaMetadataRetriever();
            eyeUrl = url;
            if (url.startsWith("file:")) eye.setDataSource(android.net.Uri.parse(url).getPath()); else eye.setDataSource(url, headers(new JSONObject(headers)));
        }
        long us = (long) (second * 1e6);
        Bitmap b = Build.VERSION.SDK_INT >= 27 ? eye.getScaledFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 384, 216) : eye.getFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
        if (b == null) throw new java.io.IOException("Sin imagen");
        if (b.getWidth() > 384) b = Bitmap.createScaledBitmap(b, 384, Math.max(1, 384 * b.getHeight() / b.getWidth()), true);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 72, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void closeEye() {
        if (eye != null) try { eye.release(); } catch (Exception ignored) { }
        eye = null;
        eyeUrl = "";
    }
}
