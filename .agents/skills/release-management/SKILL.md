---
name: release-management
description: Pre-release and deployment verification checklist covering test evidence, Prisma migrations, environment config, security gates, release notes, and explicit human approval.
---

# Release Management Workflow

Use this skill when preparing staging or production releases across API, Web, Database, or Mobile.

> **Hard Rule**: Never execute production deployments or claim a release succeeded without verified post-deployment health checks and explicit Project Owner approval.

## Steps

1. **Inspect Release Diff**: Review all commits, PRs, and ADRs included since the previous release tag.
2. **Verify Test Suites**: Confirm `ci-api.yml`, `ci-web.yml`, `ci-mobile.yml` (when initialized), Playwright E2E, and cross-tenant isolation tests passed cleanly on the release commit.
3. **Verify Database Migrations**: Inspect every pending Prisma SQL migration for lock impact, RLS coverage, composite FKs, and absence of unapproved destructive drops. Confirm pre-migration snapshot/backup exists.
4. **Verify Environment Variables & Secrets**: Cross-check `.env.example` against target environment secrets manager (`DATABASE_URL` uses `retail_erp_app` `NOBYPASSRLS`; `DIRECT_DATABASE_URL` uses `retail_erp_migrator`). Confirm zero dev/staging pointers in prod configs.
5. **Verify Build Artifacts**: Confirm clean Docker builds (`api.Dockerfile`, `web.Dockerfile`), OpenAPI contract parity, and mobile signed build artifacts (if applicable).
6. **Review Security Findings**: Confirm `security.yml` dependency audit and `security-reviewer` checks show zero open `Critical` or `High` issues.
7. **Prepare Release Notes**: Summarize features, migrations, env var changes, and rollback procedure.
8. **Request Deployment Approval**: Present the verification checklist to the Project Owner and wait for explicit approval before triggering production migration or deploy jobs.
9. **Verify Post-Deployment Health**: After approved rollout, confirm `/api/v1/health`, web root/auth routes, error-rate logs, and migration status report healthy before declaring completion.
