# ADR-0007: Verified Technology Versions, Native ESM, and Prisma 7 Driver Adapter

**Status:** Accepted  
**Date:** 2026-11-19

## Context

Package ecosystems evolve rapidly; selecting unverified `latest` tags can pull Release Candidate tools (e.g., `prisma@8.0.0-rc.34`) or incompatible compiler majors (e.g., `typescript@7.0.2`, which breaks `@nestjs/swagger@12.1.2` `^5.5 || ^6` and `openapi-typescript@7.13.0` `^5.x` peer dependencies).

## Decision

Pin verified, mutually compatible stable versions observed against npm and pub.dev:

1. **Tooling & Languages**: Node.js `>=22.12` (`22.20.0`), `pnpm@10.34.9` (lockfile v9.0, full Turborepo `2.11.13` lockfile-aware hashing), `typescript@5.9.3`, `eslint@9.39.5` + `typescript-eslint@8.73.0`, `prettier@3.10.1`.
2. **Backend**: NestJS `12.5.1` (`"type": "module"` native ESM with `nodenext` resolution, `nest build` via `tsconfig.build.json`, `experimentalDecorators: true`, `emitDecoratorMetadata: true`), `@nestjs/swagger@12.1.2` (OpenAPI 3.1.0), `vitest@5.1.1` + `unplugin-swc@2.0.0` + `@swc/core@1.16.22`.
3. **Database ORM**: **Prisma `7.10.1`** (`prisma`, `@prisma/client`) configured via `apps/api/prisma.config.ts` (explicit `dotenv/config`, `DIRECT_DATABASE_URL`, and `SHADOW_DATABASE_URL`), native ESM `prisma-client` generator (`importFileExtension = "js"`), and `@prisma/adapter-pg@7.10.1` + `pg@8.23.1` (avoiding `prisma@8.0.0-rc.34`).
4. **Web**: Next.js `16.4.6`, React `19.3.1`, Tailwind CSS `4.3.5`, TanStack Query `5.108.1`, React Hook Form `7.92.0`, Zod `4.6.7`, Playwright `1.65.1`.
5. **Mobile**: Flutter `3.47.5`, Dart `3.13.4`, `flutter_riverpod: ^3.5.0`, `go_router: ^18.1.4`, `dio: ^5.11.1`, `freezed: ^4.0.1`.

## Consequences

- **Positive**: Zero peer-dependency conflicts, reproducible installs via committed lockfiles (`pnpm-lock.yaml`, `pubspec.lock`), full NestJS Swagger AST reflection + Vitest DI metadata emission under Node ESM, and avoidance of unstable RC releases in production paths.
- **Negative**: Adopting TypeScript `7.x` or Prisma `8.x` will wait until GA release and full peer compatibility across `@nestjs/swagger` and `openapi-typescript`.

## Alternatives Considered

- **Using unpinned `latest` tags or `prisma-client-js`**: Rejected after registry inspection and Prisma 7 ESM compatibility review showed `prisma-client` (`importFileExtension = "js"`) avoids Node `nodenext` ESM resolution issues and `typescript@7.0.2` / `prisma@8.0.0-rc.34` break peer compatibility.
