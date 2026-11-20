---
name: api-development
description: Clean Architecture NestJS REST endpoint workflow covering DTO validation, RBAC, UnitOfWork RLS transactions, Repository Pattern, OpenAPI generation, and API tests.
---

# API Development Workflow

Use this skill when creating or modifying REST API endpoints in `apps/api`.

## Steps

1. **Identify the Bounded Module**: Locate the target module under `apps/api/src/modules/<module>/` (`presentation/`, `application/`, `domain/`, `infrastructure/`). Avoid circular dependencies.
2. **Define Endpoint & HTTP Method**: Use `/api/v1/...` (or `/api/v1/portal/...` for Customer Portal routes) with accurate REST verbs (`GET`, `POST`, `PATCH`, `DELETE`) and status codes.
3. **Define Strict DTOs**: Author request and response DTO classes with `class-validator` decorators and `@nestjs/swagger` `@ApiProperty` metadata.
4. **Enforce Validation**: Confirm `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` strips/rejects unknown fields and parses decimal values as validated strings (never floats).
5. **Implement Authentication & Authorization**: Enforce Staff vs Customer Portal JWT audience guards, RBAC permission decorators, and server-side discount/reversal policy checks. Never read `tenant_id` from request headers or payloads.
6. **Implement Application Use Case**: Place business logic in `application/` use cases using `UnitOfWorkPort.runInTenantTransaction(ctx, ...)` and enforce `Idempotency-Key` checks on financial/stock mutations.
7. **Implement Repository Access**: Define repository ports in `domain/` and Prisma implementations in `infrastructure/`. Never access Prisma directly from controllers or domain entities.
8. **Update OpenAPI Contracts**: Export updated OpenAPI 3.1 YAML (`packages/api-contracts/openapi/openapi.v1.yaml`), regenerate TypeScript types, and verify `@retail-erp/api-client`.
9. **Add API & Unit Tests**: Write unit tests for domain rules and Supertest API tests covering happy paths, RBAC denials, validation failures, and idempotency replays.
10. **Verify Error Handling**: Confirm all failures return the uniform `ApiErrorEnvelope` without leaking SQL details or stack traces.
