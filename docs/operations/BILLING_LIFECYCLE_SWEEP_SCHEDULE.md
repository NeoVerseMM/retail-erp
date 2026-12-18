# Billing Lifecycle Sweep — Scheduled Execution (DEV / UAT)

The subscription lifecycle sweep (trial/active expiry → past due → grace → suspended) runs on a
schedule via GitHub Actions. Vercel Cron only fires on **Production** deployments, so it cannot
drive DEV or UAT previews.

## Components

| Piece | Location |
|---|---|
| Endpoint | `POST /api/v1/internal/billing/lifecycle-sweep` (public route, bearer token only) |
| Auth | `Authorization: Bearer <BILLING_SWEEP_TOKEN>` — compared with SHA-256 + `timingSafeEqual` |
| Disabled state | Returns `404` when `BILLING_SWEEP_TOKEN` is unset or shorter than 32 characters; `401` when the bearer is wrong |
| Workflow | `.github/workflows/billing-lifecycle-sweep.yml` (daily 18:30 UTC = 01:00 Myanmar; manual `workflow_dispatch`) |
| Audit | Sweep audit rows carry `trigger: "SCHEDULED"` (manual console runs use `"MANUAL"`) |

## One-time setup per environment

1. Generate a token: `openssl rand -hex 32` (keep it out of chat logs and git).
2. **Vercel** → `retail-erp-backend` → Environment Variables → add `BILLING_SWEEP_TOKEN`
   (Sensitive) scoped to **Preview**, branch `dev` (DEV) or `uat` (UAT). Redeploy the branch.
3. **GitHub** → repo Settings → Secrets and variables → Actions → add
   `BILLING_SWEEP_TOKEN_DEV` / `BILLING_SWEEP_TOKEN_UAT` with the same values.
4. Optional repo variables `BILLING_SWEEP_API_URL_DEV` / `BILLING_SWEEP_API_URL_UAT` override the
   default `https://retail-erp-backend-git-{dev,uat}-aungheinhtets-projects.vercel.app`.
5. Run **Actions → Billing lifecycle sweep → Run workflow** with `dry_run = true` first.

A missing token only produces a warning for that environment (job still succeeds), so enable
environments one at a time.

## Safety

- `dry_run` defaults to `true` for manual runs; the daily cron performs the real sweep.
- The sweep only applies transitions that are currently due, so a repeat run on the same day finds nothing new to change.
- The Production workflow (`cd-production.yml`) is not involved.
