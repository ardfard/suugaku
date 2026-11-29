IMAGE ?= suugaku:latest
KACHE := $(shell command -v kache 2>/dev/null)

ifneq ($(KACHE),)
export RUSTC_WRAPPER ?= kache
endif

.PHONY: dev frontend build release test clippy check validate-content run docker clean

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

clean:
	cargo clean
	rm -rf frontend/dist/assets frontend/dist/index.html
