IMAGE ?= suugaku:latest
HEALTH_HOST ?= ardfard@dalang
HEALTH_ARGS ?=
KACHE := $(shell command -v kache 2>/dev/null)

ifneq ($(KACHE),)
export RUSTC_WRAPPER ?= kache
endif

.PHONY: dev frontend build release deploy test clippy check validate-content py-test health-query run docker cache-stats cache-doctor clean

# Backend on :8080 reading content/ from disk. Run the Vite dev server
# separately (cd frontend && bun run dev → :5173, proxies /api to :8080).
dev:
	CONTENT_DIR=content cargo run

frontend:
	cd frontend && bun install && bun run build

build: frontend
	cargo build

release: frontend
	cargo build --release
	@echo "Single binary ready at: ./target/release/suugaku"

# Build a binary that runs on dalang (Ubuntu 24.04, glibc 2.39). The host may
# have a newer glibc, so build inside the Dockerfile's bookworm stage (glibc 2.36).
release-dalang:
	docker build --target backend-builder -t suugaku-build .
	@id=$$(docker create suugaku-build) && docker cp $$id:/app/target/release/suugaku target/suugaku-dalang; docker container rm $$id >/dev/null
	@objdump -T target/suugaku-dalang | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1 | xargs echo "max glibc symbol:"

# Ship to dalang (health-gated, auto-rollback).
deploy: release-dalang
	./deploy/deploy.sh target/suugaku-dalang

test:
	cargo test

clippy:
	cargo clippy --all-targets -- -D warnings

check: clippy test

validate-content:
	cargo run -q -- validate-content content

py-test:
	python3 -B -m unittest discover -s scripts -p 'test_*.py'

# Read-only production attempt-data health report (DESIGN.md §8 Q1).
# Streams scripts/attempt_health.sql to Postgres on dalang via ssh and joins
# results with local content/ metadata. Requires active SSH auth to dalang.
# Note: PGOPTIONS sets session-level read-only + 60s statement timeout guards
# (not an enforced DB role restriction) and keeps credentials out of psql argv.
health-query:
	@tmp=$$(mktemp) && trap 'rm -f "$$tmp"' EXIT; \
	ssh -T $(HEALTH_HOST) 'set -eu; url=$$(grep -E "^DATABASE_URL=" /opt/suugaku/.env | head -n1 | cut -d= -f2-); sq="'\''"; url=$${url#\"}; url=$${url%\"}; url=$${url#"$$sq"}; url=$${url%"$$sq"}; test -n "$$url" || { echo "health-query: DATABASE_URL not found in /opt/suugaku/.env" >&2; exit 1; }; rest=$${url#*://}; unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE PGSSLMODE; case "$$rest" in *@*) creds=$${rest%@*}; hostdb=$${rest##*@}; case "$$creds" in *:*) export PGUSER=$${creds%%:*} PGPASSWORD=$${creds#*:} ;; *) export PGUSER=$$creds ;; esac ;; *) hostdb=$$rest ;; esac; hostport=$${hostdb%%/*}; dbq=$${hostdb#*/}; export PGDATABASE=$${dbq%%\?*}; case "$$dbq" in *sslmode=*) sm=$${dbq#*sslmode=}; export PGSSLMODE=$${sm%%&*} ;; esac; case "$$hostport" in *:*) export PGHOST=$${hostport%%:*} PGPORT=$${hostport#*:} ;; *) export PGHOST=$$hostport ;; esac; export PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60s"; exec psql --csv -v ON_ERROR_STOP=1 --no-psqlrc -f -' < scripts/attempt_health.sql > "$$tmp" && \
	python3 -B scripts/attempt_health_report.py --input "$$tmp" $(HEALTH_ARGS)

run: build
	./target/debug/suugaku

docker:
	docker build -t $(IMAGE) .

cache-stats:
	@if [ -n "$(KACHE)" ]; then kache stats; else echo "kache not installed (install via: cargo install kache --locked)"; fi

cache-doctor:
	@if [ -n "$(KACHE)" ]; then kache doctor; else echo "kache not installed (install via: cargo install kache --locked)"; fi

clean:
	cargo clean
	rm -rf frontend/dist/assets frontend/dist/index.html
