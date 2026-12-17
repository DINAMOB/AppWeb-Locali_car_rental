#!/usr/bin/env bash
# Hourly server check (cron, docs/deploy-ovh.md §7 bis, D58): disk nearly full or HTTPS
# certificate close to expiry = failure heartbeat to the monitor (SERVER_PING_URL in .env.ops,
# healthchecks format: <url> = all fine, <url>/fail = alert). Caddy renews the certificate 30 days
# before it expires: under 14 days left, the renewal is failing.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
if [ -f .env.ops ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.ops
  set +a
fi
url=${SERVER_PING_URL:-}
# Any unexpected error (a command failing under set -e) is an alert too, not only a missing
# heartbeat once the grace period is over.
on_error() {
  echo "check-server: unexpected error line $1" >&2
  [ -z "$url" ] || curl -fsS -m 10 --retry 3 -o /dev/null --data-raw "check-server error line $1" "${url%/}/fail" || true
}
trap 'on_error $LINENO' ERR
max_disk=${DISK_ALERT_PERCENT:-85}
min_cert_days=${CERT_ALERT_DAYS:-14}
problems=()
domain=$(grep -E '^DOMAIN=' .env.production 2>/dev/null | cut -d= -f2- | tr -d '"' || true)

# Disk of the system and of Docker's data (volumes, images): both on / on a VPS, checked apart in
# case they are not.
for path in / /var/lib/docker /srv/locali-backups; do
  [ -e "$path" ] || continue
  used=$(df -P "$path" | awk 'NR == 2 { gsub("%", "", $5); print $5 }')
  if [ "$used" -ge "$max_disk" ]; then problems+=("disk $path ${used}% used"); fi
done

# Certificate served to visitors.
if [ -z "$domain" ]; then
  problems+=("DOMAIN missing from .env.production")
  end=""
else
  end=$(echo | openssl s_client -connect "$domain:443" -servername "$domain" 2>/dev/null |
    openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2 || true)
  [ -n "$end" ] || problems+=("no certificate read from $domain:443")
fi
if [ -n "$end" ]; then
  if end_s=$(date -d "$end" +%s 2>/dev/null); then
    days=$(((end_s - $(date +%s)) / 86400))
    if [ "$days" -lt "$min_cert_days" ]; then problems+=("certificate expires in $days days"); fi
  else
    problems+=("certificate end date unreadable: $end")
  fi
fi

trap - ERR
if [ ${#problems[@]} -eq 0 ]; then
  [ -z "$url" ] || curl -fsS -m 10 --retry 3 -o /dev/null "$url" || true
  exit 0
fi
printf '%s\n' "${problems[@]}" >&2
# The reason goes with the alert (healthchecks shows the body); nothing personal in it.
[ -z "$url" ] || curl -fsS -m 10 --retry 3 -o /dev/null --data-raw "$(printf '%s; ' "${problems[@]}")" "${url%/}/fail" || true
exit 1
