# Suugaku

Indonesian math olympiad practice for elementary school children (SD, grades 1 to 6). One account per family, held by the parent with an email and password, holds several child profiles. Suugaku is a single program backed by PostgreSQL. The web app and all the problems are inside it.

## What you need

- PostgreSQL 14 or newer
- Docker, or a Rust toolchain if you would rather build the binary yourself

## Install

Create a database:

```sh
createdb suugaku
```

### With Docker

```sh
git clone https://github.com/ardfard/suugaku.git
cd suugaku
docker build -t suugaku .
docker run -d --name suugaku --network host \
  -e DATABASE_URL=postgres://user:password@127.0.0.1:5432/suugaku \
  suugaku
```

### Without Docker

You need Rust (edition 2024) and bun.

```sh
git clone https://github.com/ardfard/suugaku.git
cd suugaku
make release
DATABASE_URL=postgres://user:password@127.0.0.1:5432/suugaku ./target/release/suugaku
```

Either way, the database schema is created on first start. Open http://127.0.0.1:8080 and register the parent account. Then add a profile for each child.

## Serving it to others

If you put Suugaku behind HTTPS on a real domain, set these:

```sh
APP_ENV=production
ALLOWED_ORIGINS=https://math.example.com
```

If a reverse proxy sits in front, also set `TRUST_PROXY=true` so login rate limits see the real client address. Only do this when you control the proxy.

After you create your family account, set `REGISTRATION=closed` and restart so nobody else can sign up.

## Accounts

There is no email-based password reset. Run these on the machine where Suugaku is installed, with `DATABASE_URL` set:

```sh
suugaku user list                            # accounts, profile and session counts
suugaku user reset-password ibu@example.com  # prompts twice, without echo
```

`reset-password` signs the account out on every device.

## Configuration

All settings are environment variables.

| Variable | Default | What it does |
|---|---|---|
| `DATABASE_URL` | none, required | PostgreSQL connection string |
| `HOST` / `PORT` | `127.0.0.1` / `8080` | Address to listen on (the Docker image uses `0.0.0.0`) |
| `TZ_OFFSET_MINUTES` | `420` (WIB) | Minutes east of UTC. Decides what "today" is for streaks and reviews |
| `APP_ENV` | `development` | `production` turns on the `Origin` check for non-GET `/api` requests |
| `COOKIE_SECURE` | `true` if `APP_ENV=production`, else `false` | Sets the `Secure` flag on cookies |
| `ALLOWED_ORIGINS` | empty | Comma-separated origins, such as `https://math.example.com`. Used in production |
| `TRUST_PROXY` | `false` | Read the client IP from `CF-Connecting-IP` or `X-Forwarded-For` |
| `REGISTRATION` | `open` | `closed` disables new account sign-up |
| `SESSION_TTL_DAYS` | `30` | How long a login lasts. Using the app extends it |
| `RUST_LOG` | `suugaku=info,tower_http=info` | Log level |

## Docs and contributing

- [docs/DESIGN.md](docs/DESIGN.md) covers the product design, the content format and the architecture.
- [docs/API.md](docs/API.md) describes the HTTP API.

Bug reports, new problems and code changes are welcome. For a bug or an idea, open an issue and say what you expected and what happened. For a code change, read DESIGN.md first, then fork the repo and open a pull request. Run `make check` before you push. It runs clippy and the test suite, which needs a PostgreSQL database named `suugaku_test`.

Problems live as JSON in `content/`. To add or fix one, follow the format in section 5 of DESIGN.md and run `make validate-content`. The server refuses to start on invalid content, and this command lists each error as `file: json.path: message`.

For local development, `make dev` starts the API on port 8080 and `cd frontend && bun run dev` starts the frontend on port 5173.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
