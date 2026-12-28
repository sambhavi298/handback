#!/bin/sh
# Brings the database up to date, then starts the server.
# "exec" makes the server receive the host's stop signal, so it can finish open requests.
set -e
npx prisma migrate deploy
exec node --max-old-space-size=256 --import ./src/tracing.ts src/index.ts
