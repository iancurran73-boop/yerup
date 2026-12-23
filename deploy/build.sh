#!/bin/sh
# Run on the server as root, after deploy/push.sh has copied the code:   sh /opt/yerup/deploy/build.sh
# Installs packages and builds the site as the user "ian", then restarts Yer Up if it is installed as a service.
set -e
APP=/opt/yerup
RUNAS=ian
cd "$APP"
chown -R "$RUNAS":"$RUNAS" "$APP"
sudo -u "$RUNAS" -H npm ci
if [ ! -f client/public/rota/glow.webp ]; then
  sudo -u "$RUNAS" -H sh scripts/get-pictures.sh || echo "Pictures not copied. The site still works and loads them from the design library."
fi
sudo -u "$RUNAS" -H npm run build
if [ -f /etc/systemd/system/yerup.service ]; then
  systemctl restart yerup
  sleep 3
  echo "Health check:"
  curl -s localhost:3070/api/health || echo "No answer. Look at: journalctl -u yerup -n 50 --no-pager"
  echo
else
  echo "Built. The service is not installed yet: follow the next step in the guide."
fi
