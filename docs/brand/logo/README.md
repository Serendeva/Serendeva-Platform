# Séréndeva logo

![Séréndeva brand board: reversed and ink marks, the wordmark and circular avatar crops](png/serendeva-brand-board.png)

Two pieces, both built from real **Playfair Display SemiBold** outlines (no live text, no raster, no gradients, no filters):

- **The mark: the Seam.** A single capital S with one clean cut through its spine, like a tailor's seam line. The cut is square to the spine and about 4% of the letter height. In the full-colour version the cut is filled with champagne `#D6C4AA`; in every one-colour version it is a plain gap, so the idea survives without colour.
- **The wordmark: `SÉRÉNDEVA`.** It follows `AGENTS/DESIGN_SYSTEM.md` §1: uppercase, Playfair Display SemiBold 600, tracking −0.05 em, kerned with the font's own kerning, in black. It is outlined here so it renders the same everywhere. Where the tight tracking would fuse two serifs, the pair is opened by a few font units (28 in total across the word; the clearance between neighbouring letters is never below 10 units). Because of that, the outlined wordmark will not match the live CSS wordmark in the web nav pixel for pixel; use the SVG for print, social images and documents, and keep the live text component in the product UI.

## Files

| File | Use |
| --- | --- |
| `svg/serendeva-mark.svg` | Primary mark: ink S, champagne seam. For ivory or white backgrounds. |
| `svg/serendeva-mark-reversed.svg` | Ivory S with a gap, for dark backgrounds. |
| `svg/serendeva-mark-black.svg`, `svg/serendeva-mark-white.svg` | One-colour print, embossing, stamps, fax-grade reproduction. |
| `svg/serendeva-mark-small.svg` | Wider cut for rendering below 32 px. |
| `svg/serendeva-wordmark.svg`, `svg/serendeva-wordmark-white.svg` | The wordmark, black and white. |
| `svg/serendeva-avatar.svg`, `png/serendeva-avatar-1024.png`, `png/serendeva-avatar-512.png` | Square avatar, ivory S on black. Safe inside a circular crop. |
| `svg/serendeva-avatar-light.svg`, `png/serendeva-avatar-light-1024.png` | Same avatar on ivory with the champagne seam. |
| `svg/favicon.svg`, `png/favicon.ico` (16, 32, 48), `png/favicon-512.png` | Favicon: rounded black tile, small-size cut. |
| `png/serendeva-mark-512.png`, `png/serendeva-wordmark-1600.png` | Transparent PNG exports for places that cannot take SVG. |
| `png/serendeva-brand-board.png` | The overview image above. |

## Colours

| Role | Hex |
| --- | --- |
| Ink | `#000000` |
| Ivory | `#FAF9F5` |
| Champagne (seam only) | `#D6C4AA` |

Champagne is 1.6:1 on ivory, so it only ever decorates: it never carries meaning alone, which is why the cut is also a real gap in every one-colour file. This follows the champagne rule in `AGENTS/DESIGN_SYSTEM.md` §3.1.

## Using it

- **Clear space:** keep at least a quarter of the mark's height free on every side.
- **Minimum size:** the mark is never shown below 16 px tall (use `serendeva-mark-small.svg` or the favicon below 32 px); the wordmark is never shown below 16 px tall, which is the design-system rule.
- **Do not:** recolour the S, move the seam, add a gradient or shadow, outline it, rotate it, put it on busy imagery without the avatar tile, or set the name in another typeface.
- **Next to the wordmark:** the design system says there is no symbol beside the wordmark. No lockup of the two is shipped here on purpose.

## Setting the GitHub organisation picture

GitHub does not let scripts change an organisation's picture. In the organisation's **Settings → Profile → Profile picture**, upload `png/serendeva-avatar-1024.png`.

## How it was made

Glyph `S` from `PlayfairDisplay_600SemiBold.ttf` (the `@expo-google-fonts/playfair-display` package), cut with a band at 53° and 30 font units wide (36 for the reversed file, 48 for the small-size file), then scaled to a 224-unit-tall S on a 256-unit-tall canvas with 16 units of margin. The wordmark is shaped with HarfBuzz at −50 font units of tracking per letter and unioned into one path. There is no generator script in this repository on purpose: the repository rule is no Python here, so the construction is written down instead.

## Checked and not checked

- Checked: the SVG audit (no live text, no rasters, no gradients, no filters, at most three colours); a test sheet at 16, 20, 24, 32, 48, 64, 96, 128 and 256 px on white and dark; one-colour, reversed and greyscale versions; squint blur; mirrored and rotated 180°; circular crops of the avatar down to 28 px.
- Not checked: a trademark search. None has been done for this mark, and none is claimed. `AGENTS/DESIGN_SYSTEM.md` already requires one (WIPO, NIPO, USPTO; classes 9, 35, 42, 25) for the app icon before store release; the same applies here.
- Not checked: printed reproduction (CMYK or Pantone values were not set), and the mark on a real device home screen.

## Font licence

Playfair Display is published under the SIL Open Font License 1.1, which allows its letterforms to be used in artwork such as a logo. No font software is shipped here, only converted outlines.

## Decision for the team

`AGENTS/DESIGN_SYSTEM.md` §1 approves the **hanger** mark only for the app icon, favicon and splash. This Seam mark is a stronger candidate for those jobs than the hanger (hangers are a crowded, generic symbol in fashion apps), but swapping it in changes §1, so that file has not been edited. If the team agrees, §1 should say the Seam S replaces the hanger for the app icon, favicon and splash, and the trademark search then applies to the Seam S. Until then the organisation picture is the only intended use.
