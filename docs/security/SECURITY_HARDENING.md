# Security Hardening & Multi-Tenant Defense-in-Depth

- **Applies To**: `apps/api`, `apps/web`, `apps/mobile`, `packages/*`, `infrastructure/*`, and `.github/workflows/*`
- **Related Documents**: [SECURITY_DESIGN.md](./SECURITY_DESIGN.md) · [MULTI_TENANT_DESIGN.md](../architecture/MULTI_TENANT_DESIGN.md) · [SYSTEM_QUALITY_AUDIT.md](../quality/SYSTEM_QUALITY_AUDIT.md)

---

## 1. Preserved Core Security Invariants

1. **Physical Database Split & Mandatory PostgreSQL RLS (`ADR-0012`)**: Separate Platform DB (`platform`) and per-shop Business DBs (`business`) routed exclusively via server-resolved `platform.tenant_databases.db_key` (`DB_KEY_PATTERN`). All 68 Business tables enforce `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` under the `NOBYPASSRLS` runtime role (`retail_erp_app`).
2. **Strict Token Audience & Surface Separation (`ADR-0008` / `ADR-0013`)**: `HS256` + `issuer: "retail-erp-api"` pinned verification across isolated `retail-erp:staff`, `retail-erp:portal`, and `retail-erp:platform` audiences. Client-supplied tenant or customer headers are never trusted.
3. **Zero Unsafe Raw SQL & Strict Upload Validation**: Zero `$queryRawUnsafe`/`$executeRawUnsafe` calls; S3 presigned uploads enforce size/MIME policies plus server-side magic-byte inspection (with automatic deletion of rejected staging blobs in `AttachmentsService.confirmUpload`); spreadsheet imports enforce ZIP-bomb limits, XML entity rejection, and CSV/Excel formula neutralization.

---

## 2. Backend Authorization, Session & Cryptographic Hardening (`apps/api`)

### 2.1 Per-Branch Multi-Role RBAC Enforcement (`AUD-P0-01` & `AUD-P2-02`)

- **Branch-Scoped Permission Matrices**: [prisma-auth.repository.ts](../../apps/api/src/modules/auth/infrastructure/prisma-auth.repository.ts) (`resolveStaffAuthorization`) and [auth-session-verifier.adapter.ts](../../apps/api/src/modules/auth/infrastructure/auth-session-verifier.adapter.ts) compute `tenantWidePermissions` (`branchId === null` assignments) and `branchPermissions` (`Record<branchId, readonly string[]>`), ensuring non-owner staff with `0` role assignments receive `allowedBranchIds: []` (fail-closed) rather than unrestricted `undefined`.
- **Automatic Route-Permission Branch Narrowing**: [permission.guard.ts](../../apps/api/src/common/presentation/guards/permission.guard.ts) attaches `activeRoutePermissions` onto the per-request principal, and [branch-scope.ts](../../apps/api/src/common/domain/branch-scope.ts) (`assertBranchAccess`, `resolveScopedBranchFilter`, `hasBranchPermission`) verifies that required permissions are held either tenant-wide or on the specific target `branchId` — preventing horizontal escalation when a staff member holds `Manager` on Branch A and `Cashier` on Branch B (including manager self-approvals in `ApprovalsFacade`).
- **Secondary Branch Boundaries**: Changing `branch.isDefault` (`BranchesService.updateBranch`) requires unrestricted tenant scope; `AttachmentsService.getDownloadUrl` verifies branch access on linked `Expense`/`Invoice` records (and uploader ownership on unlinked uploads) for branch-restricted staff.

### 2.2 `POS_PIN` Shared-Counter Session Confinement (`AUD-P2-01`)

- **Backend**: `POS_PIN` sessions clamp permissions to `POS_PIN_ALLOWED_PERMISSION_SET` intersected with permissions valid on `terminal.branchId`, and `UsersService.updateMyProfile`, `changeMyPassword`, and `revokeAllSessions` enforce `assertPasswordSession(principal)` (`403 PASSWORD_SESSION_REQUIRED`) alongside MFA and PIN management endpoints.
- **Web**: [erp-navigation.ts](../../apps/web/src/components/erp-shell/erp-navigation.ts) and [(admin)/layout.tsx](../../apps/web/src/app/%28admin%29/layout.tsx) block `POS_PIN` sessions from back-office routes (`/admin/branches`, `/admin/users`, `/admin/roles`, `/admin/imports`, `/admin/settings`, `/admin/profile`, `/admin/audit-logs`, `/admin/design-system`), redirecting immediately to `/admin/pos` or `/counter`.

### 2.3 Distributed Rate Limiting, Verified-`sub` Tracking & Progressive Lockout (`AUD-P1-01`, `AUD-P1-02`, `AUD-P2-03`)

