# Séréndeva logo

![Séréndeva brand board: the Sé mark in colour, reversed and in one colour, the favicon sizes, circular avatar crops and the palette](png/serendeva-brand-board.png)

One mark, **Sé**: a capital S and a lowercase e, drawn from circular arcs with one stroke weight, and the acute accent of the name as a single champagne `#D6C4AA` capsule. The accent is the idea: it is the é of Séréndeva, set apart in colour. Every file is plain SVG paths (no live text, no raster, no gradients, no filters) and uses no font software.

## Files

| File                                                                                    | Use                                                                                             |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `svg/serendeva-mark.svg`                                                                | Primary mark: ink letters, champagne accent. For ivory or white backgrounds, at 96 px or more.  |
| `svg/serendeva-mark-reversed.svg`                                                       | Ivory letters, champagne accent, for dark backgrounds. The stroke is thinned from 17 to 16.     |
| `svg/serendeva-mark-black.svg`, `svg/serendeva-mark-white.svg`                          | One colour (the accent takes the letter colour): print, embossing, stamps, and light grounds under 96 px. |
| `svg/serendeva-mark-small.svg`                                                          | Small-size cut: heavier stroke (21) and a larger accent, for 16 to 48 px.                       |
| `svg/serendeva-avatar.svg`, `png/serendeva-avatar-1024.png`, `png/serendeva-avatar-512.png` | Square avatar: ivory letters on ink, champagne accent. Safe inside a circular crop.         |
| `svg/serendeva-avatar-light.svg`, `png/serendeva-avatar-light-1024.png`                 | Same avatar on ivory with ink letters and an ink accent.                                        |
| `svg/favicon.svg`, `png/favicon.ico` (16, 32, 48), `png/favicon-512.png`                | Favicon: rounded ink tile, ivory letters, small-size cut.                                       |
| `png/serendeva-mark-512.png`                                                            | Transparent PNG of the primary mark for places that cannot take SVG.                            |
| `png/serendeva-mark-reversed-512.png` | Transparent reversed mark, for the README header on GitHub's dark theme. |
| `png/social-preview-1280x640.png` | Repository social preview and share image: the reversed mark on ink. |
| `png/serendeva-brand-board.png`                                                         | The overview image above.                                                                       |

## Colours

| Role                    | Hex       |
| ----------------------- | --------- |
| Ink                     | `#000000` |
| Ivory                   | `#FAF9F5` |
| Champagne (accent only) | `#D6C4AA` |

Champagne is 1.6:1 on ivory, so it only ever decorates and never carries meaning alone. On an ink ground it is clearly visible, which is why the avatar and the reversed mark keep it. On a light ground below 96 px it nearly disappears and the name would read as "Se", so the light avatar and `serendeva-mark-black.svg` use an ink accent. This follows the champagne rule in `AGENTS/DESIGN_SYSTEM.md` §3.1.

## Using it

- **Clear space:** keep at least a quarter of the mark's height free on every side.
- **Minimum size:** use `serendeva-mark-small.svg` or the favicon below 48 px. Never show the mark below 16 px tall; at 16 px it reads as `Sé` only loosely (see below).
- **Do not:** recolour the letters, move or resize the accent in the full-colour file, add a gradient or shadow, outline it, rotate or mirror it, or put it on busy imagery without the avatar tile.
- **Next to the wordmark:** the design system says there is no symbol beside the wordmark, and its wordmark is Playfair Display SemiBold while this mark is geometric. No lockup of the two is shipped on purpose.

## Setting the GitHub organisation picture

GitHub does not let scripts change an organisation's picture. In the organisation's **Settings → Profile → Profile picture**, upload `png/serendeva-avatar-1024.png`.

## How it was made

Grid: 256 units. There is no generator script in this repository on purpose (the repository rule is no Python), so the construction is written down.

- **S:** one closed outline made from two stacked circles of radius 29 (centre line) that touch at the middle, so the outer edge of one circle flows into the inner edge of the other. Stroke 17, terminals cut radially at 35°. Height 133.
- **e:** a ring of outer radius 46 and the same stroke, a crossbar 14 tall (thinner than the stroke on purpose), and a horizontal cut 12 tall under the bar that opens the ring. Diameter 92, so it is 0.69 of the S's height.
- **Accent:** a capsule 15 wide and 39 long at 56°, 17 units above the e. In the small cut it is 20 wide and 50 long.
- **Spacing:** 10 units between the S and the e.
- **Avatar:** the mark is 64% of the tile's width (it is wider than tall, so it is sized by width), which puts its corners at 80% of a circular crop's radius. **Favicon:** 84% of the tile's width on a rounded tile.

## Checked and not checked

- **Checked:** the SVG audit (no live text, rasters, gradients or filters, at most three colours; the marks score 100 of 100, the avatar and favicon 99 with only the note that artwork sits on a tile); renders of every file; the avatar in circular crops at 220, 130, 64, 40 and 28 px; the favicon at 16, 32 and 48 px in pixel view; one-colour, reversed and small cuts; the mark mirrored and rotated 180° (rotated it reads "əS", which is not a word, and mirrored it is not a word either).
- **Known limit:** at 16 px the accent is a few pixels and merges with the e; the mark reads as `Sé` only through the S and the e. It is not a crisp symbol at that size. If a 16 px icon has to carry the idea alone, a single bold shape would do better.
- **Known limit:** the letters are plain geometric forms, close to common geometric sans designs. That keeps them clean and also makes a clash with existing marks more likely.
- **Not checked:** a trademark search. None has been done for this mark, and none is claimed. `AGENTS/DESIGN_SYSTEM.md` already requires one (WIPO, NIPO, USPTO; classes 9, 35, 42, 25) for the app icon before store release; the same applies here.
- **Not checked:** the peer comparison against well-resolved marks at the same size, printed reproduction (no CMYK or Pantone values were set), and the mark on a real device home screen.

## Decision

On 2026-12-10 the owner decided that this Sé mark is the logo of the app, the web and the project. It replaces the hanger for the app icon, favicon and splash (`AGENTS/DESIGN_SYSTEM.md` §1 and §13.2 say so). The wordmark stays the logo inside the UI, and the mark is never set beside it. Where it is used:

- **Organisation picture:** `png/serendeva-avatar-1024.png`, set 2026-12-09.
- **Mobile app icon:** `apps/mobile/assets/` (`icon.png` is the avatar; the Android adaptive foreground and monochrome layers are the mark at 45% of the canvas width, which keeps its corners inside the launcher safe zone).
- **Web:** `apps/web/src/app/` (`favicon.ico`, `icon.svg`, `apple-icon.png`). A share image (`opengraph-image`) is not added yet: the web app sets no `metadataBase`, so its URL would resolve to localhost in production.
- **README header** of this repository, and `png/social-preview-1280x640.png` for the repository social preview (a GitHub setting).

Those app and web files are copies made from the masters here; change a master and refresh the copies.

This kit uses the same paths as the two earlier logo pull requests (the Seam kit and the Playfair Sé kit), so it supersedes both; they can be closed.
