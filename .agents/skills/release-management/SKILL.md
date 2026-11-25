---
name: release-management
description: Pre-release and deployment verification checklist covering test evidence, Prisma migrations, environment config, security gates, release notes, and explicit human approval.
---

# Release Management Workflow

Use this skill when preparing UAT or Production releases across API, Web, Database, or Mobile.

> **Hard Rule**: Never execute production deployments or claim a release succeeded without verified post-deployment health checks and explicit Project Owner approval. Always distinguish **Local DB tests**, **Deployed UAT acceptance**, **Production approval**, and **Post-deployment Production smoke tests** — never label local tests as Production deployment verification.

## Steps

1. **Inspect Release Diff**: Review all commits, PRs, and ADRs included since the previous release tag.
2. **Verify CI & Security Suites**: Confirm `ci-api.yml`, `ci-web.yml`, `ci-mobile.yml` (when mobile changed), Playwright E2E, and `security.yml` passed cleanly on the release commit.
3. **Verify Tenant Isolation & RLS**: Confirm PostgreSQL cross-tenant and Customer Portal isolation integration tests passed using `retail_erp_app` (`NOBYPASSRLS`).
4. **Verify UAT Acceptance**: Confirm the deployed UAT environment (`duwunstar_platform_uat` + `duwunstaruat`) passed stakeholder UAT acceptance without unresolved defects.
5. **Verify Database Migrations & Coordinated Backups**: Inspect every pending Prisma SQL migration in `apps/api/prisma/platform/migrations/` and `apps/api/prisma/business/migrations/` for lock impact, RLS coverage, composite FKs, and absence of unapproved destructive drops. Confirm coordinated backup/snapshot readiness across `duwunstar_platform` and `duwunstar` (plus any per-shop Business DBs) and verify an isolated restore rehearsal has been evidenced before cutover.
6. **Verify Environment Variables & Secrets**: Cross-check `.env.uat.example` / `.env.production.example` against the target environment secrets manager (`PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_<KEY>` use `retail_erp_app` `NOBYPASSRLS`; `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` use `retail_erp_migrator`). Confirm zero dev/UAT pointers, zero hardcoded dev fallback secrets (`DevAdmin#2026!`, `246810`, `JBSWY3DPEHPK3PXP`, `dev-only-*`), and `SEED_PROFILE=prod` + `NODE_ENV=production` separation.
7. **Verify Build Artifacts**: Confirm clean Docker builds (`api.Dockerfile`, `web.Dockerfile`), OpenAPI contract parity (`openapi.v1.yaml`), and mobile signed build artifacts (if applicable).
8. **Prepare Release Notes**: Summarize features, migrations, env var changes, coordinated Platform + Business DB rollback/recovery procedure, and any pending operator credential rotation actions.
9. **Request Production Deployment Approval**: Present the verification checklist to the Project Owner and wait for explicit human approval before triggering production migration or deploy jobs.
10. **Verify Post-Deployment Production Health & Smoke Tests**: After approved rollout, confirm `/api/v1/health` (`200`), `/api/v1/health/ready` (`200`), Web `/login` (`200`), staff login (`Domain Code + Email + Password`), essential POS / inventory / purchasing smoke checks, error-rate logs, and migration status report healthy before declaring completion.