- **Persistent Distributed Redis Store**: [redis-rate-limit.store.ts](../../apps/api/src/common/infrastructure/security/redis-rate-limit.store.ts) executes atomic Lua window counters over a persistent TCP/TLS connection, emitting rate-limited warnings and `redisRateLimitFallbacks` metrics if Redis is unreachable. `/api/v1/health` and `/api/v1/health/ready` are exempted from `IdentityThrottlerGuard`.
- **Tamper-Resistant Identity Buckets**: [identity-throttler.guard.ts](../../apps/api/src/common/presentation/guards/identity-throttler.guard.ts) verifies the HS256 signature of bearer tokens (`extractVerifiedJwtSub`) so rotating access tokens via `/auth/refresh` cannot reset self-security rate limits, and enforces per-identity throttles across login, PIN, MFA (`enroll`/`confirm`/`disable`), `revoke-all-sessions`, `accept-invitation`, `portal-access`, `users` creation/PIN updates, and refresh-token rotation (`/auth/refresh`, `/auth/portal/refresh`).
- **Progressive Lockout & Timing Parity**: [user-lockout.util.ts](../../apps/api/src/common/infrastructure/security/user-lockout.util.ts) escalates lockouts across tiers (`>= 5` failures -> `15m`, `>= 10` -> `60m`, `>= 15` -> `24h`, resetting only on successful authentication or admin unlock) including `confirmMyMfa`, while dummy Argon2 verifications equalize response timing across missing/locked/inactive accounts and PIN overrides.

### 2.4 Immediate Token Revocation & TOTP HKDF-SHA256 v2 (`AUD-P2-04`, `AUD-P3-02`)

- **Customer Passcode Fingerprint (`ph`)**: `CUSTOMER` JWTs embed a non-reversible `ph` fingerprint of `passcodeHash`; rotating a customer passcode + calling `invalidateCustomer` immediately rejects pre-rotation `15m` access tokens (`401 SESSION_REVOKED`).
- **Refresh-Token Reuse Escalation**: Detecting replay of an already-rotated refresh token (`replaced_by_id !== null`) revokes the token family, bumps `user.tokenVersion`, invalidates `AuthSessionVerifierAdapter`, logs `SECURITY_REFRESH_TOKEN_REUSE`, and increments `refreshTokenReuses` metrics (while explicit non-rotated `logout` revocations return `401 INVALID_REFRESH_TOKEN` without disrupting active sibling sessions after password rotation).
- **MFA Secret Encryption (`v2:`) & Cookie Strictness**: [totp-mfa.service.ts](../../apps/api/src/common/infrastructure/security/totp-mfa.service.ts) encrypts new TOTP secrets with HKDF-SHA256 (`aes-256-gcm`, 16-byte random salt, 12-byte IV) while maintaining backward-compatible `"v1:"` decryption. `COOKIE_SECURE=false` is rejected across `production`, `staging`, and `uat` ([env.validation.ts](../../apps/api/src/common/infrastructure/config/env.validation.ts)).

---

## 3. Web, Mobile & CI/CD Security Controls

### 3.1 Next.js Staff Web Portal (`apps/web`)

- **Cross-Tenant Session & Storage Isolation**: [auth-provider.tsx](../../apps/web/src/providers/auth-provider.tsx) cancels in-flight queries and clears TanStack Query cache on every logout, expiry, rotation, or cross-tab identity change (`BroadcastChannel("retail-erp:auth-sync")`); `erp-shell.tsx` verifies `shopProfile.tenantId === session.tenant.id`; `isBoundTerminalForTenant` ([pos-terminal-storage.ts](../../apps/web/src/lib/pos-terminal-storage.ts)) prevents Tenant A's bound counter terminal from appearing in Tenant B.
- **CSP, Redirect & Download Guards**: [proxy.ts](../../apps/web/src/proxy.ts) removes wildcard `https:` from `img-src` (restricting to `'self' data: blob:` + configured API/storage origins); `resolveSafeAdminRedirect` normalizes URL dot-segments (`/admin/../../counter` rejected); `isSafeDownloadUrl` blocks unsafe protocols (`javascript:`, `data:`, `file:`, `//`) before `window.open`.

### 3.2 Flutter Customer Mobile App (`apps/mobile`)

- **Logout Log Wipe & Release Diagnostics Scoping**: `logout()` and `handleSessionExpired()` clear `AppLogger`, reset `networkConnectivityProvider`, and invalidate `portalInvoiceFilterProvider`. In `kReleaseMode`, `developer.log` and verbose URL logging are disabled, `_logDioFailure` records only `{ statusCode, code, requestId }`, `DiagnosticsSheet` exposes only safe Support Summary metadata (`appVersion`, `tenantCode`, `latestRequestId`), and `ServerUrlController.testConnection` ignores custom candidate URLs.
- **OS Task-Switcher Privacy & Keychain Protection**: Android `MainActivity.kt` sets `FLAG_SECURE` in non-debuggable builds; iOS `AppDelegate.swift` (`UIVisualEffectView`) and `AppLifecyclePrivacyVeil` (`app.dart`) mask app-switcher snapshots on `inactive`/`hidden`/`paused` transitions; `SecureTokenStorage` uses `KeychainAccessibility.unlocked_this_device`.

### 3.3 Supply Chain, Dependency & CI/CD Hardening

- **Zero Known Dependency Vulnerabilities**: `package.json` `pnpm.overrides` enforces `cross-spawn >= 7.1.1` and `minimatch >= 11.0.10` (`pnpm audit` reports `0` vulnerabilities).
- **Environment-Scoped `VERCEL_TOKEN` & Immutable Action SHAs**: `deploy-api-production` and `deploy-web-production` in [cd-production.yml](../../.github/workflows/cd-production.yml) bind to `environment: production` with a mandatory pre-migration audit/unit gate; `vercel build` runs with zero `VERCEL_TOKEN` in `env:` across both preview and production workflows; all `31` GitHub Action `uses:` directives across `.github/workflows/*.yml` are pinned to verified 40-char commit SHAs with `persist-credentials: false`; `docker-compose.dev.yml` binds local services strictly to `127.0.0.1`.
