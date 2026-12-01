# Suugaku

Indonesian math olympiad practice for elementary school children (SD, grades 1–6). One account per family (the parent, email + password) holds several child profiles. It ships as a single Rust binary (Axum + Postgres) with the React frontend and the content JSON embedded.

- Design: [docs/DESIGN.md](docs/DESIGN.md)
- API: [docs/API.md](docs/API.md)
- Deploy: [Deploy](#deploy-dalang--httpssuugakungublagcom)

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

Migrations run automatically at startup. Open the app and register the parent account first; every `/api` route except register/login/config needs a session.

## Accounts (CLI)

There is no email-based password reset. On the server:

```sh
suugaku user list                           # accounts, profile and session counts
suugaku user reset-password ibu@example.com # prompts twice, without echo
SUUGAKU_NEW_PASSWORD='…' suugaku user reset-password ibu@example.com
```

`reset-password` signs the account out on every device. Both commands use `DATABASE_URL`; on dalang run them as `set -a; . /opt/suugaku/.env; set +a; /opt/suugaku/current/suugaku user list`.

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

## Build caching (`kache`)

[`kache`](https://github.com/kunobi-ninja/kache) caches Rust compilation artifacts. The Makefile sets `RUSTC_WRAPPER=kache` when `kache` is on `PATH`, and builds work without it.

```sh
cargo install kache --locked   # one-time
kache init

make cache-stats    # hit rate
make cache-doctor   # verify setup
```

CI uses `kunobi-ninja/kache-action@v1`. The deploy workflow keeps `Swatinem/rust-cache`.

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
| `APP_ENV` | `development` | `production` enables the `Origin` check on non-GET `/api` requests |
| `COOKIE_SECURE` | `true` if `APP_ENV=production`, else `false` | `Secure` flag on cookies |
| `ALLOWED_ORIGINS` | empty | comma-separated, e.g. `https://suugaku.ngublag.com` (production) |
| `TRUST_PROXY` | `false` | take the client IP from `CF-Connecting-IP` / `X-Forwarded-For` (login rate limits) |
| `REGISTRATION` | `open` | `closed` disables `POST /api/auth/register` |
| `SESSION_TTL_DAYS` | `30` | account session lifetime, extended while in use |
| `RUST_LOG` | `suugaku=info,tower_http=info` | |

## Deploy (dalang → https://suugaku.ngublag.com)

Same pattern as bunamateur: `/opt/suugaku/releases/<sha>`, with `current` symlinked to the live release, run by `suugaku.service` on `127.0.0.1:8050`. The env file is `/opt/suugaku/.env`. Postgres role and database are both `suugaku`. The existing `cloudflared` tunnel `dalang` routes `suugaku.ngublag.com` to the service.

1. **Bootstrap once** (idempotent, keeps existing secrets): `./deploy/bootstrap-server.sh`. It creates the directories, the DB role and database, `.env` (with `REGISTRATION=open`), the systemd unit and the cloudflared ingress rule. The hostname is the `hostname` variable at the top of the remote part of the script.
2. **DNS**: in Cloudflare, create a proxied `CNAME` `suugaku` → `<tunnel-id>.cfargotunnel.com` in the `ngublag.com` zone (`cloudflared tunnel route dns dalang suugaku.ngublag.com` does the same). The script does not do this.
3. **Deploy (CI/CD)**: pushes to `main` run [CI](.github/workflows/ci.yml) (content validation, frontend tests + build, `cargo fmt`/clippy/tests against Postgres, and a smoke test of the release binary). When CI passes, [Deploy](.github/workflows/deploy.yml) builds the release binary on ubuntu-24.04 (same glibc as dalang), joins the tailnet as `tag:ci` and runs `deploy/deploy.sh`, followed by a public smoke test. It needs the repo secret `TS_OAUTH_SECRET` (the same Tailscale OAuth client that bunamateur uses works: `gh secret set TS_OAUTH_SECRET -R ardfard/suugaku`). Without it the deploy job is skipped with a notice.

   **Manual deploy** from this machine: `make deploy`. It builds the binary inside the Dockerfile's Debian bookworm stage (`make release-dalang` → `target/suugaku-dalang`, glibc ≤ 2.36, so it runs on dalang's 2.39), then runs `./deploy/deploy.sh`. The script uploads the binary, flips `current`, restarts the service and waits for `/readyz` (DB reachable). If that fails it restores the previous release. Needs Docker locally and SSH access to `ardfard@dalang` (Tailscale SSH may ask you to approve a login check in the browser first).
4. **Create the family account** at https://suugaku.ngublag.com, then on dalang set `REGISTRATION=closed` in `/opt/suugaku/.env` and `sudo systemctl restart suugaku`.
5. **Rollback**: run the Deploy workflow manually with `rollback_to=<sha>`, or `./deploy/deploy.sh --rollback <sha>`.


## License

Licensed under the [Apache License, Version 2.0](LICENSE).
