#!/bin/sh
# Run this on your Mac, not on the server:   sh deploy/fetch-backups.sh
# Copies the server's newest backups into ~/YerUpBackups, so a copy exists somewhere other than the server.
# Nothing is deleted on the Mac. The files hold your customers' email addresses: keep the folder private.
set -e
mkdir -p "$HOME/YerUpBackups"
rsync -av probari:yerup-backups/ "$HOME/YerUpBackups/"
echo "Backups are in $HOME/YerUpBackups"
ls -lh "$HOME/YerUpBackups" | tail -5
