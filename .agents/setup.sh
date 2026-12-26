#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

BUN_VERSION="1.4.5"
BUN_MIN_VERSION="1.4.0"
BEADS_VERSION="1.4.2"
PG_USER="ardfard"
PG_HOST="127.0.0.1"
PG_PORT="5432"
PGDATA="$HOME/.local/share/suugaku-pgdata"

# 1. Persist user-local bin paths in ~/.bashrc for non-interactive shells.
sed -i '/case \$- in/,/esac/d' "$HOME/.bashrc" 2>/dev/null || true
PATH_LINE='export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"'
touch "$HOME/.bashrc"
grep -qxF "$PATH_LINE" "$HOME/.bashrc" || echo "$PATH_LINE" >> "$HOME/.bashrc"
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"

# 2. Ensure Bun >= 1.4.0 (matches frontend/bun.lock v2 and CI/Dockerfile).
need_bun=0
if ! command -v bun >/dev/null 2>&1; then
  need_bun=1
else
  bun_ver="$(bun --version | tr -d '[:space:]')"
  if [ "$(printf '%s\n%s\n' "$BUN_MIN_VERSION" "$bun_ver" | sort -V | head -n1)" != "$BUN_MIN_VERSION" ]; then
    need_bun=1
  fi
fi

if [ "$need_bun" -eq 1 ]; then
  arch="$(uname -m)"
  case "$arch" in
    x86_64)
      if grep -qE '\bavx2\b' /proc/cpuinfo; then
        zip="bun-linux-x64.zip"
      else
        zip="bun-linux-x64-baseline.zip"
      fi
      ;;
    aarch64|arm64)
      zip="bun-linux-aarch64.zip"
      ;;
    *)
      echo "Unsupported architecture for Bun: $arch" >&2
      exit 1
      ;;
  esac
  tmp_bun="$(mktemp -d)"
  trap 'rm -rf "$tmp_bun"' EXIT
  base="https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}"
  curl -fsSL "$base/$zip" -o "$tmp_bun/$zip"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp_bun/SHASUMS256.txt"
  (cd "$tmp_bun" && awk -v f="$zip" '$2 == f' SHASUMS256.txt | sha256sum -c -)
  unzip -q -o "$tmp_bun/$zip" -d "$tmp_bun"
  mkdir -p "$HOME/.bun/bin"
  install -m 0755 "$tmp_bun/${zip%.zip}/bun" "$HOME/.bun/bin/bun"
  ln -sfn bun "$HOME/.bun/bin/bunx"
  rm -rf "$tmp_bun"
  trap - EXIT
fi

# 3. Ensure Beads (bd) CLI is installed.
if ! command -v bd >/dev/null 2>&1; then
  arch="$(uname -m)"
  case "$arch" in
    x86_64) bd_arch="amd64" ;;
    aarch64|arm64) bd_arch="arm64" ;;
    *)
      echo "Unsupported architecture for Beads: $arch" >&2
      exit 1
      ;;
  esac
  tarball="beads_${BEADS_VERSION}_linux_${bd_arch}.tar.gz"
  tmp_bd="$(mktemp -d)"
  trap 'rm -rf "$tmp_bd"' EXIT
  base="https://github.com/gastownhall/beads/releases/download/v${BEADS_VERSION}"
  curl -fsSL "$base/$tarball" -o "$tmp_bd/$tarball"
  curl -fsSL "$base/checksums.txt" -o "$tmp_bd/checksums.txt"
  (cd "$tmp_bd" && awk -v f="$tarball" '$2 == f' checksums.txt | sha256sum -c -)
  tar -xzf "$tmp_bd/$tarball" -C "$tmp_bd"
  mkdir -p "$HOME/.local/bin"
  install -m 0755 "$tmp_bd/bd" "$HOME/.local/bin/bd"
  rm -rf "$tmp_bd"
  trap - EXIT
fi

# 4. Ensure PostgreSQL is installed and running as a user-owned cluster.
if ! compgen -G "/usr/lib/postgresql/*/bin/initdb" >/dev/null; then
  sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql
fi

PG_BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -n1)"
mkdir -p "$PGDATA"
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  "$PG_BIN/initdb" -D "$PGDATA" -U "$PG_USER" --auth=trust --encoding=UTF8 --locale=C.UTF-8
fi
if ! "$PG_BIN/pg_isready" -h "$PG_HOST" -p "$PG_PORT" >/dev/null 2>&1; then
  "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$PGDATA/postgres.log" -o "-h $PG_HOST -p $PG_PORT -k $PGDATA" start
  for _ in $(seq 1 30); do
    "$PG_BIN/pg_isready" -h "$PG_HOST" -p "$PG_PORT" >/dev/null 2>&1 && break
    sleep 0.5
  done
fi
"$PG_BIN/pg_isready" -h "$PG_HOST" -p "$PG_PORT" >/dev/null

for db in suugaku_dev suugaku_test; do
  "$PG_BIN/psql" -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 \
    || "$PG_BIN/createdb" -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" "$db"
done

# 5. Bootstrap Beads embedded Dolt database if not present locally.
if [ -f .beads/metadata.json ]; then
  chmod 700 .beads
  if [ ! -d .beads/embeddeddolt ] && [ ! -d .beads/dolt ]; then
    beads_config_clean=0
    beads_gitignore_clean=0
    git diff --quiet -- .beads/config.yaml 2>/dev/null && beads_config_clean=1 || true
    git diff --quiet -- .beads/.gitignore 2>/dev/null && beads_gitignore_clean=1 || true

    if ! bd bootstrap --yes >/dev/null 2>&1; then
      if git ls-remote origin refs/dolt/data 2>/dev/null | grep -q .; then
        origin_url="$(git remote get-url origin)"
        https_url="$origin_url"
        case "$https_url" in
          git@github.com:*) https_url="https://github.com/${https_url#git@github.com:}" ;;
          ssh://git@github.com/*) https_url="https://github.com/${https_url#ssh://git@github.com/}" ;;
        esac
        BD_SYNC_REMOTE="git+${https_url}" bd bootstrap --yes
      fi
    fi

    if [ "$beads_config_clean" -eq 1 ]; then
      git checkout -- .beads/config.yaml 2>/dev/null || true
    fi
    if [ "$beads_gitignore_clean" -eq 1 ]; then
      git checkout -- .beads/.gitignore 2>/dev/null || true
    fi
  fi
fi

# 6. Install frontend dependencies, build embedded bundle, and fetch Rust crates.
(cd frontend && bun install --frozen-lockfile && bun run build)
cargo fetch --locked
