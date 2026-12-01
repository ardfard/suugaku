IMAGE ?= suugaku:latest
KACHE := $(shell command -v kache 2>/dev/null)

ifneq ($(KACHE),)
export RUSTC_WRAPPER ?= kache
endif

.PHONY: dev frontend build release deploy test clippy check validate-content run docker cache-stats cache-doctor clean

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
