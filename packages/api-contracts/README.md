# `@retail-erp/api-contracts`

OpenAPI 3.1 contract definitions and generated TypeScript schema definitions for the Retail ERP SaaS REST API (`/api/v1`).

## Workflow

1. NestJS controllers and DTOs expose authoritative OpenAPI 3.1 metadata via `@nestjs/swagger`.
2. In Milestone 1, CI and local scripts export `openapi/openapi.v1.yaml` from the backend and regenerate TypeScript types via:
   ```bash
   pnpm --filter @retail-erp/api-contracts generate:types
   ```
3. Frontend (`apps/web` via `@retail-erp/api-client`) and mobile (`apps/mobile` Dart/Dio models) consume the same contract without duplicating business logic.
