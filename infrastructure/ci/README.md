# CI Infrastructure (`infrastructure/ci`)

GitHub Actions workflows under `.github/workflows/` run path-filtered verification pipelines:

- `ci-api.yml`: Triggered on `apps/api/**`, `packages/**`, and root workspace config changes. Runs lint, typecheck, unit tests, build, and (from Milestone 1 onward) PostgreSQL RLS integration tests against an ephemeral `postgres:16-alpine` service container.
- `ci-web.yml`: Triggered on `apps/web/**`, `packages/**`, and root workspace config changes. Runs lint, typecheck, unit tests, Next.js production build, and (from Milestone 1 onward) Playwright E2E checks.
- `ci-mobile.yml`: Triggered on `apps/mobile/**`. Safely skips until `apps/mobile/pubspec.yaml` is initialized in the mobile milestone, then executes `dart format`, `flutter analyze`, and `flutter test`.
- `security.yml`: Runs dependency vulnerability audit (`pnpm audit --audit-level=high`), checks that no `.env` files are committed, and scans for accidental hardcoded secrets.
