# Frontend redesign — design spec

**Date:** 2026-10-22 · **Status:** direction changed 2026-10-22 — the **Web-Dilma "Atelier" look supersedes the earlier "Ink & Ivory + Brass" direction** (see §0); no code was written under the old direction · **Normative output:** [`AGENTS/DESIGN_SYSTEM.md`](../../../AGENTS/DESIGN_SYSTEM.md) · **Plan:** [`../plans/2026-10-22-frontend-redesign.md`](../plans/2026-10-22-frontend-redesign.md)

## 0. Direction change (2026-10-22): Web-Dilma "Atelier" replaces "Ink & Ivory + Brass"

Dimath rejected the first design (the hairline-only, Cormorant, hanger-logo, brass-accent v2 component sheets) and the web landing as built, and chose the **Web-Dilma** frame (Figma `Serendeva Canvas` → page *Séréndeva v2* → node `248:147`) as the look for **everything**: landing, portal and mobile. Sections 3–4 below record the *original* reasoning; where they conflict with this section, this section wins. What changed:

| Topic | Before | Now (Atelier) | Why |
|---|---|---|---|
| Page / ink | `#FAF8F4` / `#16130F` | `#FAF9F5` / `#000` | Taken from the frame |
| Primary action | Ink fill, 8 px radius | Black fill, **20 px** radius, 12 px tracked label | Frame |
| Accent | Brass `#7A6024` | Champagne `#D6C4AA` (decorative / on dark) + `accentText #7F6A47` for reading on light | `#D6C4AA` on ivory is 1.6:1 — the frame's eyebrow text fails AA, so a darker sibling is the compliant substitute |
| Display font | Cormorant Garamond | **Playfair Display** (the frame, and what the old web already referenced) | Frame; Cormorant was never loaded anywhere |
| Elevation | Flat + hairline | One soft shadow `0 10 40 −10 rgba(0,0,0,.08)` on cards/images; hairline only for nav/footer/bento | Frame |
| Radius | 4 / 8 / 16 / 24 | 8 / 12 / **20** / 28 | Frame |
| Glass | Rejected (anti-goal) | Allowed **only** as the `GlassCard` over photography and the 80 % blurred nav | Frame uses it; anti-goal narrowed |
| Logo | Hanger mark A + Cormorant wordmark | Playfair wordmark only; hanger kept for app icon/favicon | Frame has no mark |
| Dark theme | First-class | Derived from the same hues; light is the designed theme | Frame is light only |
| CTA-band body text | — | `#A3A39F` instead of the frame's `#474746` (2.3:1) | AA |

Anti-goals still hold except "no glassmorphism" (narrowed above): no gradients, no emoji, no gold everywhere, no stock-photo fluff beyond the editorial photography the frame uses. Rejected earlier directions stay rejected (monochrome-only, pastel lifestyle).

**Open for Dimath** (my calls, easy to reverse): (a) wordmark-only branding, hanger reduced to app icon; (b) mobile selected `Chip` = black fill, not the champagne wash of the old v2 sheet; (c) the "Try on" champagne CTA kept as the one filled-accent button; (d) mobile dark theme deferred to plan Phase 2 (mobile ships light Atelier first). Figma: the v2 *Components* and *Mobile* frames still carry the old skin and should be re-skinned or deleted; the Starter-plan call limit stopped that work earlier.

## 1. Why

The current UI is a placeholder, and the two surfaces already disagree:

| | Mobile (`apps/mobile`) | Web (`apps/web`) |
|---|---|---|
| Look | Dark "Midnight Gold" (`#0D0D0D`, gold `#C8A96E`) | Light "paper" (`#F7F4EF`, brown `#7F5A43`) |
| Display font | Cormorant Garamond **documented, never loaded** | Playfair Display, not loaded either (falls back to Georgia) |
| Tokens | TS objects, 4 type sizes, `error #FF4444` / `success #44FF44` | Ad-hoc CSS variables, hex literals in module CSS (`#f5f2ec`) |
| Components | 8 primitives (Button, Card, Chip…) | 1 placeholder `Button`, three CSS modules |
| Styling lib | RN `StyleSheet` (docs say Tamagui; not installed) | CSS Modules |

Future work is AI-driven and parallel (mobile, portal, landing). Without a single written system and a single token source the surfaces drift further with every PR. Goal: **one brand language, one token source, enforceable rules, so any agent produces consistent UI.**

## 2. Goals / non-goals / anti-goals

**Goals**
- Minimalist, elegant, "quiet luxury" identity that fits a fashion product and lets garments/avatars be the colour.
- Professional, accessible (WCAG 2.2 AA) UX with first-class handling of slow AI jobs, consent, privacy and failure.
- One token source for web + mobile; machine-checkable rules (lint, contrast script).
- Docs an AI agent can follow without asking questions (`AGENTS/DESIGN_SYSTEM.md` §0 and §11).

**Non-goals**
- No new product features or screens; this restyles what exists/is planned.
- No Figma/branding agency deliverable (logo mark, illustration set). A wordmark in the display face is enough for the RC.
- No i18n implementation (copy kept in modules so it can come later).

