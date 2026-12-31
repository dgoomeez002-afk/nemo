package app.nemo.tv;

import org.json.JSONObject;

/** Un aparato de la red que puede reproducir un vídeo. Todo se llama desde el hilo de Casting. */
interface Link {
    /** m: { url, title, pos, mime, image } y, para otra tele con Nemo, todo lo que necesita su reproductor. */
    void play(JSONObject m) throws Exception;
    void command(String name, double a, double b) throws Exception;
    /** { pos, dur, playing, buffering, ended, error } */
    JSONObject state() throws Exception;
    void close();
}
