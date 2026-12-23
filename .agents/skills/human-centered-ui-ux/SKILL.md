---
name: human-centered-ui-ux
description: Design or review Retail ERP web and mobile interfaces when a task changes user journeys, information hierarchy, shared components, forms, worklists, dashboards, or responsive behavior.
---

# Human-Centered Retail UX

Build operational software that helps a person complete work accurately and confidently. A polished component library is a means, not the outcome. This skill applies to `apps/web` and `apps/mobile`; preserve platform-native interactions and the approved server-authoritative architecture.

## Design Intent Before UI Code

For every changed screen or flow, establish:

- the primary user, their job to be done, urgency/frequency, and the cost of an error;
- what must be understood at a glance: current location, attention-required state, and next safe action;
- the permissions and authoritative API data that determine the UI; and
- a compact state matrix: loading, empty, partial data, permission denied, error/retry, success, and offline/retry where mobile supports it.

Prefer evidence from the current product, APIs, and user tasks over visual-fashion assumptions. Use external galleries such as Dribbble only to study composition, density, or visual tone—never as a specification or a screen to reproduce. Per `ADR-0023`, the two client platforms maintain separate canonical design systems sharing Duwun Star Royal Indigo (`#2D43D6`), WCAG 2.1 AA contrast, Myanmar Unicode safety (`Noto Sans Myanmar`, `>= 1.55`–`1.6` line height, zero tracking), tabular financial numerals, `>= 48dp` mobile touch floor, and server-authoritative business logic:

- **Web (`apps/web`)**: Governed by **Web-Only Liquid Mist `v3.5.0`** (`docs/design-system/`, `packages/design-tokens` -> `tokens.css`, `apps/web/DESIGN.md`). For an independent Apple HIG-backed review (foundations/principles only), use `.agents/skills/liquid-mist-design-review/SKILL.md`; its findings are advisory and never override Liquid Mist without an explicit, approved update.
- **Mobile (`apps/mobile`)**: Governed by its own independent native Flutter design system (`apps/mobile/DESIGN.md`, starting from clean native Material 3 — decoupled completely from `packages/design-tokens` and Liquid Mist / Liquid Glass). For iOS/iPadOS ergonomics review, consult `.agents/skills/apple-design/SKILL.md` directly as an advisory reference; its findings never override `apps/mobile/DESIGN.md` without evidence.

## Product-Design Rules

1. **Hierarchy earns attention.** Use typography, contrast, grouping, alignment, and whitespace to make the primary task and exceptional state clear. Do not give every element equal visual weight.
2. **Optimize real workflows.** Keep common operational data and next actions visible; use progressive disclosure for uncommon metadata, advanced filters, and destructive actions. Never hide a financial total, stock warning, or blocking error behind decoration.
3. **Reuse semantic patterns.** Start with existing tokens and components. A new component or variant needs a named purpose, usage boundary, and default/focus/disabled/error/responsive behavior; do not add a one-off decorative wrapper.
4. **Design for recovery.** Actions that can fail, repeat, or affect money/stock need clear in-progress, completed, retryable, and blocked states. The server remains the business authority.
5. **Design accessibly and locally.** Preserve keyboard/focus order, semantic labels, non-color status cues, touch-target requirements, exact tabular financial values, Myanmar-safe typography, and meaningful text at narrow widths and 2x scale.

## Anti-Slop Review Gate

Reject or revise UI that contains any of the following without a task-specific reason:

- generic hero copy, decorative charts, stock illustrations, unscoped/decorative gradients or glass surfaces on operational data/ledgers, or animations that do not improve comprehension (on `apps/web`, floating chrome & overlays must follow `docs/adr/ADR-0011-liquid-mist-v3-materials.md` with `<= 2` active blur layers, `<= 16px` blur cap, opaque operational surfaces, and reduced-transparency/high-contrast opaque fallbacks; on `apps/mobile`, avoid Liquid Mist / `BackdropFilter` chrome altogether and follow the standalone native Material 3 baseline in `apps/mobile/DESIGN.md` per `ADR-0023`);
- a grid of visually identical cards when a worklist, summary band, table, or direct action would communicate better;
- sharp `0px` square-cornered controls, excessive nested rounded containers, or wrapping individual form fields inside cards, badges, icon-only critical actions, vague labels, placeholder copy, or arbitrary accent colors;
- client-computed business decisions, hidden error states, or UI affordances that imply authorization the API will deny.

Before completion, inspect the rendered hierarchy at a standard laptop/phone width and narrow width, exercise the keyboard or TalkBack/VoiceOver-relevant path, and capture before/after evidence when the environment supports it. Report the user task improved, states covered, components reused or added, and verification actually executed.
