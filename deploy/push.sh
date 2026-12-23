#!/bin/sh
# Run on your Mac, from inside the yerup folder:   sh deploy/push.sh
# Copies the code to the server. It never touches the server's settings file, its built site,
# its installed packages or the pictures already copied there.
# "probari" is the server's shortcut name in ~/.ssh/config on your Mac.
set -e
SERVER="${1:-probari}"
cd "$(dirname "$0")/.."
rsync -az --delete \
  --exclude node_modules --exclude dist --exclude data --exclude uploads \
  --exclude .env --exclude .git --exclude client/public/rota --exclude '*.log' \
  ./ "$SERVER":/opt/yerup/
echo "Copied to $SERVER:/opt/yerup. Now, on the server as root, run:  sh /opt/yerup/deploy/build.sh"
