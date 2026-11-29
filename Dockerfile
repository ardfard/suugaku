# syntax=docker/dockerfile:1.7

# Stage 1: Build the React/Vite frontend bundle
FROM oven/bun:1.4-alpine AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/bun.lock ./
RUN bun install --frozen-lockfile

COPY frontend/ ./
RUN bun run build

# Stage 2: Build the single Rust release binary with embedded frontend + content
FROM rust:1.98-bookworm AS backend-builder
WORKDIR /app

# Pre-compile Cargo dependencies for Docker layer caching
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p src \
    && printf 'fn main() {}\n' > src/main.rs \
    && printf '' > src/lib.rs \
    && cargo build --release --locked \
    && rm -rf src target/release/suugaku* target/release/deps/suugaku* target/release/deps/libsuugaku*

COPY src ./src
COPY migrations ./migrations
COPY content ./content
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Fail the image build on broken content, not at runtime.
RUN cargo build --release --locked \
    && ./target/release/suugaku validate-content content

# Stage 3: Minimal production runtime image
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system suugaku \
    && useradd --system --gid suugaku --home-dir /nonexistent --shell /usr/sbin/nologin suugaku

COPY --from=backend-builder /app/target/release/suugaku /usr/local/bin/suugaku

USER suugaku

ENV HOST=0.0.0.0 \
    PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/healthz || exit 1

CMD ["/usr/local/bin/suugaku"]