**Anti-goals (failure even if it "works")**
- A generic SaaS/Tailwind look, gradients, glassmorphism, emoji, stock-photo hero fluff.
- Gold everywhere (cheap, and fails contrast on light backgrounds).
- Rewrites that miss the **web freeze (end of W6)** or destabilise the consumer MVP.

## 3. Decisions (my calls, delegated) and why

1. **Direction: "Ink & Ivory + Brass".** Warm neutral ramp, near-black ink as the primary action, one metallic accent used sparingly. Keeps the existing gold identity (so mobile users/devs lose nothing) but fixes its problems: gold as text on light needs a darker brass (`#7A6024`, 5.6:1) and gold buttons with white text fail contrast, so primary actions become ink-filled and gold becomes an accent. *Rejected:* monochrome-only (no brand memory); blush/sage pastel (reads "lifestyle app", clashes with arbitrary garment colours); keeping pure `#000/#FFF` (harsh, less premium).
2. **Both themes everywhere, following the system.** Mobile and web both honour the OS light/dark setting, with a manual override. Landing and portal fall back to light when the system gives no preference. One token file, two value sets. Dark suits garment photos with removed backgrounds; light suits tables and long reading.
3. **Type: Cormorant Garamond (display, ≥ 24 px only) + Inter (everything else).** Unifies the doc/mobile choice (Cormorant) and replaces web's Playfair (heavier, more "magazine"). Inter is the industry default for dense UI and has tabular figures. Self-hosted for privacy/perf. *Risk:* Cormorant is thin; mitigated by weight 500–600, size floor, and sans for data UI.
4. **Elevation by surface step + 1 px borders, not shadows.** More minimal, works in dark, cheaper to render on mobile.
5. **Tokens in `packages/ui` (existing placeholder package), no new package.** Pure TS data → generates CSS variables for web and typed objects for RN. Components stay per-platform (DOM vs RN cannot share). *Rejected:* Tamagui — listed in `TECH_STACK.md` but never installed; adopting it now means a compiler/config migration on RN 0.86 + Next 15 during a freeze-bound sprint for little gain. `TECH_STACK.md` is updated to say so.
6. **Web: CSS Modules + variables (as `TECH_STACK.md`), Radix UI primitives for complex widgets.** Hand-rolled dialogs/menus are the classic a11y bug source; Radix is unstyled so it does not constrain the look. *Needs approval* as a new dependency family (see §4).
7. **Icons: Lucide, 1.5 px stroke.** One set for web + RN; matches the thin editorial look.
8. **Async AI jobs get one shared pattern (`JobStatus`)** driven by the existing `job:*` WebSocket events + `GET /jobs` reconcile. The product's differentiator is slow, remote AI; consistent honest feedback matters more than any visual detail.
9. **Privacy as a visible design element** (consent screen, `PrivacyNote`, no body data in portal) — aligns with `SECURITY.md`/`DATA_LIFECYCLE.md` and is a trust differentiator.
10. **k-anonymity suppression is a designed state** (hatched cell, "Not enough data to show", no numbers) so the portal can never leak a suppressed value.

## 4. Decisions from Dimath (2026-10-22) and what is still open

| # | Question | Outcome |
|---|---|---|
| 1 | New deps: Radix UI, lucide icons, font packages | **Approved** |
| 2 | Logo | **Mark A (hanger) chosen by Dimath, 2026-10-22.** Caveat recorded: a plain hanger is a generic fashion symbol (many stock hanger logos, registered hanger-shaped marks), so it is weak as a trademark. A2 "S-hanger" is kept as a one-line swap if a trademark search shows trouble; B is the other fallback. A formal trademark search (WIPO Global Brand Database, Sri Lanka NIPO, USPTO; classes 9, 35, 42, 25) is required before store release |
| 2b | Brass accent / Cormorant display | **Both kept** |
| 3 | Mobile themes | **Both light and dark, following the system setting** (user override in Profile). No forced dark default |
| 4 | Code before review? | **No.** Plan and palette are reviewed first; phase 1 starts only after approval |
| 5 | Dev-only design gallery instead of Storybook | Default yes; unchanged |
| 6 | Landing imagery | Keep for RC, review later |

## 5. Constraints

- Web freeze end of W6 (see `PROGRESS.md` §2.6); RC 2026-12-11. The plan is therefore **foundation first, then restyle existing screens in place**, with the mobile palette swap delivered early because tokens are a mechanical change.
- No contract/API changes. No Python. No cross-app imports (`apps/*` consume `@serendeva/ui`).
- PR ceiling 2000 changed lines; plan phases are sized accordingly.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Restyle churn collides with feature PRs on the same screens | Phase order: tokens → kit → screens by owner; kit keeps current prop names (e.g. mobile `Button` API unchanged) so features need no edits |
| Contrast regressions as tokens change | CI contrast script on the token file |
| Font loading flash / slow start on mobile | Load in boot splash; subset; fall back to system fonts if load fails |
| AI agents bypass the system | Lint rules (no raw colours), `CLAUDE.md`/`AGENTS.md` rule, PR template checklist, DoD in §11 of the design doc |
