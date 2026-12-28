# bayer-dither — sources and references

`dither.js` was written for this site; parts of it are adapted from other people's work (marked `← Surma` in the code).

## Continuous-tone monochrome
- Pillow, [ImageOps.colorize](https://github.com/python-pillow/Pillow/blob/main/src/PIL/ImageOps.py) is the reference for the two-endpoint tone ramp. The browser implementation is local: no Pillow code is copied. It keeps the original RGBA dimensions and alpha and interpolates RGB between the two endpoints by source luma.
- The optional `photo2` mode uses this site's existing median-cut helper, `../metteur-en-pages/photo-palette.js` (`page-photo-palette.js` after installing the assets). If the image offers fewer than two sampled colours, it falls back to the page palette.
- Anthony Teo, [Duotone.js: Spotify Duotone Filter with HTML Canvas and JavaScript](https://gist.github.com/eightants/6286d8a69cccf9304871c867a9144e19#file-duotone-js) — related browser implementation, compared after writing our version. It uses Canvas `multiply` and `lighten` passes; no code was reused.

## Code taken and adapted
- **Surma, "Ditherpunk" — the labs accompanying the article.** Repository https://github.com/surma/surma.dev, **MIT** licence (see [the upstream notice](https://github.com/surma/surma.dev/blob/master/LICENSE.md)).
  - [`bayer-worker.js`](https://github.com/surma/surma.dev/blob/master/static/lab/ditherpunk/bayer-worker.js) → `bayerMatrix()`: recursive construction of the Bayer matrix.
  - [`color-worker.js`](https://github.com/surma/surma.dev/blob/master/static/lab/ditherpunk2/color-worker.js) → `makeNearest()` (nearest palette colour in sRGB / Lab), `errorDiffusion()` (from `matrixErrorDiffusion`), the Atkinson kernel.
  - What changed: no Web Worker and no `image-utils.js` classes; Bayer works with a colour palette (Surma's is monochrome only); thresholds are centred around zero.

## Formulas and algorithms (primary sources)
- B. E. Bayer, "An optimum method for two-level rendition of continuous-tone pictures", IEEE ICC, 1973 — ordered dithering. [PDF in Surma’s repository](https://github.com/surma/surma.dev/blob/master/static/things/ditherpunk/bayer-1973.pdf).
- R. W. Floyd, L. Steinberg, "An adaptive algorithm for spatial greyscale", 1976 — the `floyd` kernel (7/16, 3/16, 5/16, 1/16).
- Bill Atkinson (Apple, MacPaint, 1984) — the `atkinson` kernel (6 neighbours at 1/8 each).
- W3C, **CSS Color Module Level 4**, "Sample code for color conversions" — `srgbToLab()` (sRGB → linear RGB → XYZ D65 → CIELAB): https://www.w3.org/TR/css-color-4/#color-conversion-code

## Reference articles (read, no code taken)
- Surma, "Ditherpunk — The article I wish I had about monochrome image dithering", 2021: https://surma.dev/things/ditherpunk/
- Bramus, "Monochrome Image Dithering Explained": https://bram.us/2021/01/04/monochrome-image-dithering-explained
- Nigel Tao, "Gamma-aware ordered dithering", 2022: https://nigeltao.github.io/blog/2022/gamma-aware-ordered-dithering.html — an idea for later: compute the threshold in linear light.

## Ideas from other projects (no code taken)
- **canvas-dither** (ticky), https://github.com/ticky/canvas-dither — put the result back into an `<img>` instead of showing a `<canvas>`. The repository has no licence → idea only, our own code.
- **ditherjs** 0.10.0 (Daniele Piccone, CC BY-SA 4.0), https://github.com/danielepiccone/ditherjs — palette as an array of `[r,g,b]`, options as `data` attributes. Tried on 2026-11-09 and dropped:
  replaces `<img>` with `<canvas>` (`alt` is lost), selector mode appends `?time` to `src` (the image is downloaded again),
  its Bayer threshold is only added (the image gets lighter), an even `step` skips thresholds.
- **epdoptimize** (paperlesspaper, Apache-2.0), https://github.com/paperlesspaper/epdoptimize — reviewed: strong, but built for e-paper, 140 KB and needs a bundler.
- **dithermark.com** (Allen Garvey), https://comp.graphics/article/dithermark — I found this tool on https://ribo.zone/free/guides/.
- **The Return of Obra Dinn** (Lucas Pope), https://store.steampowered.com/app/653530/Return_of_the_Obra_Dinn/ - My first conscious encounter with the Bayer effect—and a great love of mine.

## Palettes (presets)
Named palettes live in `PRESETS` in `dither.js` (`black-white`, `ink-paper`, `matyushin-ii-10`, `matyushin-ii-11`, `matyushin-ii-11-deep`, `matyushin-iv-28-1-deep`, `matyushin-iv-30-3-light`); use them as `data-palette="matyushin-ii-11"`.
Matyushin presets are named `matyushin-<notebook>-<page>[-<original page order>][-deep|-light]`: notebook number (Roman, lower case), page, original page order if it exists, and `-deep` / `-light` when we added a dark text colour (`#3a2c1c`) / a light base colour (`#f7dfdd`) that is not in Matyushin's table. Both added colours come from our site palette, not from the notebook page in the name: `#f7dfdd` is the base of `matyushin-ii-11` (`--base` in `styles/style.css`), so `-light` mixes notebook II into another notebook's table (e.g. `matyushin-iv-30-3-light`); `#3a2c1c` is our `--ink`.
Source: M. V. Matyushin, "Spravochnik po tsvetu" (Colour Reference Book), 1932 (reprinted 2007), notebook II, pp. 10–11 and notebook IV, pp. 28–30. `matyushin-ii-11` is also the site palette: the same colours and names (`--environment`, `--coupling`, `--base`, `--ink`) live in `styles/style.css`. All colours were picked with an eyedropper — approximate.

## How it works and limitations
- Pixels are read through a `<canvas>`; the result (PNG) goes back into the same `<img>` as a `blob:` URL — assembled in the reader's browser memory, the host has nothing to do.
- Colour matching defaults to Lab (`data-match="rgb"` to opt out); for black-and-white palettes the result is the same, Lab is just slightly slower.
- The image must come **from the same site** and be opened **through a server** (Live Preview, `python3 -m http.server`, Neocities). On `file://` the browser forbids reading pixels — the original stays.
- If the host forbids `blob:` images (CSP policy), the script falls back to the original.
- Linked images keep their normal click behavior. The exported page loads this same script only if an already publishable image is marked for live dithering.
