#!/bin/sh
# Nightly backup of the Yer Up database and pub logos. Keeps 14 days.
# Add to root's crontab on the server (crontab -e):   15 4 * * * /opt/yerup/deploy/backup.sh
set -e
DIR=/var/backups/yerup
mkdir -p "$DIR"
STAMP=$(date +%F)
ENV=/opt/yerup/.env
DATABASE_URL=$(grep -E "^DATABASE_URL=" "$ENV" | cut -d= -f2-)
UPLOAD_DIR=$(grep -E "^UPLOAD_DIR=" "$ENV" | cut -d= -f2-)
# Use the newest pg_dump on the server, so it is never older than the database it copies.
PGDUMP=$(ls /usr/lib/postgresql/*/bin/pg_dump 2>/dev/null | sort -V | tail -1)
"${PGDUMP:-pg_dump}" "$DATABASE_URL" | gzip > "$DIR/yerup-$STAMP.sql.gz"
tar -czf "$DIR/uploads-$STAMP.tar.gz" -C "${UPLOAD_DIR:-/var/lib/yerup/uploads}" . 2>/dev/null || true
find "$DIR" -type f -mtime +14 -delete
# A copy for taking off the server. If the login "ian" exists, the last three nights are also kept in his home
# folder, readable by him alone, so deploy/fetch-backups.sh on the Mac can copy them down without sudo.
if id ian >/dev/null 2>&1; then
  OUT=/home/ian/yerup-backups
  mkdir -p "$OUT"
  cp -p "$DIR/yerup-$STAMP.sql.gz" "$OUT/" && { [ -f "$DIR/uploads-$STAMP.tar.gz" ] && cp -p "$DIR/uploads-$STAMP.tar.gz" "$OUT/" || true; }
  find "$OUT" -type f -mtime +3 -delete
  chown -R ian: "$OUT" && chmod 700 "$OUT" && chmod 600 "$OUT"/* 2>/dev/null || true
fi
