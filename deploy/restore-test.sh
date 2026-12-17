#!/usr/bin/env bash
# Restore test of an off-site backup (docs/deploy-ovh.md §7, D58): decrypts a copy made by
# deploy/backup.sh, restores it into a throw-away PostgreSQL container (no network, removed at the
# end) and checks a few counts. Never touches the live database.
#
#   deploy/restore-test.sh -i <age private key file> locali-<date>.dump.age
#   deploy/restore-test.sh -i <age private key file> locali-photos-<date>.tar.gz.age
#
# Runs on the server or on any machine with bash, Docker and age (Git Bash on Windows works).
# On the server, keep the private key in memory only: /dev/shm, deleted right after (see the guide).
set -Eeuo pipefail

identity=""
while getopts "i:" opt; do
  case $opt in
    i) identity=$OPTARG ;;
    *) exit 2 ;;
  esac
done
shift $((OPTIND - 1))
file=${1:-}
if [ -z "$identity" ] || [ -z "$file" ] || [ ! -f "$file" ] || [ ! -f "$identity" ]; then
  echo "usage: $0 -i <age private key file> <backup file .age>" >&2
  exit 2
fi

decrypt() { age -d -i "$identity" "$file"; }

# Photos: the archive must decrypt and list.
if [[ $(basename "$file") == locali-photos-* ]]; then
  count=$(decrypt | tar -tzf - | grep -vc '/$' || true)
  echo "photos archive OK: $count files"
  exit 0
fi

# Same image as production (docker-compose.prod.yml).
image=postgres:18-alpine
container=locali-restore-test-$$
password=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --rm --name "$container" --network none \
  -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=restore "$image" >/dev/null
psql() { docker exec -i -e PGPASSWORD="$password" "$container" psql -h 127.0.0.1 -U postgres -d restore -v ON_ERROR_STOP=1 "$@"; }

# TCP answers only once the image's first-start initialisation is over.
for _ in $(seq 1 60); do
  docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d restore >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d restore >/dev/null

echo "restoring $(basename "$file")..."
decrypt | docker exec -i -e PGPASSWORD="$password" "$container" \
  pg_restore -h 127.0.0.1 -U postgres -d restore --no-owner --no-privileges

counts=$(psql -At -F ' ' -c "
  SELECT 'users', count(*) FROM \"User\"
  UNION ALL SELECT 'vehicles', count(*) FROM \"Vehicle\"
  UNION ALL SELECT 'bookings', count(*) FROM \"Booking\"
  UNION ALL SELECT 'invoices', count(*) FROM \"Invoice\"
  UNION ALL SELECT 'migrations', count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
echo "$counts"
echo "last booking created: $(psql -At -c 'SELECT max("createdAt") FROM "Booking"')"
echo "last migration: $(psql -At -c 'SELECT migration_name FROM _prisma_migrations ORDER BY finished_at DESC NULLS LAST LIMIT 1')"

# A production database always has accounts, cars and applied migrations.
for table in users vehicles migrations; do
  n=$(awk -v t="$table" '$1 == t { print $2 }' <<<"$counts")
  if [ "${n:-0}" -eq 0 ]; then
    echo "RESTORE TEST FAILED: no $table" >&2
    exit 1
  fi
done
echo "RESTORE TEST OK"
