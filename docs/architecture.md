# Architecture

Feature specs live in `docs/features/`; this document covers code structure and module boundaries.

## Overview

Serverless client-side SPA. `index.html` loads `src/app.ts`; Vite bundles to `dist/`. Deployment = static files. No runtime network calls (QR is generated client-side).

## Module boundaries (`src/`)

| File | Responsibility | Depends on |
|------|----------------|------------|
| `app.ts` | Entry point. Global error handlers, encode/decode routing, DOM wiring | everything below |
| `urlEncoder.ts` | Sqids encode/decode core: `encodeURL` / `decodeURL` | `knueSites`, `constants`, `validators` |
| `validators.ts` | Pure input parsing and validation (encode query / code / inspection URL) | `constants` |
| `inspectionBatch.ts` | Batch inspection text in, rows and problem-row text out | `urlEncoder`, `i18n` |
| `uiHandlers.ts` | DOM side effects (clipboard copy, QR generation, inspection form) | `inspectionBatch`, `constants`, `errorLogger`, `i18n`, `qrcode` |
| `knueSites.ts` | KNUE board site-name ↔ numeric-ID mapping table | — |
| `constants.ts` | Error messages, `VALIDATION.KNUE_DOMAIN`, other constants | — |

## Dependency direction

`app.ts` → (`urlEncoder`, `validators`, `uiHandlers`) → (`constants`, `knueSites`).
No reverse imports. `constants` / `knueSites` are leaves (import no other `src` module).
Pure logic (`urlEncoder`, `validators`) has no DOM/side effects — keeps it testable. DOM access is isolated to `app.ts` / `uiHandlers.ts`.

## Data flow

- **Encode**: raw query string → `parseEncodeQuery` (parsing and validation order) → `encodeURL` (Sqids) → short code → QR.
- **Decode**: short code → `validateDecodeCode` → `decodeURL` → reconstructed `https://www.knue.ac.kr/...` → `render()` in `app.ts` re-checks the `KNUE_DOMAIN` prefix before redirecting.

## Non-obvious constraints

- A decoded URL must start with `VALIDATION.KNUE_DOMAIN` (`https://www.knue.ac.kr/`) before it is redirected — open-redirect guard in `render()` in `app.ts`. See Golden Principles.
- The `knueSites.ts` mapping is a bidirectional stability contract: reassigning an existing numeric ID breaks already-published short URLs. Add only, never reuse.

## Inspection route

`?inspect=1` is handled before encode/decode routing. `validators.ts` validates
complete short URLs and compares expected originals; `urlEncoder.ts` exposes the
pure `inspectShortUrl` API using the shared decoding core. `inspectionBatch.ts`
parses tab-separated rows, preserves source line numbers, uses one inspection
time for the entire batch, and formats the problem rows as copyable text. `uiHandlers.ts` owns
the inspection form, ephemeral draft/results, safe text rendering, and clipboard
feedback. No inspection path calls analytics or initiates navigation.
