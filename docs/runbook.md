# Runbook

Runtime: Bun. Build: Vite. Test: Vitest. No server — the build output is static files.

## Commands

| Task | Command |
|------|---------|
| Install | `bun install --frozen-lockfile` |
| Dev server | `bun run dev` (Vite) |
| Test | `bun run test --run` |
| Test + coverage | `bun run test -- --coverage` |
| Lint | `bun run lint` (`eslint src test`) |
| Format | `bun run format` (Prettier write) · `bun run format:check` to verify (non-mutating gate) |
| Build | `bun run build` → `dist/` |
| Dependency audit | `bun audit --audit-level=moderate` |

## Gates

- **pre-commit** (`lefthook.yml`) runs lint, format-check, typecheck and tests with coverage in parallel. Lint and format-check apply to staged TypeScript or JavaScript changes. Any failure, including coverage below the thresholds in `vite.config.ts`, blocks the commit.
- **CI** (`.github/workflows/ci.yml`, on push/PR to `main`/`develop`) runs the non-blocking audit, lint, `bun run format:check`, typecheck, tests with coverage and the build. Coverage thresholds in `vite.config.ts` fail the run if unmet.

## Failure modes

- **Lockfile drift** — `bun.lock` is the only lockfile; do not commit a `package-lock.json`. After a `package.json` change, run `bun install` and commit `bun.lock` with it, or `--frozen-lockfile` installs fail. `docs/ci/dependency-alignment.md` (`SPEC-CI-DEPS-001`) covers keeping Vitest/coverage versions aligned.
- **Coverage gate fails** — add tests for the new branch/function; do not lower the thresholds in `vite.config.ts` to pass.
## Deploy

Production serves the app at `www.knue.ac.kr/s/` (KNUE web server), so short URLs read `www.knue.ac.kr/s/?<code>`. That path is hosted by KNUE, not GitHub Pages.

- **Build artifact (automated)** — CI (`quality-checks` job) builds and uploads `dist` as the `dist-build` artifact on every push/PR to `main`/`develop`. `vite.config.ts` sets `base: "./"` so the artifact is path-portable — the same `dist` works under `/s/` (or any subpath) without asset 404s.
- **Publish (manual)** — download the `dist-build` artifact from the CI run and copy its contents into the KNUE server's `/s/` directory. No automated `/s/` deploy (the target host is outside this repo's control).

## Scratchpad convention

Intermediate agent artifacts live in the session scratchpad directory (path given in the system prompt), named `{phase:02d}_{agent}_{artifact}.{ext}`. Ephemeral — gone at session end, no cross-session resume.
