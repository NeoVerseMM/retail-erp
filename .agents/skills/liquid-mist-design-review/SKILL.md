---
name: liquid-mist-design-review
description: Independent Duwun Star Web UI/UX design review that uses the vendored Apple Design Skill (Apple HIG) as an advisory foundations reviewer while keeping Web-Only Liquid Mist v3.5.0 canonical. Use before major apps/web UI implementation or redesign, for Web UI code reviews, accessibility/motion/interaction audits, and Liquid Mist v3.5.0 compliance audits of apps/web (ADR-0023).
---

# Liquid Mist Design Review — Web Only (Apple HIG Advisory)

Duwun Star Web (`apps/web`) gains an independent reviewer grounded in Apple's Human Interface
Guidelines (principles and foundations only) without losing its identity. The vendored
[`apple-design`](../apple-design/SKILL.md) skill supplies the HIG knowledge and the What → Why → Fix
method; **Web-Only Liquid Mist `v3.5.0` stays the canonical design system for `apps/web`**
([ADR-0020](../../../docs/adr/ADR-0020-apple-hig-advisory-design-review.md),
[ADR-0023](../../../docs/adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md)).

> **Platform Scope (`ADR-0023`)**: This skill applies **strictly to `apps/web`** (and Web-only
> `packages/design-tokens`). **`apps/mobile` (Flutter iOS & Android)** owns its own independent
> mobile design system in [`apps/mobile/DESIGN.md`](../../../apps/mobile/DESIGN.md) (decoupled from
> Liquid Mist and `packages/design-tokens`), and uses [`../apple-design/SKILL.md`](../apple-design/SKILL.md)
> directly as an iOS/iPadOS advisory reference alongside [`human-centered-ui-ux`](../human-centered-ui-ux/SKILL.md).

This skill complements, and does not replace, [`human-centered-ui-ux`](../human-centered-ui-ux/SKILL.md)
(design intent and anti-slop gate) and [`frontend-development`](../frontend-development/SKILL.md).

## 1. Authority Boundaries (`apps/web`)

| Web Liquid Mist `v3.5.0` is authoritative for                                                          | Apple Design Skill is authoritative for (advisory) |
| :----------------------------------------------------------------------------------------------------- | :------------------------------------------------- |
| Brand identity and the 5 foundation swatches / semantic colors                                         | Independent design review                          |
| Web design tokens (`packages/design-tokens/src/tokens.ts` -> `tokens.css`)                             | Apple HIG foundations & principles reference       |
| Typography system (`Noto Sans` + `Noto Sans Myanmar`, 15 `.erp-type-*` roles)                          | Accessibility review                               |
| Web component architecture (`ui/*`, `erp-ui/*`, `erp-shell/*`, `liquid-glass/*`)                       | General interaction principles                     |
| Global Rounded Geometry radius (`--radius-*`) and spacing (`--space-*`)                                | Layout and typography critique                     |
| Scoped Web Liquid Mist materials & `--lg-*` optical rules (`ADR-0011`, `<= 2` blur regions, `<= 16px`) | Motion and feedback review                         |
| `StatusBadge` semantics (`STATUS_REGISTRY`) & 4-color `--icon-signal-*`                                | Design craftsmanship recommendations               |
| Web motion tokens (`--motion-*`, `--lg-*`, `--ease-*`) & reduced motion                                |                                                    |
| Staff Web ERP UX decisions (`ADR-0008/0009/0013/0016/0019/0023`)                                       |                                                    |

Canonical Web Liquid Mist sources: [DESIGN_SYSTEM.md](../../../docs/design-system/DESIGN_SYSTEM.md),
[TOKENS.md](../../../docs/design-system/TOKENS.md), [COMPONENTS.md](../../../docs/design-system/COMPONENTS.md),
[MOTION.md](../../../docs/design-system/MOTION.md), [apps/web/DESIGN.md](../../../apps/web/DESIGN.md),
and ADRs [0010](../../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md),
[0011](../../../docs/adr/ADR-0011-liquid-mist-v3-materials.md),
[0016](../../../docs/adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md),
[0019](../../../docs/adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md),
[0020](../../../docs/adr/ADR-0020-apple-hig-advisory-design-review.md), and
[0023](../../../docs/adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md).

## 2. Conflict Resolution (mandatory)

When an Apple HIG recommendation conflicts with Web Liquid Mist `v3.5.0`:

1. **Identify** the conflict: the HIG citation (`file.md › Heading`) and the Liquid Mist source it contradicts.
2. **Explain** the reasoning and context (browser viewport, staff workflow, why each side says what it says).
3. **Prefer Liquid Mist** unless there is a _demonstrated_ accessibility, usability, or security
   issue — with evidence (contrast numbers, failing test, reproducible path).
4. **Propose an explicit Liquid Mist update** when change is justified: affected token/component,
   before/after values, Web route impact, ADR need, and the governance steps in
   `DESIGN_SYSTEM.md` §5.
5. **Never silently change** design tokens, component variants, or component behavior. A review
   produces findings and proposals; implementation follows task scope and Liquid Mist governance.

Apple-specific OS requirements (macOS menu bars, iOS tab bars, SF Pro, SF Symbols, Apple Pay) do
**not** apply to `apps/web`. Pre-resolved conflicts and the platform applicability matrix live in
[references/authority-and-conflicts.md](references/authority-and-conflicts.md) — check it before
raising a conflict that has already been decided.

## 3. Apple Design Review Protocol (`apps/web`)

Before major Web UI implementation or redesign (and for any Web UI review request):

