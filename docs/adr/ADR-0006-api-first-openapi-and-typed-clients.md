# ADR-0006: API-First Development with OpenAPI 3.1 & Generated Typed Clients

**Status:** Accepted  
**Date:** 2026-11-19

## Context

Three distinct client surfaces — Web Admin ERP (`apps/web/(admin)`), Web Customer Portal (`apps/web/(portal)`), and native Flutter Mobile (`apps/mobile`) — consume the same NestJS backend. Hand-maintained DTO types drift silently across teams and agents.

## Decision

1. NestJS controllers and `class-validator` / `@nestjs/swagger` DTOs serve as the authoritative contract generator for OpenAPI 3.1 (`packages/api-contracts/openapi/openapi.v1.yaml`).
2. Generate TypeScript types via `openapi-typescript` inside `@retail-erp/api-contracts` and expose a typed `openapi-fetch` client in `@retail-erp/api-client`.
3. Synchronize Flutter/Dart `Freezed` models against the exact same `/api/v1` OpenAPI specification without duplicating business logic on clients.

## Consequences

- **Positive**: Compile-time breakage detection in `apps/web` when API DTOs change; single source of truth across Web and Mobile; clear boundary for parallel Frontend/Backend/Mobile subagent delegation.
- **Negative**: API updates require regenerating OpenAPI specs and contracts as part of the PR workflow.

## Alternatives Considered

- **tRPC**: Rejected because Flutter (Dart) needs standard REST/OpenAPI interoperability rather than TypeScript-only RPC.
- **GraphQL**: Rejected in favor of simpler HTTP caching, clear REST resource semantics, and NestJS OpenAPI tooling.
