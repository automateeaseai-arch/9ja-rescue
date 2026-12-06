#!/bin/bash
# Builds the GameDistribution version (owner, 18 Oct): guest play only, their
# ad service, no links out, no install or offline copy. Our own site is not
# affected (it is built by deploy-pages.sh as before).
# usage: tools/build-gd.sh <outdir> [game-id]
#   -> <outdir>/ (index.html at the top) and <outdir>.zip to upload
set -e
OUT="$(realpath -m "$1")"
ID="${2:-65cf794c7c7c4760b7fab2d051e9bc21}"   # 9ja Rescue on GameDistribution (owner, 18 Oct)
rm -rf "$OUT" "$OUT.zip"
VITE_AUTH=device VITE_PORTAL=gd VITE_GD_GAME_ID="$ID" npx vite build --outDir "$OUT" --emptyOutDir
cd "$OUT"
# Our website's own pages and the offline copy don't belong in the upload.
rm -f sw.js about.html privacy.html manifest.webmanifest CNAME admin.html
rm -rf portfolio   # the 3D portfolio is on our own site only
python3 -I - <<'EOF'
import re
h = open('index.html').read()
# No install manifest, and no link-preview tags pointing at our website.
h = re.sub(r'\s*<link rel="manifest"[^>]*>', '', h)
h = re.sub(r'\s*<meta (property|name)="(og|twitter):[^"]*"[^>]*>', '', h)
open('index.html', 'w').write(h)
EOF
zip -qr "$OUT.zip" .
echo "Built $OUT.zip ($(du -h "$OUT.zip" | cut -f1)), game id: $ID"
