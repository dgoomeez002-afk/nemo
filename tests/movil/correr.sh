node tests/tele/servidor.mjs v.mkv &
S=$!
adb shell settings put global hide_error_dialogs 1 # los avisos del propio emulador tapan la app
adb shell settings put secure immersive_mode_confirmations confirmed
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
if [ "$1" = nuevo ]; then
  timeout 500 node tests/tele/nuevo.mjs; R=$?; kill $S
  adb logcat -d -b main,system,crash | grep -aE "FATAL|AndroidRuntime|DownloadManager|app.nemo" | tail -30 | cut -c1-220 | sed 's/^/R: /'
  n=0; for f in capturas/[ab]*.png; do ffmpeg -loglevel error -y -i $f -vf "scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2" capturas/z$n.png; n=$((n+1)); done
  ffmpeg -loglevel error -y -i capturas/z%d.png -vf "tile=5x2:padding=6" -frames:v 1 -q:v 5 capturas/lamina.jpg
  echo LAMINA; base64 -w 900 capturas/lamina.jpg | sed 's/^/L:/'; exit $R
fi
timeout 400 node tests/movil/prueba.mjs; R=$?
kill $S
adb logcat -d -b main,system,crash,events | grep -aE "FATAL|AndroidRuntime|am_crash|am_anr" | tail -40 | sed 's/^/R: /'
D=$(ffmpeg -loglevel info -i capturas/3-viendo.png -vf "crop=iw/2:ih/2,signalstats,metadata=print" -f null - 2>&1 | grep -oE "SATAVG=[0-9.]+" | cut -d= -f2)
echo "Color medio del vídeo: $D"
awk "BEGIN{exit !(${D:-0} > 20)}" && echo "BIEN  se ve la imagen" || { echo "MAL   no se ve la imagen"; R=1; }
n=0; for f in capturas/[0-9]-*.png; do ffmpeg -loglevel error -y -i $f -vf "scale=560:560:force_original_aspect_ratio=decrease,pad=560:560:(ow-iw)/2:(oh-ih)/2" capturas/z$n.png; n=$((n+1)); done
ffmpeg -loglevel error -y -i capturas/z%d.png -vf "tile=4x2:padding=6" -frames:v 1 -q:v 5 capturas/lamina.jpg
echo LAMINA; base64 -w 900 capturas/lamina.jpg | sed 's/^/L:/'
exit $R
