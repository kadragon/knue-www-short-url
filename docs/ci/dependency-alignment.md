# CI Dependency Alignment

**Spec-ID**: `SPEC-CI-DEPS-001`

**Intent**: Keep CI tooling dependencies mutually compatible so that `bun install --frozen-lockfile` succeeds without peer-resolution failures.

**Scope**: Vitest test runner and coverage plugin versions; lockfile consistency for CI environments.

---

## Behaviour (GWT)

- **AC-1**
  ```gherkin
  GIVEN the repository is freshly cloned
  WHEN developers run `bun install --frozen-lockfile`
  THEN installation completes without peer dependency conflicts
  ```

- **AC-2**
  ```gherkin
  GIVEN dependencies are installed
  WHEN `bun run test --run` executes
  THEN Vitest loads with the coverage provider configured using the same major version and all tests pass
  ```

- **AC-3**
  ```gherkin
  GIVEN the coverage plugin is enabled
  WHEN the tooling is upgraded
  THEN the lockfile reflects the compatible versions used by CI runners
  ```

---

## Acceptance Tests

- Dependency install via `bun install --frozen-lockfile` exits with code 0.
- `bun run test --run` exits with code 0 using Vitest + `@vitest/coverage-v8` of the same major version.
- `bun.lock` records the resolved versions used in CI.

---

## Tracing

- Linked Task: `TASK-CI-005`
- Implementation Artifacts: `package.json`, `bun.lock`
