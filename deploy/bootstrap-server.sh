#!/usr/bin/env bash
# One-time (idempotent) provisioning of the dalang VM for Suugaku.
#
# Creates /opt/suugaku/{releases,.env}, a PostgreSQL role + database, the
# systemd unit, and the cloudflared ingress rule for $hostname.
# Safe to re-run: existing secrets in /opt/suugaku/.env are never rotated.
# The DNS record (proxied CNAME to <tunnel-id>.cfargotunnel.com) must be
# created in Cloudflare separately.
#
# Usage: ./deploy/bootstrap-server.sh [user@host]
set -euo pipefail

host="${1:-ardfard@dalang}"
here="$(cd "$(dirname "$0")" && pwd)"

scp -q "$here/suugaku.service" "$host:/tmp/suugaku.service"

ssh -o BatchMode=yes "$host" bash -s <<'REMOTE'
set -euo pipefail
hostname=suugaku.ngublag.com   # public hostname (cloudflared ingress + ALLOWED_ORIGINS)
aliases=()                     # extra hostnames that serve the same site
root=/opt/suugaku
port=8050
hostnames=("$hostname" "${aliases[@]}")
origins=$(printf 'https://%s,' "${hostnames[@]}"); origins=${origins%,}
ingress=/etc/cloudflared/config.yml

sudo install -d -o ardfard -g ardfard -m 755 "$root" "$root/releases"

# --- PostgreSQL -------------------------------------------------------------
if [[ ! -f $root/.env ]]; then
  db_pass="$(openssl rand -hex 24)"
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='suugaku'" | grep -q 1; then
    sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE ROLE suugaku LOGIN PASSWORD '$db_pass'"
  else
    sudo -u postgres psql -v ON_ERROR_STOP=1 -c "ALTER ROLE suugaku PASSWORD '$db_pass'"
  fi
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='suugaku'" | grep -q 1; then
    sudo -u postgres createdb -O suugaku suugaku
  fi

  umask 077
  cat > "$root/.env" <<ENV
APP_ENV=production
HOST=127.0.0.1
PORT=$port
DATABASE_URL=postgres://suugaku:$db_pass@127.0.0.1:5432/suugaku
ALLOWED_ORIGINS=$origins
COOKIE_SECURE=true
# cloudflared on loopback is the only client; it sets CF-Connecting-IP.
TRUST_PROXY=true
SESSION_TTL_DAYS=30
# Open only long enough to create the family account, then set to closed
# and: sudo systemctl restart suugaku
REGISTRATION=open
# Minutes east of UTC for "today" (streaks, reviews). 420 = WIB.
TZ_OFFSET_MINUTES=420
RUST_LOG=suugaku=info,tower_http=info
ENV
  echo "wrote $root/.env (new DB password)"
else
  echo "$root/.env exists — leaving secrets untouched"
fi

# Every served hostname must be an allowed origin, or the CSRF check rejects it.
for h in "${hostnames[@]}"; do
  if ! grep -qE "^ALLOWED_ORIGINS=(.*,)?https://$h(,|$)" "$root/.env"; then
    sed -i "s|^ALLOWED_ORIGINS=\\(.*\\)|ALLOWED_ORIGINS=\\1,https://$h|" "$root/.env"
    echo "added https://$h to ALLOWED_ORIGINS"
  fi
done

# --- systemd ----------------------------------------------------------------
sudo install -m 644 /tmp/suugaku.service /etc/systemd/system/suugaku.service
rm -f /tmp/suugaku.service
sudo systemctl daemon-reload
sudo systemctl enable suugaku >/dev/null

# --- cloudflared ingress ----------------------------------------------------
changed=false
for h in "${hostnames[@]}"; do
  if ! sudo grep -q "hostname: $h$" "$ingress"; then
    $changed || sudo cp "$ingress" "$ingress.bak.$(date +%Y%m%d%H%M%S)"
    # Insert before the catch-all 404 rule (must stay last).
    sudo sed -i "s|^  - service: http_status:404|  - hostname: $h\n    service: http://127.0.0.1:$port\n  - service: http_status:404|" "$ingress"
    echo "added $h -> 127.0.0.1:$port to cloudflared ingress"
    changed=true
  else
    echo "cloudflared ingress for $h already present"
  fi
done
if $changed; then
  sudo cloudflared tunnel --config "$ingress" ingress validate
  sudo systemctl restart cloudflared
fi
REMOTE
