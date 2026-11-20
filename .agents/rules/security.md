---
trigger: always_on
description: Mandatory tenant isolation, authentication, authorization, secret hygiene, and RLS verification rules.
---

# Security Rules

1. **Server-Resolved Tenant Identity**: Never trust `tenant_id` (or `customer_id`) from frontend headers, query strings, or bodies. Derive active tenant membership solely from authenticated JWTs verified against `tenant_memberships` / `customer_users`.
2. **Audience & Surface Isolation**: Separate Staff ERP tokens from Customer Portal tokens (`aud` / `actorType`), and isolate `/api/v1/portal/*` routes with dual `tenant_id` + `customer_id` authorization and RLS enforcement.
3. **RBAC & Sensitive Overrides**: Enforce fine-grained permission checks on all Admin ERP endpoints and verify configurable discount/reversal thresholds server-side.
4. **Credential & Token Hygiene**: Hash passwords with `argon2id`, issue short-lived access tokens (`15m`), rotate refresh tokens with reuse detection, and rate-limit auth endpoints.
5. **Zero Secrets in Git**: Never hardcode passwords, API keys, or JWT secrets in source code, tests, or CI logs. Only `.env.example` placeholder templates may be committed.
6. **Mandatory RLS Verification**: Application code must never connect with a `BYPASSRLS` or table-owner role. Every major feature and migration must include cross-tenant isolation tests executed against PostgreSQL using `retail_erp_app`.
