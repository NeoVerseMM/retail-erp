---
name: liquid-mist-design-review
description: Independent Duwun Star UI/UX design review that uses the vendored Apple Design Skill (Apple HIG) as an advisory reviewer while keeping Liquid Mist v3.3.0 canonical. Use before major UI implementation or redesign, for UI code reviews, accessibility/motion/interaction audits, and Liquid Mist compliance audits of apps/web or apps/mobile.
---

# Liquid Mist Design Review (Apple HIG Advisory)

Duwun Star gains an independent reviewer grounded in Apple's Human Interface Guidelines without
losing its identity. The vendored [`apple-design`](../apple-design/SKILL.md) skill supplies the
HIG knowledge and the What → Why → Fix method; **Liquid Mist v3.3.0 stays the canonical design
system** ([ADR-0020](../../../docs/adr/ADR-0020-apple-hig-advisory-design-review.md)).

This skill complements, and does not replace, [`human-centered-ui-ux`](../human-centered-ui-ux/SKILL.md)
(design intent and anti-slop gate) and [`frontend-development`](../frontend-development/SKILL.md).

## 1. Authority Boundaries

| Liquid Mist is authoritative for                                       | Apple Design Skill is authoritative for (advisory) |
| :--------------------------------------------------------------------- | :------------------------------------------------- |
| Brand identity and the 5 foundation swatches / semantic colors         | Independent design review                          |
| Design tokens (`packages/design-tokens/src/tokens.ts`)                 | Apple HIG reference guidance                       |
| Typography system (`Inter` + `Noto Sans Myanmar`, 15 roles)            | Accessibility review                               |
| Component architecture (`ui/*`, `erp-ui/*`, `core/widgets/*`)          | General interaction principles                     |
| Radius and spacing scales                                              | Platform convention recommendations                |
| Materials and glass rules (`ADR-0011`, `<= 2` blur regions)            | Motion and feedback review                         |
| `StatusBadge` / `AppStatusBadge` semantics (`STATUS_REGISTRY`)         | Layout and typography critique                     |
| Motion tokens (`--motion-*`, `AppMotion`) and motion behavior          | Design craftsmanship recommendations               |
| Web ↔ Flutter visual consistency (`ADR-0010`)                          |                                                    |
| Existing application-specific UX decisions (`ADR-0009/0013/0016/0019`) |                                                    |

Canonical Liquid Mist sources: [DESIGN_SYSTEM.md](../../../docs/design-system/DESIGN_SYSTEM.md),
[TOKENS.md](../../../docs/design-system/TOKENS.md), [COMPONENTS.md](../../../docs/design-system/COMPONENTS.md),
[apps/web/DESIGN.md](../../../apps/web/DESIGN.md), [apps/mobile/DESIGN.md](../../../apps/mobile/DESIGN.md),
and ADRs [0010](../../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md),
[0011](../../../docs/adr/ADR-0011-liquid-mist-v3-materials.md),
[0016](../../../docs/adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md),
[0019](../../../docs/adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md).

## 2. Conflict Resolution (mandatory)

When an Apple HIG recommendation conflicts with Liquid Mist:

1. **Identify** the conflict: the HIG citation (`file.md › Heading`) and the Liquid Mist source it contradicts.
2. **Explain** the reasoning and context (platform, user, workflow, why each side says what it says).
3. **Prefer Liquid Mist** unless there is a _demonstrated_ accessibility, usability, security, or
   platform-compliance issue — with evidence (numbers, failing test, reproducible path, App Review rule).
4. **Propose an explicit Liquid Mist update** when change is justified: affected token/component,
   before/after values, Web + Flutter impact, ADR need, and the governance steps in
   `DESIGN_SYSTEM.md` §5.
5. **Never silently change** design tokens, component variants, or component behavior. A review
   produces findings and proposals; implementation follows task scope and Liquid Mist governance.

Apple-specific requirements are enforced **only** where the build actually targets an Apple
platform or service. Pre-resolved conflicts and the platform applicability matrix live in
[references/authority-and-conflicts.md](references/authority-and-conflicts.md) — check it before
raising a conflict that has already been decided.

## 3. Apple Design Review Protocol

Before major UI implementation or redesign (and for any UI review request):

