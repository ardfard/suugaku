#!/usr/bin/env bash
# Ship a release binary to dalang and activate it.
#
#   ./deploy/deploy.sh [binary] [sha] [user@host]
#   ./deploy/deploy.sh --rollback <sha> [user@host]
#
# Defaults: target/release/suugaku, current commit (git HEAD, i.e. jj @-),
# ardfard@dalang. Uploads to /opt/suugaku/releases/<sha>, flips the `current`
# symlink, restarts the service and health-gates on 127.0.0.1:8050/readyz.
# If the new release fails the health check the previous symlink is restored
# automatically. Keeps the 5 most recent releases.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
root=/opt/suugaku

current_sha() {
  git -C "$here" rev-parse HEAD 2>/dev/null \
    || jj -R "$here" log -r @- --no-graph -T commit_id 2>/dev/null \
    || { echo "deploy: cannot determine commit sha; pass it explicitly" >&2; exit 1; }
}

if [[ ${1:-} == --rollback ]]; then
  sha="${2:?usage: deploy.sh --rollback <sha> [host]}"
  host="${3:-ardfard@dalang}"
  bin=""
else
  bin="${1:-$here/target/release/suugaku}"
  sha="${2:-$(current_sha)}"
  host="${3:-ardfard@dalang}"
  [[ -x $bin ]] || { echo "deploy: missing $bin — run: make release" >&2; exit 1; }
fi

release="$root/releases/$sha"
ssh_opts=(-o BatchMode=yes -o StrictHostKeyChecking=accept-new)

if [[ -n $bin ]]; then
  echo "deploying $sha → $host:$release"
  ssh "${ssh_opts[@]}" "$host" "mkdir -p '$release'"
  scp "${ssh_opts[@]}" -q "$bin" "$host:$release/suugaku.tmp"
  ssh "${ssh_opts[@]}" "$host" "chmod +x '$release/suugaku.tmp' && mv '$release/suugaku.tmp' '$release/suugaku'"
else
  echo "rolling back to $sha on $host"
fi

ssh "${ssh_opts[@]}" "$host" bash -s -- "$root" "$release" <<'REMOTE'
set -euo pipefail
root=$1 release=$2
[[ -x $release/suugaku ]] || { echo "no binary at $release" >&2; exit 1; }
port=$(grep -E '^PORT=' "$root/.env" | cut -d= -f2-); port=${port:-8050}
prev=$(readlink -f "$root/current" 2>/dev/null || true)

activate() { ln -sfn "$1" "$root/current"; sudo systemctl restart suugaku; }
healthy() {
  # /readyz answers 200 only once the DB is reachable (the binary binds the
  # port after content validation, DB connect and migrations).
  for _ in $(seq 1 30); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/readyz" || true)
    [[ $code == 200 ]] && return 0
    sleep 1
  done
  return 1
}

activate "$release"
if ! healthy; then
  echo "health check failed for $release" >&2
  sudo journalctl -u suugaku -n 40 --no-pager >&2 || true
  if [[ -n $prev && $prev != "$release" ]]; then
    echo "restoring $prev" >&2
    activate "$prev"
  fi
  exit 1
fi

# Prune: keep the 5 newest releases plus whatever is current.
cur=$(readlink -f "$root/current")
ls -1dt "$root"/releases/*/ 2>/dev/null | sed 's:/$::' | tail -n +6 | while read -r d; do
  [[ $d == "$cur" ]] || rm -rf -- "$d"
done
echo "ok: $cur on :$port"
REMOTE
