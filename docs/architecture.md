# Architecture

Feature specs live in `docs/features/`; this document covers code structure and module boundaries.

## Overview

Serverless client-side SPA. `index.html` loads `src/app.ts`; Vite bundles to `dist/`. Deployment = static files. QR is generated client-side. The code in `src/` makes one runtime request: before a decode-mode redirect, `trackRedirect` in `analytics.ts` sends the short code to Umami Cloud (`ANALYTICS.ENDPOINT` in `constants.ts`). It is best-effort and never blocks the redirect. `index.html` also loads a stylesheet from jsDelivr.

## Module boundaries (`src/`)

| File | Responsibility | Depends on |
|------|----------------|------------|
| `app.ts` | Entry point. Global error handlers, encode/decode routing, DOM wiring | `urlEncoder`, `validators`, `uiHandlers`, `analytics`, `errorLogger`, `i18n`, `constants` |
| `urlEncoder.ts` | Sqids encode/decode core: `encodeURL` / `decodeURL` / `inspectShortUrl` | `knueSites`, `validators`, `i18n`, `constants`, `sqids` |
| `validators.ts` | Pure input parsing and validation (page mode / encode query / inspection URL) | `constants`, `i18n` |
| `inspectionBatch.ts` | Batch inspection text in, rows and problem-row text out | `urlEncoder`, `i18n` |
| `uiHandlers.ts` | DOM side effects (clipboard copy, QR generation, inspection form) | `inspectionBatch`, `errorLogger`, `i18n`, `qrcode` |
| `analytics.ts` | Best-effort redirect event to Umami Cloud | `constants`, `errorLogger` |
| `i18n.ts` | Current locale (detect, store, switch) and message lookup `t()` with its `MessageKey` type | `constants` |
| `errorLogger.ts` | Structured `console.error` logging: `logError` | — |
| `knueSites.ts` | KNUE board site-name ↔ numeric-ID mapping table | — |
| `constants.ts` | `ERROR_MESSAGES` (`ko`/`en` pairs), `ANALYTICS`, `VALIDATION.KNUE_DOMAIN`, other constants | — |

## Dependency direction

`app.ts` → `uiHandlers` → `inspectionBatch` → `urlEncoder` → `validators` → `i18n` → `constants`.
A module may import any module to its right, never one to its left. `analytics` is imported only by `app.ts`; `knueSites` only by `urlEncoder`.
`constants` / `knueSites` / `errorLogger` are leaves (import no other `src` module).
Pure logic (`urlEncoder`, `validators`) has no DOM/side effects — keeps it testable. Its error messages come from `t()`, so they follow the current locale. DOM access is isolated to `app.ts` / `uiHandlers.ts`, except that `i18n.ts` sets `<html lang>` and stores the locale in `localStorage`.

## Data flow

- **Routing**: raw query string → `parseRoute` → inspect, decode, encode or default mode. `render()` in `app.ts` draws the chosen mode.
- **Encode**: raw query string → `parseEncodeQuery` (parsing and validation order) → `encodeURL` (Sqids) → short code → QR.
- **Decode**: short code → `decodeURL` (length, format, site and expiry checks) → reconstructed `https://www.knue.ac.kr/...` → `render()` in `app.ts` re-checks the `KNUE_DOMAIN` prefix before redirecting.

## Non-obvious constraints

- A decoded URL must start with `VALIDATION.KNUE_DOMAIN` (`https://www.knue.ac.kr/`) before it is redirected — open-redirect guard in `render()` in `app.ts`. See Golden Principles.
- The `knueSites.ts` mapping is a bidirectional stability contract: reassigning an existing numeric ID breaks already-published short URLs. Add only, never reuse.

## Inspection route

`parseRoute` checks `?inspect=1` before the encode and decode modes. `validators.ts` validates
complete short URLs and compares expected originals; `urlEncoder.ts` exposes the
pure `inspectShortUrl` API using the shared decoding core. `inspectionBatch.ts`
parses tab-separated rows, preserves source line numbers, uses one inspection
time for the entire batch, and formats the problem rows as copyable text. `uiHandlers.ts` owns
the inspection form, ephemeral draft/results, safe text rendering, and clipboard
feedback. No inspection path calls analytics or initiates navigation.
