# ADR-0020: Apple HIG Design Skill as an Advisory Reviewer — Liquid Mist Remains Canonical

**Status:** Accepted (Amended by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md) — `liquid-mist-design-review` scoped to Web; Apple HIG advisory retained for both Web and Flutter iOS/iPadOS)  
**Date:** 2026-12-04  
**Extends:** [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md), [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md), [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md)

> [!NOTE]
> **Status Update (`ADR-0023`, 2026-12-22):** Under [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md), Liquid Mist `v3.5.0` and `.agents/skills/liquid-mist-design-review/` govern `apps/web` exclusively (Web ↔ Flutter Liquid Mist consistency clauses superseded). The vendored read-only `.agents/skills/apple-design/` skill remains active as an **advisory** reviewer for both platforms: via `liquid-mist-design-review` for `apps/web` (foundations/principles only) and directly alongside `apps/mobile/DESIGN.md` for iOS/iPadOS guidance on `apps/mobile`. The original historical decision text is preserved below.

## Context

Duwun Star's UI is governed by **Liquid Mist v3.3.0** (`docs/design-system/`). Reviews so far relied on
the repository's own rules (`human-centered-ui-ux`, `DESIGN_SYSTEM.md` §6). The team wants a more
knowledgeable, independent design reviewer grounded in Apple's Human Interface Guidelines (HIG) for
accessibility, interaction, motion, and craft — without importing Apple's visual language, which would
conflict with Liquid Mist tokens, `Inter` + `Noto Sans Myanmar` typography, opaque operational
surfaces (`ADR-0011`), server-persisted theme preferences (`ADR-0009`), and the shared Web/Flutter
design (`ADR-0010`).

The open-source [`dickwu/apple-design-skill`](https://github.com/dickwu/apple-design-skill) packages
123 HIG pages, a curated Liquid Glass guide, cross-platform translation notes, a code-audit guide,
and a What → Why → Fix review method.

## Decision

1. **Vendor the skill locally** at `.agents/skills/apple-design/` via the skills CLI
   (`npx skills add dickwu/apple-design-skill -a codex`), pinned in `skills-lock.json`
   (source commit `ab027f02f51572fcf494cbc182dd26b888a1d2bd`). No global install. The directory is
   read-only third-party content, excluded from Prettier, and refreshed only with
   `npx skills update apple-design` plus Main Agent diff review. Its upstream `scripts/pull-hig.mjs`
   is not run inside this repository.
2. **Add the adapter skill** `.agents/skills/liquid-mist-design-review/` that defines authority
   boundaries, mandatory conflict resolution, the Apple Design Review protocol, review modes A–F,
   Duwun Star workflow rules, and a pre-resolved conflict register.
3. **Authority**: Liquid Mist is authoritative for brand, tokens, typography, components, radius,
   spacing, materials/glass, `StatusBadge` semantics, motion tokens and behavior, Web/Flutter
   consistency, and existing UX decisions. The Apple skill is advisory and authoritative only for
   independent review, HIG reference guidance, accessibility review, interaction principles,
   platform-convention recommendations, motion/feedback review, layout/typography critique, and craft.
4. **Conflicts**: identify, explain, prefer Liquid Mist unless a demonstrated accessibility,
   usability, security, or platform-compliance issue exists, propose an explicit Liquid Mist update
   when justified, and never silently change tokens or component behavior.
5. **Platform gating**: Apple platform conventions and Apple-service rules apply only to the
   Flutter iOS/iPadOS build and only for features it actually ships. `apps/web` receives HIG
   principles and foundations only.

## Consequences

- Reviews become more rigorous and cite `file.md › Heading` evidence, while Liquid Mist identity and
  architecture are unchanged. No token, component, or application code changes are made by this ADR.
- Recurring disagreements (theme setting, Liquid Glass, system fonts, type sizes, capitalization,
  desktop menu bar, Material 3 on iOS, motion, confirmations, density) are recorded once in the
  adapter's conflict register.
- The HIG text in `references/hig/` is © Apple Inc. and is not covered by the skill's MIT license; it
  is used for internal AI-assisted review only and must not be copied into product UI or docs.
- Upstream refreshes can change guidance; each update is a reviewed diff (`skills-lock.json` hash).

## Alternatives Considered

1. **Adopt Apple's design system for the iOS build**: rejected — breaks `ADR-0010` Web/Flutter
   consistency and the Liquid Mist brand.
2. **Git submodule `.design-rules/`** (upstream's Codex alternative): rejected — adds submodule
   workflow overhead; the skills CLI already installs into the `.agents/skills/` directory read by
   Codex and Antigravity.
3. **Global install**: rejected — not reproducible for the team and outside repository governance.
