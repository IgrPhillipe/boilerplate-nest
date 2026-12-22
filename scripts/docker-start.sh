#!/bin/sh
# Container entrypoint: apply pending migrations, then start the API.
#
# MIGRATE_ON_START=false skips the migrations, for a deployment that runs
# `prisma migrate deploy` as a step of its own.
set -e

# The shell is PID 1 while it migrates, and a trapped signal waits for the
# running command: a stop lets the migration finish and then doesn't start the
# app. Without the trap the signal is ignored, and the app would start anyway.
stopped=
trap 'stopped=1' TERM INT

case "${MIGRATE_ON_START:-true}" in
  true) ./node_modules/.bin/prisma migrate deploy ;;
  false) ;;
  *)
    echo "Unknown MIGRATE_ON_START value: '${MIGRATE_ON_START}' (expected 'true' or 'false')" >&2
    exit 1
    ;;
esac

[ -z "$stopped" ] || exit 0

# `exec` makes the app PID 1, so it gets the signals of `docker stop`.
exec node dist/main.js
