# AGENTS.md

Guidance for AI coding agents working in `robert-crandall/model-arena`.

## Overview

`model-arena` is a self-hosted homelab web application and local `stdio` MCP server built on **`rust-home-server` (`v0.1.0`) + Solid 2.0**.

- **Backend**: `rust-home-server` (`v0.1.0`) library crate (Rust 2024 `1.95+`, Axum `0.8`, SQLx `0.8` PostgreSQL 18, `utoipa` + `utoipa-axum` OpenAPI 3.1, Argon2id sessions + `pat_` personal access tokens, trusted proxy `forward_auth` + Cloudflare Access JWTs, household profiles, per-user IANA timezones, optional file uploads & Web Push, `Idempotency-Key` middleware) plus `model-arena` domain code in `src/arena/` and `src/routes.rs`, and `rust-embed` SPA serving in `src/bin/server.rs`.
- **MCP server**: `model-arena-mcp` (`rmcp` over local `stdio`), talking to the HTTP API using `~/.config/model-arena.json` (`MCP_APP_URL` / `MCP_APP_TOKEN` / `MCP_CF_ACCESS_*` overrides).
- **Frontend**: Solid `2.0` (`solid-js@2.0.0-rc.*`, `@solidjs/web`, `@solidjs/vite-plugin`), Vite `8`, Vitest `5`, Bun `1.3.x`, and `openapi-fetch` + `openapi-typescript`.

## Household Authentication & Security Model

- Core auth, CSRF, session renewal, `pat_` bearer tokens, `forward_auth`, and Cloudflare Access live in the `rust-home-server` crate (`META` in `src/lib.rs` preserves display name, slug `model-arena`, and session cookie `model_arena_session`).
- `APP_ENV=production` requires `FORWARD_AUTH_SECRET` or `CF_ACCESS_*` unless `ALLOW_LOCAL_AUTH=true` is set; in `APP_ENV=development` (or unset), local email + password auth works out of the box.
- `GET /api/users` (in `src/routes.rs`) and MCP `list_users` expose household member IDs and display names (hydrated with `HOUSEHOLD_USERS_FILE` overrides when configured).
- Browser mutations (`/api/...` unsafe methods) are protected by `HttpOnly; SameSite=Lax` cookies plus `Sec-Fetch-Site` / `Origin` CSRF checks in `rust_home_server::auth`.
- Bearer token callers (`Authorization: Bearer pat_<uuid>_<secret>`) bypass cookie fallback completely: if an `Authorization` header is present, cookies are never consulted.

## Single-Source-of-Truth API Contract

1. Add or update Axum handlers and request/response `#[derive(ToSchema)]` structs in `src/routes.rs` (wired into `app::build_openapi_router` alongside `rust_home_server::routes::core_openapi_router`).
2. Run `make spec` to regenerate both `docs/openapi.json` and `web/src/lib/api/schema.d.ts`.
3. Never hand-edit `docs/openapi.json` or `web/src/lib/api/schema.d.ts`. CI's `spec` job runs `make spec` without Postgres or `web/build` and fails on any diff.
4. Keep `#[derive(Embed)]` isolated to `src/bin/server.rs` so `cargo run --bin openapi` never depends on `web/build`.
5. Keep `[profile.release.build-override] debug = 1` in `Cargo.toml` so macOS `ld`/`dyld` links `sqlx-macros` cleanly during `--release` builds without changing the stripped release binaries.
6. **Database migrations**: Keep frozen legacy sequential files (`0001_auth.sql`..`0005_idempotency_keys.sql`) byte-identical in `migrations/` (`LEGACY_SKIP_CORE_MIGRATIONS` in `src/lib.rs` skips the equivalent core migrations `20261122024740` and `20261201074209`). Create all new migrations with `make migration NAME=<snake_case>` so they get UTC timestamp prefixes.

## Solid 2.0 Rules (Do Not Write Solid 1.x or React)

Read `web/node_modules/solid-js/CHEATSHEET.md` whenever touching `web/`. Solid 2.0 differs from Solid 1.x and React in ways that compiler and runtime diagnostics enforce:

1. **Imports & JSX**:
   - `tsconfig.json` must keep `"jsx": "preserve"` and `"jsxImportSource": "@solidjs/web"`.
   - Import `render` and `type JSX` from `"@solidjs/web"`.
   - Import `createSignal`, `createMemo`, `createEffect`, `createStore`, `reconcile`, `createContext`, `useContext`, `Show`, `For`, `Switch`, `Match`, `Loading`, `Errored`, `onSettled`, `flush`, `refresh`, and `isPending` from `"solid-js"`. Subpaths `"solid-js/web"` and `"solid-js/store"` do not exist in Solid 2.0.
2. **Effects & Lifecycle**:
   - `createEffect` always takes **two** arguments: `createEffect(() => compute(), (value) => apply(value))`. Never read reactive signals inside the effect callback (`[STRICT_READ_UNTRACKED]`). Prefer derived functions or `createMemo` over syncing signals in an effect.
   - Use `onSettled(() => { ...; return () => cleanup(); })` for DOM mount and cleanup (`onMount` and `onCleanup` are removed).
