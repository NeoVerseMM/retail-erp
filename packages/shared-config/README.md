# `@retail-erp/shared-config`

Centralized TypeScript (`5.9.3`) and ESLint (`9.x`) flat configuration presets shared across workspace packages and applications.

- `tsconfig/base.json`: Strict base TypeScript configuration (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`).
- `tsconfig/library.json`: Pure ESM (`nodenext`) library preset without NestJS decorator emission.
- `tsconfig/nestjs.json`: Native ESM (`nodenext`) + decorator metadata preset for NestJS 12.
- `tsconfig/nextjs.json`: Bundler resolution + React JSX preset for Next.js 16.
- `eslint/base.mjs`: Shared ESLint 9 flat config banning unexplained `any`.
