#!/bin/bash
# Compila FFmpeg (LGPL, sin partes GPL) para Mac. Uso: motor-mac.sh arm64|x86_64 -> desktop/ffmpeg
set -euo pipefail
ARCH=$1; V=n8.1.3; OUT="$(cd "$(dirname "$0")" && pwd)/ffmpeg"; W=$(mktemp -d)
curl -sSL "https://github.com/FFmpeg/FFmpeg/archive/refs/tags/$V.tar.gz" | tar xz -C "$W"; cd "$W"/FFmpeg-*
export MACOSX_DEPLOYMENT_TARGET=12.0
EXTRA=""; [ "$ARCH" = "$(uname -m)" ] || EXTRA="--enable-cross-compile --target-os=darwin"
if [ "$ARCH" = x86_64 ]; then command -v nasm >/dev/null || brew install -q nasm; fi
./configure --arch="$ARCH" --cc="clang -arch $ARCH" --disable-autodetect --disable-doc --disable-debug --disable-ffplay --enable-securetransport --enable-videotoolbox --enable-zlib $EXTRA > conf.txt || { tail -20 ffbuild/config.log; exit 1; }
make -j"$(sysctl -n hw.ncpu)" ffmpeg ffprobe > make.txt 2>&1 || { tail -30 make.txt; exit 1; }
rm -rf "$OUT"; mkdir -p "$OUT"; cp ffmpeg ffprobe COPYING.LGPLv2.1 "$OUT"; strip "$OUT/ffmpeg" "$OUT/ffprobe"
echo "FFmpeg $V (https://ffmpeg.org), licencia LGPL 2.1 o posterior. Compilado con desktop/motor-mac.sh." > "$OUT/ORIGEN.txt"; ls -la "$OUT"
