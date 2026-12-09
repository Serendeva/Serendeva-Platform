# Séréndeva logo

![Séréndeva brand board: the Sé mark in colour, reversed and in one colour, the favicon sizes, the wordmark and circular avatar crops](png/serendeva-brand-board.png)

Two pieces, both built from real **Playfair Display SemiBold** outlines (no live text, no raster, no gradients, no filters):

- **The mark: Sé.** The first syllable of the name: a capital S and a lowercase e, with the acute accent drawn in champagne `#D6C4AA`. The accent is the idea: it is the é of Séréndeva, set apart in champagne. In every one-colour file it is ink, so the mark still reads as `Sé`.
- **The wordmark: `SÉRÉNDEVA`.** It follows `AGENTS/DESIGN_SYSTEM.md` §1: uppercase, Playfair Display SemiBold 600, tracking −0.05 em, kerned with the font's own kerning, in black. It is outlined here so it renders the same everywhere. Where the tight tracking would fuse two serifs, the pair is opened by a few font units (28 in total across the word; the clearance between neighbouring letters is never below 10 units). Because of that, the outlined wordmark will not match the live CSS wordmark in the web nav pixel for pixel; use the SVG for print, social images and documents, and keep the live text component in the product UI.

## Files

| File | Use |
| --- | --- |
| `svg/serendeva-mark.svg` | Primary mark: ink letters, champagne accent. For ivory or white backgrounds. |
| `svg/serendeva-mark-reversed.svg` | Ivory letters, champagne accent, for dark backgrounds. |
| `svg/serendeva-mark-black.svg`, `svg/serendeva-mark-white.svg` | One-colour print, embossing, stamps, fax-grade reproduction. |
| `svg/serendeva-mark-small.svg` | Accent 1.5 times larger, for rendering below 32 px. |
| `svg/serendeva-wordmark.svg`, `svg/serendeva-wordmark-white.svg` | The wordmark, black and white. |
| `svg/serendeva-avatar.svg`, `png/serendeva-avatar-1024.png`, `png/serendeva-avatar-512.png` | Square avatar, ivory letters on black, champagne accent. Safe inside a circular crop. |
| `svg/serendeva-avatar-light.svg`, `png/serendeva-avatar-light-1024.png` | Same avatar on ivory, ink letters. |
| `svg/favicon.svg`, `png/favicon.ico` (16, 32, 48), `png/favicon-512.png` | Favicon: rounded black tile, ivory letters, enlarged ivory accent. |
| `png/serendeva-mark-512.png`, `png/serendeva-wordmark-1600.png` | Transparent PNG exports for places that cannot take SVG. |
| `png/serendeva-brand-board.png` | The overview image above. |

## Colours

| Role | Hex |
| --- | --- |
| Ink | `#000000` |
| Ivory | `#FAF9F5` |
| Champagne (accent only) | `#D6C4AA` |

Champagne is 1.6:1 on ivory, so it only ever decorates: it never carries meaning alone, which is why the accent is ink in every one-colour file and ivory in the favicon. This follows the champagne rule in `AGENTS/DESIGN_SYSTEM.md` §3.1. On the light avatar the accent is faint by design; the name reads without it.

## Using it

- **Clear space:** keep at least a quarter of the mark's height free on every side.
- **Minimum size:** the mark is never shown below 16 px tall (use `serendeva-mark-small.svg` or the favicon below 32 px); the wordmark is never shown below 16 px tall, which is the design-system rule.
- **Do not:** recolour the letters, move or resize the accent in the full-colour file, add a gradient or shadow, outline it, rotate it, put it on busy imagery without the avatar tile, or set the name in another typeface.
- **Next to the wordmark:** the design system says there is no symbol beside the wordmark. No lockup of the two is shipped here on purpose.

## Setting the GitHub organisation picture

GitHub does not let scripts change an organisation's picture. In the organisation's **Settings → Profile → Profile picture**, upload `png/serendeva-avatar-1024.png`.

## How it was made

The letters `S` and `e` and the acute accent (the accent component of the font's own `eacute`) come from `PlayfairDisplay_600SemiBold.ttf` (the `@expo-google-fonts/playfair-display` package) and are used as drawn; only their placement was set. The mark is placed on a canvas with 16 units of margin. The avatar sets the mark 60% of the tile's width (it is wider than tall, so it is sized by width, which keeps its corners inside a circular crop with room to spare). The favicon sets it 72% of the tile's width on a rounded tile, with the accent scaled 1.5 times about its base. The wordmark is shaped with HarfBuzz at −50 font units of tracking per letter and unioned into one path. There is no generator script in this repository on purpose: the repository rule is no Python here, so the construction is written down instead.

## Checked and not checked

- Checked: the SVG audit (no live text, no rasters, no gradients, no filters, at most three colours); renders of every file; the avatar in circular crops down to 28 px; the favicon at 128, 64, 32, 24 and 16 px; the small-size cut at 32 and 16 px; one-colour and reversed versions.
- Known limit: at 16 px the accent is a few pixels and the mark reads as `Sé` only because the S and the e are there; it is not a crisp symbol at that size. If a 16 px icon has to carry the idea alone, this mark is weaker than a single bold shape.
- Not checked: a trademark search. None has been done for this mark, and none is claimed. `AGENTS/DESIGN_SYSTEM.md` already requires one (WIPO, NIPO, USPTO; classes 9, 35, 42, 25) for the app icon before store release; the same applies here. A two-letter wordmark set in a stock serif is the kind of mark that clashes with existing ones, so this search matters.
- Not checked: printed reproduction (CMYK or Pantone values were not set), and the mark on a real device home screen.

## Font licence

Playfair Display is published under the SIL Open Font License 1.1, which allows its letterforms to be used in artwork such as a logo. No font software is shipped here, only converted outlines.

## Decision for the team

`AGENTS/DESIGN_SYSTEM.md` §1 approves the **hanger** mark only for the app icon, favicon and splash. Whether the Sé mark replaces it is a change to §1, so that file has not been edited. Until that is decided, the intended use is the GitHub organisation picture only.