3. **Context, Props, and HTML Attributes**:
   - Render context directly as `<AuthContext value={store}>` (`<AuthContext.Provider>` is removed).
   - Never destructure `props` in component parameters (`function Card(props: Props)` -> `props.title`). Pass values, not signal accessors (`<Card title={title()} />`).
   - Conditional classes use `class={["base", { active: isSelected() }]}` (`classList` is removed).
   - Use standard lowercase HTML attribute names (`for`, `class`, `minlength`, `maxlength`, `autocomplete`), not React camelCase (`htmlFor`, `className`, `minLength`, `maxLength`).
4. **Testing Reactivity**:
   - Signal and store writes flush on a microtask. In synchronous Vitest assertions, call `flush()` from `"solid-js"` after dispatching events or updating signals before inspecting the DOM.

## ADHD-Friendly UI & Theme Rules

- **One job per view**: Keep primary screens calm and scannable. Put secondary details, long configuration, and setup controls inside progressive disclosures (`<details>` or drawers) rather than showing everything at once.
- **Semantic theme tokens only**: Define colors in `web/src/themes.css` and reference semantic CSS variables in `web/src/app.css`. Never hardcode hex palettes inside components.
- **Zero-FOUC theme switching**: `web/public/theme.js` owns `window.appTheme` (`system`, `light`, `dark`); UI controls call `window.appTheme` instead of duplicating `localStorage` logic.

## Offline Capabilities & Sync Architecture

- **Build-time Service Worker (`web/vite.config.ts` -> `web/build/sw.js`)**: `web/src/lib/offline/sw-core.ts` is import-free, unit-tested in Vitest, and emitted as a classic script IIFE at `web/build/sw.js` with a content SHA-256 `BUILD_HASH` and per-asset `PRECACHE_INTEGRITY` hashes covering `index.html`, emitted `assets/*`, and every static file in `web/public/`. Navigations and precached assets serve from the active versioned cache (`model-arena-shell-`); `/api/*`, `/healthz`, `/sw.js`, and `/cdn-cgi/*` always bypass the Service Worker. New deploys stage in `waiting` and surface a calm **Reload** button via `OfflineStatusBar`.
- **Offline-aware Auth (`web/src/lib/auth.tsx`)**: Hydrates synchronously from `localStorage` (`model-arena:auth:v1`) so cold-launching an installed PWA offline stays inside `AppShell`. Background revalidation preserves cached identity on `TypeError` or `5xx`, surfaces Cloudflare Access `opaqueredirect` without wiping unsynced changes, clears auth + `read_cache` (preserving `outbox`) on real `401` or user switch, and deletes the user's IndexedDB database on explicit sign-out (prompting for confirmation when unsynced changes exist).
- **IndexedDB Parameterized Read Cache & Ordered Lane Outbox (`web/src/lib/offline/`)**:
  - `AppShell` uses `OfflineReadCache` (`buildCacheKey` + `swr`) for `/api/leaderboard`, `/api/coding-leaderboard` (`{ days, repo }`), and `/api/shadow-leaderboard` (`{ days, repo, track, championSource }`), serving cached leaderboards immediately offline and showing a subtle note only when a never-cached filter combination is requested offline.
  - Personal access token management (mint/revoke) remains online-only with clear offline feedback.
- **Backend `Idempotency-Key` Middleware (`rust_home_server::idempotency`, `migrations/0005_idempotency_keys.sql`)**: Layered inside `security_middleware` via `rust_home_server::routes::finalize_router` on authenticated unsafe `/api/*` routes (excluding `/api/auth/*`, `/api/tokens*`, `/api/push*`, and `POST /api/files`). Caches `2xx` and permanent `4xx` responses for 7 days per `(user_id, key)`, returns `422` on payload mismatch, `503` (`Retry-After: 1`) on concurrent in-flight duplicates, and `409` (`idempotency-outcome: indeterminate`) on timed-out/panicked claims.

## Commands

- `make migration NAME=add_items` - create a new UTC timestamped SQL migration in `migrations/`.
- `make setup` - install frontend dependencies, copy `.env` if absent, and build `web/build` (if behind GitHub CFS, run `cd web && gh cfs -- bun install --frozen-lockfile`).
- `make dev` - start the Rust API server on `:8080` and Vite HMR on `:5173`.
- `make spec` - regenerate `docs/openapi.json` and `web/src/lib/api/schema.d.ts`.
- `make check` - run `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and frontend `tsc --noEmit`.
- `make test` - run Rust unit + integration tests (`TEST_DATABASE_URL` enables Postgres tests) and frontend Vitest tests.
- `make install-mcp` / `make mcp-token` / `make mcp-config` - install `model-arena-mcp` into `~/.local/bin` and configure local `stdio` MCP clients.
