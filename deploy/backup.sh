#!/bin/sh
# Nightly database dump on the server (cron, docs/deploy-ovh.md). Keeps 14 days locally.
# Copy the folder off the server too (OVHcloud Object Storage with rclone, see the guide):
# a backup on the same disk does not survive the loss of the server.
set -eu
# The dumps hold every customer's data: readable by this user only.
umask 077
cd "$(dirname "$0")/.."
dir=/srv/locali-backups
mkdir -p "$dir"
file="$dir/locali-$(date -u +%Y%m%dT%H%MZ).dump"
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T db \
  pg_dump -U locali -d locali --format=custom >"$file.part"
mv "$file.part" "$file"
find "$dir" -name 'locali-*.dump' -mtime +14 -delete

# Photos kept on this server (STORAGE_DIR volume): an archive a night, 7 kept. Nothing to do when
# they are in a bucket (the folder is then empty).
photos="$dir/locali-photos-$(date -u +%Y%m%dT%H%MZ).tar.gz"
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T app \
  tar -C /data/photos -czf - . >"$photos.part"
mv "$photos.part" "$photos"
find "$dir" -name 'locali-photos-*.tar.gz' -mtime +7 -delete
