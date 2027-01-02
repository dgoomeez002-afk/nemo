node tests/tele/servidor.mjs v.mkv &
S=$!
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
if [ "$1" = nuevo ]; then
  timeout 500 node tests/tele/nuevo.mjs; R=$?; kill $S
  adb logcat -d -b main,system,crash | grep -aE "FATAL|AndroidRuntime|DownloadManager|app.nemo" | tail -30 | cut -c1-220 | sed 's/^/R: /'
  n=0; for f in capturas/[ab]*.png; do ffmpeg -loglevel error -y -i $f -vf "scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2" capturas/z$n.png; n=$((n+1)); done
  ffmpeg -loglevel error -y -i capturas/z%d.png -vf "tile=5x2:padding=6" -frames:v 1 -q:v 5 capturas/lamina.jpg
  echo LAMINA; base64 -w 900 capturas/lamina.jpg | sed 's/^/L:/'; exit $R
fi
timeout 400 node tests/tele/prueba.mjs; R=$?
mkdir -p capturas; adb logcat -d | grep -E "AndroidRuntime|chromium|ExoPlayer|app.nemo" | tail -80 > capturas/registro.txt
kill $S
adb logcat -d -b main,system,crash,events | grep -aE "FATAL|AndroidRuntime|DEBUG   :|libc    : Fatal|am_kill|am_crash|am_anr|am_proc_died|lowmemorykiller|app.nemo.tv.*(died|Killing|ANR)|Killing.*(nemo|webview)" | tail -60 | sed 's/^/R: /'
# ¿Se ve el vídeo? Mide cuánto cambia el color en la parte de arriba de la captura (en negro sería 0).
D=$(ffmpeg -loglevel info -i capturas/1-viendo.png -vf "crop=iw:ih/2:0:ih/5,signalstats,metadata=print" -f null - 2>&1 | grep -oE "SATAVG=[0-9.]+" | cut -d= -f2)
echo "Color medio del vídeo: $D"
awk "BEGIN{exit !(${D:-0} > 20)}" && echo "BIEN  se ve la imagen" || { echo "MAL   no se ve la imagen"; R=1; }
ffmpeg -loglevel error -y -pattern_type glob -i 'capturas/[1-9]-*.png' -vf "scale=640:-1,tile=2x4:padding=6" -frames:v 1 -q:v 6 capturas/lamina.jpg
echo LAMINA; base64 -w 900 capturas/lamina.jpg | sed 's/^/L:/'
exit $R