1. **Context** — identify platform (Web browser / Flutter iOS / Flutter Android), framework
   (Next.js + Tailwind, Flutter + Material 3), audience (owner, manager, cashier, stock keeper,
   accountant, customer), and workflow (see [references/erp-workflows.md](references/erp-workflows.md)).
2. **Load HIG references** — read [`../apple-design/SKILL.md`](../apple-design/SKILL.md), then the
   always-load set (`accessibility.md`, `layout.md`, `typography.md`, `color.md`, the platform
   overview, and `../apple-design/references/cross-platform.md`) plus 3–6 files for what is on
   screen. Never load the whole `references/hig/` directory; read before you cite.
3. **Audit** the existing screen and components. For code reviews, open the actual component
   source files (`apps/web/src/components/**`, `apps/web/src/features/**`,
   `apps/mobile/lib/core/widgets/**`, `apps/mobile/lib/features/**`) and cite `path:line`;
   screenshots alone are insufficient. Follow `../apple-design/references/code-audit.md` for code.
4. **Compare with Liquid Mist** — map each HIG finding onto the canonical token/component/ADR.
5. **Classify** each finding as a genuine usability/accessibility problem, a Liquid Mist
   compliance defect, or a platform-specific preference (Platform notes, never Critical).
6. **Recommend** actionable fixes expressed in Liquid Mist vocabulary (tokens, `.erp-type-*`,
   `AppTypography.*`, shared components), never raw Apple values.
7. **Scope** — obtain implementation scope from the task instructions; a review never expands it.
8. **Implement** only changes consistent with Liquid Mist; anything else becomes a proposal (§2.4).

## 4. Review Modes

Pick one or more; details, checklists, HIG files, and audit commands are in
[references/review-modes.md](references/review-modes.md).

| Mode | Name                   | Focus                                                                                                        |
| :--- | :--------------------- | :----------------------------------------------------------------------------------------------------------- |
| A    | Visual Design Review   | Typography, spacing, color, hierarchy, layout, iconography, craftsmanship                                    |
| B    | Accessibility Review   | Contrast, keyboard, touch targets, text scaling, screen readers, EN/MY language, reduced motion/transparency |
| C    | Interaction Review     | Navigation, forms, feedback, dialogs, empty/loading states, error prevention and recovery                    |
| D    | Motion Review          | Duration, easing, gesture feedback, transitions, reduced motion, performance                                 |
| E    | Liquid Mist Compliance | Canonical tokens, shared components, semantic variants, docs, Web/Flutter consistency                        |
| F    | Code Audit             | Hardcoded design values, duplicated components, inconsistent patterns, a11y omissions, expensive rendering   |

## 5. Retail ERP Lens

Duwun Star is an operational retail ERP, not a consumer app. Judge business efficiency,
information density, error prevention, keyboard + touch + barcode-scanner usability, and data
readability (tabular MMK/quantities, EN/MY). Do not apply consumer-app conventions blindly to
cashier and inventory workflows, and **preserve tablet-first POS usability** (`>= 768×600`
two-pane, `ADR-0019`). Per-workflow rules: [references/erp-workflows.md](references/erp-workflows.md).

## 6. Report Format

Use the Apple skill's report skeleton (Summary, Critical, Improvements, Craft notes, What works,
Platform notes) with this per-finding shape:

```text
- [Severity] [Mode] [Class: Usability | Accessibility | Compliance | Platform preference]
  What: the problem, with numbers and `path:line`
  Why:  `file.md › Heading`: "short quote"  (or "Reviewer judgment" — never invent a guideline)
  Liquid Mist: the canonical token/component/ADR involved, and whether it agrees or conflicts
  Fix:  the change in Liquid Mist vocabulary, or "Proposal: Liquid Mist update" per §2.4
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
  be translated into existing Liquid Mist tokens; new tokens only through `DESIGN_SYSTEM.md` §5.
- Never propose Liquid Glass, SF Pro, SF Symbols, or Apple Pay artwork for `apps/web`; those are
  Apple-platform features. Apple Pay rules apply only if the iOS build adds Apple Pay.
- Apple HIG text under `../apple-design/references/hig/` is © Apple Inc. (not MIT); quote briefly
  for citation and do not copy it into product UI or repository docs.
