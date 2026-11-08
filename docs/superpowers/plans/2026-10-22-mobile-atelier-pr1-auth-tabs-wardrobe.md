# Mobile Atelier restyle, PR 1: foundation, auth, tab bar, Wardrobe

Branch `feature/SEV-0-mobile-atelier-auth-tabs-wardrobe` (off `docs/SEV-0-frontend-design-system`, which holds the Atelier tokens; PR targets `develop` after that docs branch merges). Part of `2026-10-22-frontend-redesign.md` Phases 2 and 4.

Visual reference: Figma `Atelier / Mobile / Light` frames Login and Wardrobe (file `uWQX19w9q4AVLjTjzhHEHs`, page Séréndeva v2). Rules: `AGENTS/DESIGN_SYSTEM.md` §0, §3, §4.1, §5, §7.4, §7.7, §9, §11, §13.2. Code rules: `AGENTS/CODE_STANDARDS.md`, `AGENTS/MOBILE_ARCHITECTURE.md`. No hardcoded colours, sizes or fonts in `features/`; tokens only. Match the surrounding code's comment density and naming (PascalCase component files in this app).

## Scope

In: fonts, `Wordmark`, custom tab bar (Lucide icons, "Avatar" label), Login and Register, Wardrobe screen and `ClothingCard`, kit touch-ups. Out (later PRs): Add garment, Garment detail, consent screen, Avatar/Try-on, Outfits, Calendar, Profile, ThemeProvider and dark, `packages/ui` tokens, `JobStatus`/`Toast`/`Skeleton` kit.

No new features: Google sign-in is not in the app today, so the Figma "Continue with Google" button is **not** built. Favourites chip and the grid/list toggle stay (restyled), because removing them would remove behaviour.

Follow-up for PRs 2/3: small buttons (`size="sm"`) get a vertical `hitSlop` (`compactHitSlop`) to reach 44 pt, but `hitSlop` does not extend outside the parent's bounds on Android. Parent room is verified only for the Wardrobe chip rail and `ViewToggle`. When restyling the other `sm` call sites (`TryOnScreen`, `AddClothingScreen`, `BodyScanCameraScreen`, `AvatarViewer`), check each parent leaves 4 pt above and below, or give the button real height.

## Task A: foundation, auth, tab bar

1. Dependencies (`apps/mobile/package.json`, via `pnpm --filter @serendeva/mobile add`, versions compatible with Expo SDK 57; prefer `npx expo install` pins): `expo-font`, `@expo-google-fonts/playfair-display`, `@expo-google-fonts/inter`, `lucide-react-native`, `react-native-svg`. Only `react-native-svg` is a new native module and needs a dev-client rebuild (`expo-font` ships with `expo`; the font packages are JS plus assets loaded at runtime): say so in `apps/mobile/README.md`.
2. Fonts: `useAppFonts()` in `src/design-system/` loads the five families named in `tokens/typography.ts` (`fonts`); `App.tsx` keeps `BootSplash` up until loaded **or failed** (a failed load falls back to system fonts, never blocks the app). Jest: mock `expo-font` and the font packages in `jest.setup.ts`.
3. `Wordmark` kit component (`SÉRÉNDEVA`, Playfair SemiBold 600, tracking -0.05 em, `text` colour, sizes for splash/auth header). Use it in `BootSplash` and `AuthForm`; no symbol next to it.
4. Tab bar: kit `TabBar` presentational component + wiring in `TabNavigator` (`tabBar` option). Labels exactly Wardrobe, Outfits, Avatar, Calendar, Profile; Lucide icons (`Shirt`, `Sparkles`, `PersonStanding`, `Calendar`, `User`), 1.5 stroke; active = `text` icon and label, small `accentText` dot under the label; inactive `textSecondary`; `background` fill with hairline top border; 44 pt touch targets; `accessibilityRole="tab"` + `accessibilityState.selected`. Route name `TryOn` stays (deep links); only the label changes.
5. Login and Register per §13.2: `Wordmark` at top, `title1` "Welcome back." with the subtitle from Figma ("Sign in to your wardrobe, avatar and outfit suggestions."), stacked `Input`s, full-width black `Button`, link row with `accentText`; the error banner uses `error` tokens. Keep every validation, error and loading behaviour.
6. Update tests that name the tab or the old copy (`tabs.test.tsx`, `avatar.test.tsx`, auth tests, `App.test.tsx`): label "Try On" becomes "Avatar". Do not weaken assertions.

## Task B: Wardrobe

1. `ScreenHeader`: `title1` Playfair, subtitle `bodySmall` `textSecondary`; the Wardrobe subtitle is "N pieces" from `stats.totalCount` (the "outfits saved" half of the Figma copy has no source on this screen; do not fake it).
2. Chip rail: existing `Chip`/`CategoryFilter` already pill and black-selected; verify against Figma (36 high, 44 touch target via `hitSlop`), keep counts. Favourites chip uses a Lucide `Heart`, not the "♥" glyph.
3. `ClothingCard` becomes the `GarmentCard` from §5.1: `Card` surface, 20 px radius, level 1, 4:5 image on `surfaceMuted`, name 16/24 600 Inter, meta `bodySmall` `textSecondary`; list layout keeps working. A non-READY garment shows a `Badge` with its status text (the full `JobStatus` row is Phase 5). `GarmentImage` placeholder and error states use `surfaceMuted`.
4. Sticky black "Add garment" `Button` in a footer above the tab bar (`background` at 92 %), replacing the small header "Add" button; the empty-state action stays.
5. Loading skeleton matches the new card (`WardrobeSkeleton`), empty and error states keep their copy rules (§8).
6. Update `wardrobe.test.tsx` and unit tests for the new button name ("Add garment" replaces "Add") and card structure.

## Verification (each task, from the worktree root)

`pnpm --filter @serendeva/mobile typecheck && pnpm --filter @serendeva/mobile lint && pnpm --filter @serendeva/mobile test`. Baseline before this plan: typecheck clean, 17 suites / 204 tests green. Cannot be verified here: rendering on a device or simulator and the dev-client rebuild; say so in the PR, do not claim it.

## Definition of Done

`DESIGN_SYSTEM.md` §11 for the screens touched (light checked; dark is a later PR), `PROGRESS.md` Phase 2/4 notes + a dated Changelog line, PR ≤ 2000 changed lines, explicit `git add` paths only, Conventional Commits with the Co-Authored-By trailer, independent Opus review before merge.
