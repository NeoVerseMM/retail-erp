# Example Review — Translating Apple HIG Findings into Liquid Mist

Companion to [`../SKILL.md`](../SKILL.md). This historical example review was produced during the
initial integration task (2026-12-04) against real source files to show the protocol end to end.
It is **advisory**: no code or token was changed. Line numbers refer to the files as read on that
date. _(Note: Under [`ADR-0023`](../../../../docs/adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md), `liquid-mist-design-review` now governs `apps/web` exclusively; `apps/mobile` is reviewed against `apps/mobile/DESIGN.md` with `.agents/skills/apple-design/` consulted directly for iOS/iPadOS.)_

## Context (protocol step 1)

| Surface                                                                                                                              | Platform                       | Framework               | Audience                | Workflow                       | HIG scope                                        |
| :----------------------------------------------------------------------------------------------------------------------------------- | :----------------------------- | :---------------------- | :---------------------- | :----------------------------- | :----------------------------------------------- |
| [`portal_shell_screen.dart`](../../../../apps/mobile/lib/features/portal/presentation/portal_shell_screen.dart) (Customer App shell) | iOS/iPadOS + Android (Flutter) | Flutter, Material 3     | Customers               | Customers / Loyalty navigation | Full on iOS; foundations only on Android         |
| [`button.tsx`](../../../../apps/web/src/components/ui/button.tsx) (shared Web `Button`)                                              | Browser                        | Next.js, Tailwind CSS 4 | All staff, POS cashiers | All, esp. POS & checkout       | Principles + foundations (not an Apple platform) |

**HIG files read** (protocol step 2): `accessibility.md`, `typography.md`, `layout.md`, `color.md`,
`designing-for-ios.md`, `../cross-platform.md`, `tab-bars.md`, `materials.md`, `motion.md`,
`dark-mode.md`, `buttons.md`, `managing-accounts.md`.

## Design review: Customer App shell + shared Web Button

### Summary

**Good.** The Customer App shell is a quiet, legible utility: an opaque bar, four single-word
destinations with outlined/filled icon pairs, and a tablet rail — exactly what a customer checking
invoices and points needs. The shared Web `Button` gives restrained press feedback that already
honours reduced motion. No Critical findings; one Liquid Mist compliance gap and one documentation
contradiction warrant explicit proposals.

### Improvements

- **[Medium] [E Compliance + D Motion] [Class: Compliance]**
  **What**: `Button` base classes use Tailwind `ease-out` with `duration-[var(--motion-fast)]`
  (`apps/web/src/components/ui/button.tsx:8`). The canonical easing token
  `--ease-standard: cubic-bezier(0.2, 0, 0, 1)` is emitted in
  `packages/design-tokens/generated/tokens.css:38` but has **zero consumers** in `apps/web/src`
  (`grep -rn "ease-standard" apps/web/src` → no matches). `switch.tsx` and `admin/pos/page.tsx`
  also use `ease-out`.
  **Why**: `motion.md › Providing feedback`: "Aim for brevity and precision in feedback animations."
  The duration already complies; the curve is not the one Liquid Mist specifies.
  **Liquid Mist**: `TOKENS.md` §4 Motion and `DESIGN_SYSTEM.md` §3.4 define the curve — **agrees**
  with HIG; this is a token-consumption gap, not a conflict.
  **Fix** (in a scoped UI task, not this review): replace `ease-out` with
  `ease-[var(--ease-standard)]` in shared primitives first (`button.tsx`, `switch.tsx`), then
  feature usages; add the pattern to the Mode F audit. No token value changes.

- **[Medium] [E Compliance] [Class: Compliance — documentation contradiction]**
  **What**: `DESIGN_SYSTEM.md` §3.4 says "no bouncy `active:scale` button toys", while
  `COMPONENTS.md` §3 documents `active:scale-[0.98]` (skipped under reduced motion) and
  `button.tsx:8` implements `active:scale-[0.98] … motion-reduce:active:scale-100`.
  **Why**: `motion.md › Providing feedback`: "In apps, generally avoid adding motion to UI
  interactions that occur frequently." POS buttons are the most frequent interaction in the product.
  **Liquid Mist**: the implementation is subtle (2% scale, `120ms`, no overshoot) and reduced-motion
  safe, so it is arguably _not_ "bouncy" — but the two documents disagree, and a reviewer must not
  silently pick one.
  **Fix — Proposal: Liquid Mist update** (requires owner approval; no code change):
  amend `DESIGN_SYSTEM.md` §3.4 to define sanctioned press feedback as "`scale(0.98)`,
  `--motion-fast`, `--ease-standard`, no overshoot, disabled under `prefers-reduced-motion`", keeping
  the ban on spring/overshoot effects. Web + Flutter impact: none (Flutter uses Material ink).
  ADR: not required (clarification within `ADR-0016`/`ADR-0019` scope).

