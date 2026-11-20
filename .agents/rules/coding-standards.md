---
trigger: always_on
description: TypeScript strictness, maintainable code design, linting, formatting, and production quality rules.
---

# Coding Standards

1. **Strict TypeScript**: Keep `strict: true` and `noUncheckedIndexedAccess: true` enabled across all TS packages. Unexplained `any` types (`@typescript-eslint/no-explicit-any`) are forbidden.
2. **Exact Arithmetic**: Use `@retail-erp/shared-utils` (`decimal.js`) in TypeScript and `Decimal` in Dart for money, unit prices, stock quantities, and conversion factors.
3. **Small Focused Units**: Write small, single-purpose functions with shallow nesting and early returns. Extract shared helpers rather than duplicating business or mapping logic.
4. **Explicit Error Handling**: Map domain errors explicitly to typed application/HTTP exceptions (`ApiErrorEnvelope`). Never swallow errors silently or leak stack traces/SQL details to clients.
5. **No Placeholder Code**: Never ship stubbed, mocked, or TODO-backed implementations inside production paths.
6. **Linting & Formatting**: Run `eslint` and `prettier` checks cleanly before submitting changes. Keep comments concise and explain _why_, not _what_.
