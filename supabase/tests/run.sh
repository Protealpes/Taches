#!/usr/bin/env bash
# Teste les règles de notification sur un PostgreSQL local jetable.
set -euo pipefail
cd "$(dirname "$0")"
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d); mkdir "$DIR/sql"
cp base.sql notifications.sql voice.sql "$DIR/sql/"
# pg_net et pg_cron n'existent pas en local : remplacés par des imitations dans base.sql
cat ../migrations/*email_notifications*.sql ../migrations/*email_question*.sql ../migrations/*email_content*.sql ../migrations/*email_waiting_company*.sql ../migrations/*email_urgent_backup*.sql ../migrations/*notify_my_tasks_off*.sql ../migrations/*notify_my_tasks_done*.sql ../migrations/*notify_change_off*.sql ../migrations/*voice_keys*.sql | grep -v '^create extension' > "$DIR/sql/migration.sql"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown -R postgres "$DIR"
trap 'run "$BIN/pg_ctl -D $DIR/db -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
run "$BIN/initdb -D $DIR/db -A trust --locale=C.UTF-8 -E UTF8 >/dev/null && $BIN/pg_ctl -D $DIR/db -o '-k $DIR -h \"\"' -l $DIR/log -w start >/dev/null"
for f in base migration notifications voice; do
  run "$BIN/psql -h $DIR -U \$(whoami) -d postgres -v ON_ERROR_STOP=1 -q -o /dev/null -f $DIR/sql/$f.sql" 2>&1 | sed 's/^psql:[^ ]* //'
done