- **[Low] [B Accessibility] [Class: Accessibility — verify]**
  **What**: Bottom `NavigationBar` clamps text scaling to `1.3x`
  (`portal_shell_screen.dart:195-196`) and forces single-line ellipsis labels (`:33-36`); the rail
  clamps to `1.35x` with 2-line labels (`:135-136`, `:21-25`). Page content scales fully.
  **Why**: `accessibility.md › Vision`: "give people the option to enlarge text by at least 200
  percent"; `typography.md › Supporting Dynamic Type`: "Keep text truncation to a minimum as font
  size increases."
  **Liquid Mist**: `COMPONENTS.md` §1 (Navigation & Filters) and the Flutter Customer Portal notes
  document these clamps deliberately (concise `'ဖြတ်ပိုင်းများ'` label) — **conflict resolved in
  favour of Liquid Mist**: bars that grow without bound break the layout, and content (where reading
  happens) scales to `2.0x`. No demonstrated failure.
  **Fix**: keep the clamp; add a widget test asserting each `NavigationDestination` exposes its full
  label via the default long-press tooltip and that MY labels do not clip vertically at `2.0x`.

- **[Low] [C Interaction] [Class: Usability — Reviewer judgment]**
  **What**: The sign-out `IconButton` (`portal_shell_screen.dart:120-128`) logs out immediately and
  sits beside `PreferencesAppBarButton`; an accidental tap forces phone + passcode re-entry.
  **Why**: Reviewer judgment — `managing-accounts.md` covers sign-out only for TV-provider
  accounts, so no current HIG page applies; no guideline is cited.
  **Liquid Mist**: no rule either way. **Fix**: consider a lightweight confirmation or moving
  sign-out into the preferences sheet; decide in a scoped Customer App task.

### What works

- Rail label colours meet contrast with margin: `accent` `#2D43D6` on `surface` `#FFFFFF` = 7.28:1;
  `textMuted` `#58637A` on `#FFFFFF` = 6.03:1; Dark `#6898F9` on `#151C2C` = 6.03:1; `#95A0B8` on
  `#151C2C` = 6.48:1 (`portal_shell_screen.dart:138-152`; ratios computed from token hex values).
- Four destinations, labelled, never hidden, outlined → filled on selection — matches
  `tab-bars.md › Best practices` ("Include tab labels…", "Prefer filled symbols or icons…").
- Tab destinations navigate only; actions live in the `AppBar` (`tab-bars.md › Best practices`:
  "Use a tab bar to support navigation, not to provide actions.").
- Width-based layout switch (`AppBreakpoints.isDesktopOrWider`, `:63-65`) rather than device checks
  matches `layout.md › Adaptability` and size-class thinking in `../cross-platform.md`.
- `Button` provides `focus-visible` rings, `aria-busy` loading, and reduced-motion handling.

### Platform notes

- **[Low] [Class: Platform preference]** On iOS, `tab-bars.md › Phone (iOS)` describes a tab bar
  floating on Liquid Glass. Liquid Mist keeps the `NavigationBar` opaque (Wave 3A, `ADR-0011`) and
  uses one shared Material 3 design on iOS and Android — **conflicts C2 and C8, resolved: keep
  Liquid Mist.** Both systems agree that glass never belongs in the content layer
  (`materials.md › Liquid Glass`).
- `PreferencesSheet` offers a theme choice, which `dark-mode.md › Best practices` advises against —
  **conflict C1, resolved: keep** (`ADR-0009`, `OBD-16`).
- Web findings cite HIG foundations only; no iOS/macOS conventions were applied to `apps/web`.
