# `@retail-erp/api-client`

Strongly typed REST API client built on `openapi-fetch` and `@retail-erp/api-contracts`.

- Attaches bearer tokens when provided and assigns correlation `x-request-id` headers.
- Never sends untrusted `X-Tenant-Id` headers — tenant identity is resolved strictly server-side.
