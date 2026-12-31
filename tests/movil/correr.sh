node tests/tele/servidor.mjs v.mkv &
S=$!
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
timeout 400 node tests/movil/prueba.mjs; R=$?
kill $S
adb logcat -d -b main,system,crash,events | grep -aE "FATAL|AndroidRuntime|am_crash|am_anr" | tail -40 | sed 's/^/R: /'
D=$(ffmpeg -loglevel info -i capturas/3-viendo.png -vf "crop=iw/2:ih/2,signalstats,metadata=print" -f null - 2>&1 | grep -oE "SATAVG=[0-9.]+" | cut -d= -f2)
echo "Color medio del vídeo: $D"
awk "BEGIN{exit !(${D:-0} > 20)}" && echo "BIEN  se ve la imagen" || { echo "MAL   no se ve la imagen"; R=1; }
exit $R
