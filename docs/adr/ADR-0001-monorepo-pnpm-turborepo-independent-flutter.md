# ADR-0001: Monorepo with pnpm Workspaces, Turborepo, and Independent Flutter

**Status:** Accepted  
**Date:** 2026-11-19

## Context

Retail ERP SaaS comprises a NestJS backend (`apps/api`), a unified Next.js frontend (`apps/web`), shared TypeScript packages (`packages/*`), infrastructure definitions, and a Flutter mobile application (`apps/mobile`). Coordinating changes across API contracts, shared money helpers, backend, and web requires fast incremental builds and deterministic dependency locking without forcing Dart/Flutter tooling into JavaScript package managers.

## Decision

1. Adopt a **single GitHub monorepo** (`retail-erp`) managed with **pnpm (`10.34.9`) workspaces** and **Turborepo (`2.11.13`)** for all JS/TS apps and packages (`apps/api`, `apps/web`, `packages/*`).
2. Keep `apps/mobile` **outside** `pnpm-workspace.yaml` and `turbo.json`, managed independently with Flutter/Dart (`pubspec.yaml` / `pubspec.lock`).
3. Configure path-filtered GitHub Actions workflows (`ci-api.yml`, `ci-web.yml`, `ci-mobile.yml`) so backend, web, and mobile build and deploy independently.

## Consequences

- **Positive**: Atomic cross-stack PRs (API + OpenAPI + Web), cached build/typecheck/lint tasks via Turborepo, zero Node/Flutter toolchain friction, independent deployments.
- **Negative**: Requires discipline to keep shared JS packages minimal and ensure OpenAPI contracts stay synchronized with Dart client models.

## Alternatives Considered

- **Separate repositories (polyrepo)**: Rejected due to higher overhead coordinating OpenAPI contracts, shared validation types, and documentation across multiple repos.
- **Melos/custom wrapper inside pnpm**: Rejected to avoid forcing Flutter dependencies into pnpm and introducing unneeded build tooling.
