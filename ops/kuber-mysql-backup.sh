#!/usr/bin/env bash
set -euo pipefail
umask 077

container=${KUBER_MYSQL_CONTAINER:?Set KUBER_MYSQL_CONTAINER to the Kuber database container}
backup_dir=${KUBER_SQL_BACKUP_DIR:-/var/backups/kuber/mysql}
install -d -m 0700 -- "$backup_dir"
exec 9>"$backup_dir/.backup.lock"
flock -n 9

stamp=$(date -u +%Y%m%dT%H%M%SZ)
destination="$backup_dir/kuber-$stamp.sql.gz"
staged=$(mktemp -- "$backup_dir/.kuber-$stamp.XXXXXX")
trap 'rm -f -- "$staged"' EXIT

docker exec "$container" sh -eu -c '
  : "${MYSQL_DATABASE:?Missing MySQL database name}"
  MYSQL_PWD=${MYSQL_ROOT_PASSWORD:-}
  if [ -z "$MYSQL_PWD" ] && [ -n "${MYSQL_ROOT_PASSWORD_FILE:-}" ]; then
    MYSQL_PWD=$(cat "$MYSQL_ROOT_PASSWORD_FILE")
  fi
  : "${MYSQL_PWD:?Missing MySQL backup credentials}"
  export MYSQL_PWD
  exec mysqldump --user=root --single-transaction --quick --skip-lock-tables \
    --no-tablespaces --set-gtid-purged=OFF "$MYSQL_DATABASE"
' | gzip -c > "$staged"

gzip -t -- "$staged"
gzip -dc -- "$staged" | awk '
  /^CREATE TABLE .*register` / {register = 1}
  /^INSERT INTO .*register` / {populated = 1}
  /^CREATE TABLE .*accounts` / {accounts = 1}
  /^-- Dump completed on / {complete = 1}
  END {exit !(register && populated && accounts && complete)}
'
mv -T -- "$staged" "$destination"
sha256sum -- "$destination"

# A failed run preserves all existing backups. Prune only this job’s files.
find "$backup_dir" -maxdepth 1 -type f -name 'kuber-????????T??????Z.sql.gz' -mtime +13 -delete
