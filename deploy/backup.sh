#!/usr/bin/env bash
# Database and photo backups on the server (docs/deploy-ovh.md §7, decision D58).
#
#   deploy/backup.sh                 nightly (cron): dump + photos, kept here, encrypted copy sent
#                                    off the server, heartbeat to the monitor
#   deploy/backup.sh pre-migration   dump only, kept here, before `dc run --rm tools` (§8)
#
# Settings: /srv/locali/.env.ops (deploy/env.ops.example). Every copy leaves the server encrypted
# with the age PUBLIC key(s) of BACKUP_AGE_RECIPIENTS: the private key is never on the server, so
# a stolen server (or bucket key) does not open the copies. Local copies stay in clear: they sit
# next to the live database, which a thief would read anyway, and allow a quick roll-back.
#
# Off-site layout in the bucket: daily/<file>.age every night, monthly/<file>.age the 1st of each
# month. Retention (30 days / 12 months) by lifecycle rules of the bucket, or by this script when
# BACKUP_REMOTE_PRUNE=true (the key must then be allowed to delete).
set -Eeuo pipefail
# The dumps hold every customer's data: readable by this user only.
umask 077
cd "$(dirname "$0")/.."
root=$PWD
mode=${1:-nightly}

if [ -f "$root/.env.ops" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$root/.env.ops"
  set +a
fi

dir=${BACKUP_DIR:-/srv/locali-backups}
outbox=$dir/outbox
mkdir -p "$dir" "$outbox"
stamp=$(date -u +%Y%m%dT%H%MZ)

dc() { docker compose -f "$root/docker-compose.prod.yml" --env-file "$root/.env.production" "$@"; }
log() { echo "$(date -u +%FT%TZ) $*"; }

# Custom-format dump, checked by reading its table of contents back.
dump_database() {
  local file=$1
  dc exec -T db pg_dump -U locali -d locali --format=custom >"$file.part"
  dc exec -T db pg_restore --list <"$file.part" >/dev/null
  mv "$file.part" "$file"
  log "dump $(basename "$file") $(du -h "$file" | cut -f1)"
}

if [ "$mode" = "pre-migration" ]; then
  dump_database "$dir/locali-pre-migration-$stamp.dump"
  find "$dir" -maxdepth 1 -name 'locali-pre-migration-*.dump' -mtime +14 -delete
  exit 0
elif [ "$mode" != "nightly" ]; then
  echo "usage: $0 [nightly|pre-migration]" >&2
  exit 2
fi

# Healthchecks format: <url> = success, <url>/fail = failure. A monitor that is down never makes
# the backup fail.
ping_monitor() {
  [ -n "${BACKUP_PING_URL:-}" ] || return 0
  local url=${BACKUP_PING_URL%/}
  [ "$1" = ok ] || url="$url/fail"
  curl -fsS -m 10 --retry 3 -o /dev/null "$url" || log "warning: monitor ping failed"
}
# Lock held by another run: that run pings; this one says nothing (no false alert).
lock_busy=0
on_exit() {
  local status=$?
  # Never touch the files of the run that holds the lock.
  [ "$lock_busy" -eq 0 ] || return 0
  # A run that failed half-way leaves its .part files: incomplete, unencrypted, never purged.
  # Only this run's (a pre-migration dump may be writing its own); the outbox is this lock's.
  [ -z "${db_file:-}" ] || rm -f "$db_file.part"
  [ -z "${photos_file:-}" ] || rm -f "$photos_file.part"
  rm -f "$outbox"/*.part
  # Left by an interrupted pre-migration dump.
  find "$dir" -maxdepth 1 -name '*.part' -mtime +1 -delete || true
  if [ "$status" -eq 0 ]; then ping_monitor ok; else
    log "BACKUP FAILED (exit $status)"
    ping_monitor fail
  fi
}
trap on_exit EXIT

# One nightly run at a time (a slow upload must not overlap the next night).
exec 9>"$dir/.backup.lock"
flock -n 9 || {
  log "another backup is running"
  lock_busy=1
  exit 1
}

# 1. Database: 14 days kept here.
db_file="$dir/locali-$stamp.dump"
dump_database "$db_file"
find "$dir" -maxdepth 1 -name 'locali-2*.dump' -mtime +14 -delete

# 2. Photos kept on this server (STORAGE_DIR volume): one year of archives kept here (owner request
# 2026-12-24; watch the disk: one full archive a night). Nearly empty when the
# photos are in a bucket. Read through the app container: if it is down (deploy, crash), the
# database copy still leaves tonight and the run fails at the end (monitor alerted).
photos_file="$dir/locali-photos-$stamp.tar.gz"
photos_failed=0
if dc exec -T app tar -C /data/photos -czf - . >"$photos_file.part"; then
  mv "$photos_file.part" "$photos_file"
  find "$dir" -maxdepth 1 -name 'locali-photos-*.tar.gz' -mtime +365 -delete
  log "photos $(basename "$photos_file") $(du -h "$photos_file" | cut -f1)"
else
  rm -f "$photos_file.part"
  photos_failed=1
  log "photos archive FAILED (app container down?): database copy sent alone"
fi

# 3. Off-site copy. Nothing configured = failure (reported to the monitor): a backup on the same
# disk does not survive the loss of the server.
if [ -z "${BACKUP_S3_BUCKET:-}" ]; then
  log "off-site copy not configured (BACKUP_S3_BUCKET in .env.ops)"
  exit 1
fi
if [ -z "${BACKUP_AGE_RECIPIENTS:-}" ]; then
  log "BACKUP_AGE_RECIPIENTS is empty: nothing leaves the server unencrypted"
  exit 1
fi

# Encrypt into the outbox; a file stays there until it is uploaded (retried the next night).
recipients=()
for key in $BACKUP_AGE_RECIPIENTS; do recipients+=(-r "$key"); done
to_send=("$db_file")
[ "$photos_failed" -eq 1 ] || to_send+=("$photos_file")
for file in "${to_send[@]}"; do
  out="$outbox/$(basename "$file").age"
  age "${recipients[@]}" -o "$out.part" "$file"
  mv "$out.part" "$out"
done

# rclone remote "offsite" defined by environment only (no rclone.conf to keep in sync). No bucket
# check and no read-back after upload: works with a key that may only write.
export RCLONE_CONFIG_OFFSITE_TYPE=s3
export RCLONE_CONFIG_OFFSITE_PROVIDER=Other
export RCLONE_CONFIG_OFFSITE_ENDPOINT="${BACKUP_S3_ENDPOINT:?set BACKUP_S3_ENDPOINT in .env.ops}"
export RCLONE_CONFIG_OFFSITE_REGION="${BACKUP_S3_REGION:-}"
export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:?set BACKUP_S3_ACCESS_KEY_ID in .env.ops}"
export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:?set BACKUP_S3_SECRET_ACCESS_KEY in .env.ops}"
export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
export RCLONE_CONFIG_OFFSITE_NO_HEAD=true
remote="offsite:$BACKUP_S3_BUCKET"
upload() { rclone copyto --no-check-dest --retries 3 "$1" "$2"; }

shopt -s nullglob
for out in "$outbox"/*.age; do
  name=$(basename "$out")
  upload "$out" "$remote/daily/$name"
  # Taken on the 1st of a month (date read from the name: a late upload keeps its month).
  if [[ $name =~ -([0-9]{6})01T ]]; then upload "$out" "$remote/monthly/$name"; fi
  rm -f "$out"
  log "uploaded $name"
done

if [ "${BACKUP_REMOTE_PRUNE:-false}" = "true" ]; then
  rclone delete --min-age 31d "$remote/daily"
  rclone delete --min-age 366d "$remote/monthly"
fi
if [ "$photos_failed" -eq 1 ]; then
  log "database sent, photos missing"
  exit 1
fi
log "backup done"
