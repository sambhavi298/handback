#!/usr/bin/env bash
# Copies the whole database into one encrypted file.
# Needs: DATABASE_URL (the direct address, not the pooled one), BACKUP_PASSPHRASE. Usage: backup.sh file
set -euo pipefail
out="$1"
export BACKUP_PASSPHRASE
# pipefail makes the script fail if pg_dump fails, instead of saving half a backup.
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" |
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$out"
size=$(wc -c < "$out")
[ "$size" -gt 1000 ] || { echo "The backup is too small ($size bytes)"; exit 1; }
echo "Backup written: $size bytes"
