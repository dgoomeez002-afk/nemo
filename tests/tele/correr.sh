node tests/tele/servidor.mjs v.mkv &
S=$!
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
timeout 400 node tests/tele/prueba.mjs; R=$?
mkdir -p capturas; adb logcat -d | grep -E "AndroidRuntime|chromium|ExoPlayer|app.nemo" | tail -80 > capturas/registro.txt
kill $S
exit $R
