---
trigger: model_decision
description: Apply when designing, implementing, modifying, or documenting NestJS REST endpoints, DTOs, OpenAPI contracts, or typed clients.
---

# API Design Rules

1. **Versioned REST Endpoints**: Prefix all API routes with `/api/v1`. Isolate Customer Portal routes under `/api/v1/portal/*`.
2. **OpenAPI 3.1 Single Source of Truth**: Annotate every controller, DTO, query param, and error response with `@nestjs/swagger` decorators and regenerate `@retail-erp/api-contracts`.
3. **Strict DTO Validation**: Enforce `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Reject unknown fields with `400 Bad Request`.
4. **Consistent Responses**: Return uniform pagination envelopes (`data`, `meta`) for collections and uniform `ApiErrorEnvelope` (`statusCode`, `code`, `message`, `requestId`, `timestamp`, `path`, `details`) for failures.
5. **Pagination, Filtering & Sorting**: Cap list `limit` (default `20`, max `100`), support explicit allowlisted sort fields (`sortBy`, `sortOrder`), and validate filter params strictly.
6. **Idempotency & Status Codes**: Require `Idempotency-Key` on POS sale checkout, invoice finalization, payment recording, return reversal, and bulk imports. Use accurate HTTP codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`).
