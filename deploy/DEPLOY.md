# Putting Yer Up on the Hetzner server (probari-app-01)

Written for the server as it was checked on 22 December 2026: Ubuntu 24.04, Node 20, Nginx and certbot installed,
apps run as system services by the user `ian`, a firewall that only lets SSH in from one home address, and no
database server yet. The step-by-step guide with explanations is the Claude Doc "Yer Up: deploying to the Hetzner
server and retiring Probari". This file is the short version.

Prompts: `Mac$` is Terminal on your Mac, `root#` is the server after `ssh probari` then `sudo -i`.

## Once

    root#  apt update && apt install -y postgresql        # answer No if asked to upgrade the old 16 database
    root#  echo manual > /etc/postgresql/16/main/start.conf   # the old database stays switched off
    root#  pg_createcluster 19 main --start && systemctl enable postgresql
    root#  pg_lsclusters                                  # 19 main, port 5433, online
    root#  sudo -u postgres psql --cluster 19/main
             CREATE USER yerup WITH PASSWORD 'LETTERS_AND_NUMBERS_ONLY';
             CREATE DATABASE yerup OWNER yerup;
             \c yerup
             CREATE EXTENSION IF NOT EXISTS pg_trgm;
             \q
    root#  mkdir -p /opt/yerup /var/lib/yerup/uploads && chown ian:ian /opt/yerup /var/lib/yerup/uploads
    Mac$   sh deploy/push.sh
    root#  cp /opt/yerup/.env.example /opt/yerup/.env && chown ian:ian /opt/yerup/.env && chmod 600 /opt/yerup/.env
    root#  nano /opt/yerup/.env            # DATABASE_URL password, ADMIN_EMAILS; SMTP and Stripe later
    root#  sh /opt/yerup/deploy/build.sh
    root#  cp /opt/yerup/deploy/yerup.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now yerup
    root#  curl -s localhost:3070/api/health        # {"ok":true}
    root#  cp /opt/yerup/deploy/nginx-yerup.conf /etc/nginx/sites-available/yerup
    root#  ln -s /etc/nginx/sites-available/yerup /etc/nginx/sites-enabled/yerup
    root#  nginx -t && systemctl reload nginx
    root#  certbot --nginx -d yerup.co.uk -d www.yerup.co.uk      # after DNS points here

## Each release

    Mac$   sh deploy/push.sh
    root#  sh /opt/yerup/deploy/build.sh

## Day to day

    root#  systemctl status yerup --no-pager       # is it running
    root#  journalctl -u yerup -n 50 --no-pager    # the log (sign-in links appear here until SMTP is set)
    root#  systemctl restart yerup                 # after any change to /opt/yerup/.env

## Settings in /opt/yerup/.env

- `DATABASE_URL`, `ADMIN_EMAILS`: needed from the start.
- `SMTP_*`, `MAIL_FROM`: sign-in links are emailed once these are set.
- `STRIPE_*`: billing. Left empty, new accounts get a free month with no card and nothing is charged.
  `STRIPE_PRICE_BEERMATS`, `BEERMATS_PRICE`, `BEERMATS_QTY`: the printed beer mat offer. Hidden while the first is empty.
  `STRIPE_PRICE_PRO`: Pro, a monthly recurring price of £14.99. Set it before releasing the version that sells Pro.
  `STRIPE_PRICE_VENUES`: Venues Pro, a monthly recurring price of £24.99. Optional.
  Webhook address: `https://yerup.co.uk/api/stripe/webhook`. Events: `checkout.session.completed`,
  `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.

## Backups

    root#  crontab -e        # add:  15 4 * * * /opt/yerup/deploy/backup.sh

Saves the database and pub logos to `/var/backups/yerup` each night and keeps 14 days.

A backup on the same machine does not survive losing the machine. The script also leaves the last three nights in
`/home/ian/yerup-backups`. Once a week, on your Mac:

    mac$  cd ~/Downloads/yerup && sh deploy/fetch-backups.sh

That copies them into `~/YerUpBackups`. Check the first run prints file names with today's or yesterday's date.

## Know when it is down

Nothing on the server tells you if Yer Up stops. Use a free uptime checker (UptimeRobot and Better Stack both have a
free plan) and give it this address to check every five minutes, with alerts to your phone:

    https://yerup.co.uk/api/health

It answers `{"ok":true}` when the site and its database are both working.

## When a host cannot get in

Sign-ins now last 60 days from the last use, so a host who is on every week is never signed out. If someone's
sign-in email has not arrived and their night is about to start: /admin, Accounts, "Sign-in link" on their row.
It makes a link that works once and lasts 20 minutes. Send it to them by text or WhatsApp.

## Things to know

- Run one copy only. Live updates are held in memory.
- Pub logos are files in `/var/lib/yerup/uploads`, outside the code folder, so a release never removes them.
- If SSH stops answering, your home address has changed. Log in through the Hetzner web console and run
  `ufw allow from YOUR_NEW_ADDRESS to any port 22 proto tcp`.
- To take Yer Up offline: `systemctl disable --now yerup`, remove `/etc/nginx/sites-enabled/yerup`, `nginx -t`, reload Nginx.
