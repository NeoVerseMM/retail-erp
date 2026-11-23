---
name: frontend-development
description: Workflow for building Next.js 16 Staff Admin ERP Web Portal features using shadcn/ui, Tailwind CSS 4, React Hook Form, Zod 4, TanStack Query 5, and @retail-erp/api-client.
---

# Frontend Development Workflow

Use this skill when building or updating pages, layouts, forms, and components in `apps/web`.

## Steps

1. **Review UI Requirements & Surface Scope**: Confirm whether the feature belongs in `(admin)` (Staff ERP) or `(auth)` (email/password login), and verify layout/route RBAC isolation. (Customer Portal lives on Flutter Mobile per `ADR-0008`.)
2. **Review API Contracts**: Inspect `packages/api-contracts/openapi/openapi.v1.yaml` and `@retail-erp/api-client` types. Never invent undocumented fields or reimplement pricing/stock/loyalty business rules in React.
3. **Build Reusable Components**: Compose accessible shadcn/ui + Tailwind CSS 4 primitives in `src/components/` and slice-specific components in `src/features/`.
4. **Implement Forms & Validation**: Use React Hook Form + `@hookform/resolvers/zod` with Zod 4 syntax (`z.email()`, unified error parameter) and `@retail-erp/shared-utils` string-decimal formatting.
5. **Implement Server State & Loading States**: Wire TanStack Query 5 hooks with explicit skeleton/loading indicators, optimistic-update restraint for financial mutations (use `Idempotency-Key` and await authoritative server state).
6. **Implement Error & Empty States**: Render clear inline/banner messages mapped from `ApiErrorEnvelope` (including `requestId` for support correlation) and meaningful empty states.
7. **Implement Authorization-Aware Navigation**: Filter navigation menus and action buttons by backend-returned user permissions/audience while recognizing backend RBAC guards remain authoritative.
8. **Ensure Responsive & Accessible Design**: Verify keyboard navigation, semantic landmarks, labels, contrast, and clean mobile/tablet POS/admin responsiveness.
9. **Add & Run Tests**: Add Vitest unit/component tests and Playwright E2E tests covering critical flows and surface isolation; verify `typecheck`, `lint`, `test`, and `next build`.

## Product-Design Quality Gate

Before implementation, apply `.agents/skills/human-centered-ui-ux/SKILL.md`. State the primary staff task, urgency, error cost, and screen states before choosing a layout. Reuse semantic ERP patterns—metrics, worklists, tables, forms, inspectors, and recovery states—rather than treating every group as an interchangeable card.

Do not reproduce Dribbble/Figma gallery compositions or use decorative gradients, charts, badges, illustrations, motion, or icon-only critical actions without a user-task reason. Screen changes must make the location, attention-required state, and next safe action understandable at a glance. Inspect the final hierarchy at standard laptop and narrow widths, including keyboard flow and localized/Burmese text stress.