1. **Context** — confirm Web browser surface (`apps/web` Next.js 16 + Tailwind CSS 4, desktop /
   tablet POS / narrow browser), staff audience (owner, manager, cashier, stock keeper, accountant),
   and workflow (see [references/erp-workflows.md](references/erp-workflows.md)). If the task targets
   `apps/mobile`, stop and follow `apps/mobile/DESIGN.md` + `human-centered-ui-ux` + direct
   `../apple-design/SKILL.md` iOS/iPadOS advisory instead (`ADR-0023`).
2. **Load HIG references** — read [`../apple-design/SKILL.md`](../apple-design/SKILL.md), then the
   foundations set (`accessibility.md`, `layout.md`, `typography.md`, `color.md`, and
   `../apple-design/references/cross-platform.md`) plus 3–6 relevant pattern files for what is on
   screen. Never load the whole `references/hig/` directory; read before you cite.
3. **Audit** the existing screen and components. For code reviews, open the actual component
   source files (`apps/web/src/components/**`, `apps/web/src/features/**`, `apps/web/src/app/globals.css`)
   and cite `path:line`; screenshots alone are insufficient. Follow `../apple-design/references/code-audit.md`
   for code.
4. **Compare with Liquid Mist `v3.5.0`** — map each HIG finding onto the canonical Web token,
   CSS utility, component, or ADR.
5. **Classify** each finding as a genuine usability/accessibility problem, a Liquid Mist
   compliance defect, or a platform-specific preference (Platform notes, never Critical).
6. **Recommend** actionable fixes expressed in Web Liquid Mist vocabulary (`--*` tokens, `--lg-*`,
   `.erp-type-*`, shared `ui/*` / `erp-ui/*` / `liquid-glass/*` primitives), never raw Apple values.
7. **Scope** — obtain implementation scope from the task instructions; a review never expands it.
8. **Implement** only changes consistent with Web Liquid Mist `v3.5.0`; anything else becomes a
   proposal (§2.4).

## 4. Review Modes

Pick one or more; details, checklists, HIG files, and audit commands are in
[references/review-modes.md](references/review-modes.md).

| Mode | Name                   | Focus                                                                                                        |
| :--- | :--------------------- | :----------------------------------------------------------------------------------------------------------- |
| A    | Visual Design Review   | Typography, spacing, color, hierarchy, layout, iconography, craftsmanship                                    |
| B    | Accessibility Review   | Contrast, keyboard, touch targets, text scaling, screen readers, EN/MY language, reduced motion/transparency |
| C    | Interaction Review     | Navigation, forms, feedback, dialogs, empty/loading states, error prevention and recovery                    |
| D    | Motion Review          | Duration, easing, optical timings (`--lg-*`), transitions, reduced-motion WebGL2 freeze, performance         |
| E    | Liquid Mist Compliance | Canonical Web tokens (`tokens.css`), shared components, semantic variants, `ADR-0011` blur cap, Web docs     |
| F    | Code Audit             | Hardcoded design values, duplicated components, inconsistent patterns, a11y omissions, expensive rendering   |

## 5. Retail ERP Lens

Duwun Star Web is an operational retail ERP, not a consumer app. Judge business efficiency,
information density, error prevention, keyboard + touch + barcode-scanner usability, and data
readability (tabular MMK/quantities, EN/MY). Do not apply consumer-app conventions blindly to
cashier and inventory workflows, and **preserve tablet-first POS usability** (`>= 768×600`
two-pane, `ADR-0019`) and full-page ERP record navigation (no slide-over drawers). Per-workflow
rules: [references/erp-workflows.md](references/erp-workflows.md).

## 6. Report Format

Use the Apple skill's report skeleton (Summary, Critical, Improvements, Craft notes, What works,
Platform notes) with this per-finding shape:

```text
- [Severity] [Mode] [Class: Usability | Accessibility | Compliance | Platform preference]
  What: the problem, with numbers and `path:line`
  Why:  `file.md › Heading`: "short quote"  (or "Reviewer judgment" — never invent a guideline)
  Liquid Mist: the canonical token/component/ADR involved, and whether it agrees or conflicts
  Fix:  the change in Web Liquid Mist vocabulary, or "Proposal: Liquid Mist update" per §2.4
```

Severity follows the Apple skill (Critical / High / Medium / Low). Platform preferences that do
not cause a demonstrated usability or accessibility failure are capped at **Low**. A strong
screen gets a short review. Worked example: [references/example-review.md](references/example-review.md).

## 7. Guardrails

- The vendored skill lives at `.agents/skills/apple-design/` and is **read-only**: no edits,
  no reformatting, and no running `scripts/pull-hig.mjs` inside the repository. Refresh only via
  `npx skills update apple-design` with Main Agent review of the diff and `skills-lock.json`.
- Its bundled `AGENTS.md`, `GEMINI.md`, and `.cursorrules` describe the upstream project; repository
  `AGENTS.md` and this skill take precedence for Duwun Star work.
- The Apple skill's "design improvement mode" (new palette, type faces, signature element) must
  be translated into existing Web Liquid Mist tokens; new tokens only through `DESIGN_SYSTEM.md` §5.
- Never propose Apple-native SF Pro, SF Symbols, macOS menu bars, iOS tab bars, or Apple Pay
  artwork for `apps/web`. Web's own scoped Liquid Mist `v3.5.0` glass chrome is governed strictly
  by `ADR-0011` and `docs/design-system/` (never apply glass to operational Layer A data).
- Apple HIG text under `../apple-design/references/hig/` is © Apple Inc. (not MIT); quote briefly
  for citation and do not copy it into product UI or repository docs.
