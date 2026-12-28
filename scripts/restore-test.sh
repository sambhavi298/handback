#!/usr/bin/env bash
# Restores a backup into an EMPTY database and checks that it is complete.
# Needs: RESTORE_URL, BACKUP_PASSPHRASE. Usage: restore-test.sh file
set -euo pipefail
export BACKUP_PASSPHRASE
ask() { psql "$RESTORE_URL" --no-align --tuples-only --command "$1"; }

tables=$(ask "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
[ "$tables" = 0 ] || { echo "Refusing: the target database is not empty"; exit 1; }

start=$SECONDS
dump=$(mktemp)
trap 'rm -f "$dump"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$1" -out "$dump"
pg_restore --exit-on-error --no-owner --no-privileges --dbname "$RESTORE_URL" "$dump"

# Every table must hold exactly the rows that are in the backup file.
for table in users sessions categories places items item_photos claims saves audit_log; do
  expected=$(pg_restore --data-only --table "$table" --file - "$dump" | awk '/^COPY /{on=1; next} /^\\\.$/{on=0} on{n++} END{print n+0}')
  actual=$(ask "SELECT count(*) FROM $table")
  echo "$table: $actual rows"
  [ "$actual" = "$expected" ] || { echo "Expected $expected rows in $table"; exit 1; }
done
[ "$(ask "SELECT count(*) FROM categories")" -gt 0 ] || { echo "There are no categories, so this backup is not usable"; exit 1; }
# The rules must come back too, not only the rows.
rules=$(ask "SELECT count(*) FROM pg_indexes WHERE indexname = 'claims_one_approved_per_item'")
[ "$rules" = 1 ] || { echo "The one-approved-claim rule is missing"; exit 1; }
echo "Newest item: $(ask "SELECT coalesce(max(created_at)::text, 'none') FROM items")"
echo "Restore worked. It took $((SECONDS - start)) seconds."
