#!/bin/sh
# Nightly database dump on the server (cron, docs/deploy-ovh.md). Keeps 14 days locally.
# Copy the folder off the server too (OVHcloud Object Storage with rclone, see the guide):
# a backup on the same disk does not survive the loss of the server.
set -eu
cd "$(dirname "$0")/.."
dir=/srv/locali-backups
mkdir -p "$dir"
file="$dir/locali-$(date -u +%Y%m%dT%H%MZ).dump"
docker compose -f docker-compose.prod.yml --env-file .env.production exec -T db \
  pg_dump -U locali -d locali --format=custom >"$file.part"
mv "$file.part" "$file"
find "$dir" -name 'locali-*.dump' -mtime +14 -delete
