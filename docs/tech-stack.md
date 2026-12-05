# Tech Stack & Architecture Decisions

`model-arena` builds on the versioned [`rust-home-server`](https://github.com/robert-crandall/rust-home-server) library crate (`v0.1.0`) for shared backend infrastructure and owns its domain logic (`src/arena/`, `src/routes.rs`) and Solid `2.0` frontend (`web/`).

## Stack Summary

| Layer | Choice | Why |
| --- | --- | --- |
| Core backend crate | `rust-home-server` (`v0.1.0`, Rust 2024 `1.95+`, `axum 0.8`, `utoipa 6` + `utoipa-axum 0.3`) | Core auth, CSRF, idempotency, migrations, and OpenAPI 3.1 plumbing live in one shared crate; `model-arena` merges only its domain routes (`src/routes.rs`). |
| Database | PostgreSQL `18`, `sqlx 0.8` (`runtime-tokio-rustls`) | Combines `CORE_MIGRATOR` with frozen legacy `0001`..`0005` and future UTC-timestamped `migrations/` in one locked pass. |
| Authentication | `forward_auth` (`FORWARD_AUTH_SECRET`), Cloudflare Access JWTs (`CF_ACCESS_*`), or Argon2id 30-day sliding cookie sessions + `pat_` bearer tokens | Production enforces edge/proxy auth by default (unless `ALLOW_LOCAL_AUTH=true`); household members get separate logins over one shared database with per-user sessions and tokens. |
| MCP server | `model-arena-mcp` (`rmcp 3.11` over `stdio`) | `model-arena-mcp token` mints/stores `~/.config/model-arena.json` (`0600`) with optional Cloudflare Service Auth headers, and `model-arena-mcp serve` runs locally in any MCP client. |
| Frontend | Solid `2.0` (`solid-js@2.0.0-rc`), Vite `8`, Vitest `5`, Bun `1.3`, `openapi-fetch` | Fine-grained reactivity with strict LLM-targeted diagnostics (`@solidjs/diagnostics`) and generated API types (`web/src/lib/api/schema.d.ts`). |
| Container & CD | Multi-stage `Dockerfile` -> `gcr.io/distroless/cc-debian12:nonroot`, GHCR + Watchtower | Single binary with embedded `web/build`, built-in `["/app", "healthcheck"]` probe, immutable `:sha-<40hex>` tags, and serialized `:main` promotion. |

## Key Invariants

### 1. Decoupled OpenAPI Generation (`src/bin/openapi.rs`)

`src/bin/server.rs` owns `#[derive(Embed)] #[folder = "web/build"]`, while `src/lib.rs` composes `rust_home_server::routes::core_openapi_router(&META, ...)` with `routes::app_routes()`. Because `src/bin/openapi.rs` calls `app::openapi_spec()` without touching `rust-embed` or `PgPool`, `make spec` runs cleanly with neither `web/build` nor `DATABASE_URL`. CI's `spec` job enforces zero contract drift on every PR.

### 2. Multi-User Household Workspace

Each household member signs in with their own account (`users`), sessions (`sessions`), and personal access tokens (`api_tokens`). `GET /api/users` and MCP `list_users` expose the household directory (hydrated with `HOUSEHOLD_USERS_FILE` overrides when configured) so domain tables can combine shared household records with per-user state.

### 3. Cookie vs. Bearer Separation & CSRF Defense

- Browser requests authenticate via `model_arena_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in `APP_ENV=production`) with a 30-day TTL renewed when fewer than 15 days remain, or via trusted proxy `forward_auth` / Cloudflare Access JWTs.
- Unsafe cookie-authenticated methods must pass `rust_home_server::auth::security_middleware`: `Sec-Fetch-Site: cross-site` is rejected immediately, and any present `Origin` header must match the request `Host`.
- Personal access tokens (`Authorization: Bearer pat_<uuid>_<secret>`) hash secrets with SHA-256 and compare digests in constant time (`subtle::ConstantTimeEq`). When an `Authorization` header is present, session cookies are ignored so a malformed or revoked bearer token never silently succeeds via ambient browser state.
- `/api/tokens` management endpoints require `SessionUser` (browser session only), preventing a leaked bearer token from minting replacement tokens.
