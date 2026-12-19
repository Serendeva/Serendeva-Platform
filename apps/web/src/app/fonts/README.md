# Self-hosted fonts

The web build must not need the network. `next/font/google` downloads a font while `next build` runs, and a failed
download (`TypeError: Cannot read properties of null (reading '1')` inside `next/font`) failed CI at random.
These two files are the Latin subset that Google Fonts serves, loaded with `next/font/local` in `../layout.tsx`.

| File | Family | Weights | Licence |
|---|---|---|---|
| `inter-latin-variable.woff2` | Inter | 100 to 900 (variable) | SIL Open Font License 1.1, Copyright The Inter Project Authors (https://github.com/rsms/inter) |
| `playfair-display-latin-500-700.woff2` | Playfair Display | 500 to 700 (variable) | SIL Open Font License 1.1, Copyright The Playfair Project Authors (https://github.com/clauseggers/Playfair) |

Source: the `/* latin */` face of `https://fonts.googleapis.com/css2?family=Inter:wght@100..900` and
`https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500..700` (Google Fonts file versions v21 and v40,
fetched 2026-12-19). The OFL allows redistribution together with the font; the licence texts are in the upstream
repositories linked above.

To update a font, fetch the same CSS URL with a browser User-Agent, take the `latin` `src` URL and replace the file.
Characters outside Latin (for example Cyrillic) fall back to the system font, as they did before.
