# Suugaku

Indonesian math olympiad practice for one child, grades 1–12. It ships as a single Rust binary (Axum + Postgres) with the React frontend and the content JSON embedded.

- Design: [docs/DESIGN.md](docs/DESIGN.md)
- API: [docs/API.md](docs/API.md)

## Requirements

- Rust (edition 2024) and PostgreSQL
- bun, for the frontend

```sh
createdb suugaku_dev
createdb suugaku_test
cp .env.example .env   # optional; the defaults match local dev
```

## Development

```sh
make dev                        # API on http://127.0.0.1:8080, reads content/ from disk
cd frontend && bun run dev      # Vite on :5173, proxies /api to :8080
```

Migrations run automatically at startup.

## Content

The content JSON lives in `content/` (format in DESIGN.md §5). The server validates all of it at startup and refuses to start on any error. Each error is listed as `file: json.path: message`.

```sh
make validate-content                         # or: cargo run -- validate-content <dir>
```

The release binary uses the embedded copy of `content/`. Set `CONTENT_DIR=<dir>` to read from disk instead, which `make dev` does.

## Tests

```sh
make check     # clippy -D warnings + cargo test
```

The integration tests use `TEST_DATABASE_URL` (default `postgres://ardfard@127.0.0.1:5432/suugaku_test`). Each test runs in its own temporary schema, so tests can run in parallel. They use the fixture content in `tests/fixtures/content/`. When `content/` exists, it is validated too.

## Release

```sh
make release   # builds the frontend, then ./target/release/suugaku
make docker
```

## Configuration

| env | default | |
|---|---|---|
| `DATABASE_URL` | `postgres://ardfard@127.0.0.1:5432/suugaku_dev` | |
| `HOST` / `PORT` | `127.0.0.1` / `8080` | |
| `CONTENT_DIR` | unset (use embedded) | read content from disk |
| `TZ_OFFSET_MINUTES` | `420` (WIB) | decides what "today" is for streaks and reviews |
| `COOKIE_SECURE` | `false` | set to `true` behind HTTPS |
| `RUST_LOG` | `suugaku=info,tower_http=info` | |
