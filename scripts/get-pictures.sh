#!/bin/sh
# Copies the marketing page's three pictures onto your own server, so the page does not
# depend on the design library's website staying up. Run once, then build again.
set -e
cd "$(dirname "$0")/.."
mkdir -p client/public/rota
for f in glow.webp face-1.webp face-2.webp; do
  curl -fsSL "https://www.tobiadonadon.com/design/websites/rota/$f" -o "client/public/rota/$f"
  echo "saved client/public/rota/$f"
done
echo "Pictures copied."
