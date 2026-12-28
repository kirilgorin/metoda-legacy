/*
  dither.js — in-browser image dithering.
  We store one full-colour original; the grain is computed when the page opens
  and put back into the same <img> (alt, "Save image as", drag-and-drop all keep working).
  Click a standalone image: dithered ↔ original. Linked images keep normal navigation.

  Markup:
    <img src="…" alt="…"
         data-dither="bayer"                ← effect: bayer | threshold | noise | atkinson | floyd | mono
         data-palette="matyushin-ii-11"     ← preset name (see PRESETS) or comma-separated colours "#2a2a2a,#fbf9f4"
         data-scale="2"                     ← grain size in source pixels (ignored by mono)
         data-matrix="4"                    ← bayer only: matrix side 2 | 4 | 8
         data-match="rgb"                   ← how to find the nearest colour: lab (default) | rgb
         data-spread="128">                 ← bayer/noise only: threshold strength (default derived from palette)

  For mono, omit data-palette (or set "ink-paper") to use CSS --ink and --paper.
  Use "photo2" with the optional photo-palette.js helper for two image colours.
  Without JS (or on error) the reader sees the plain image.
  Sources: SOURCE.md (page-dither-SOURCE.md in dist). Surma’s MIT notice:
  LICENSE-SURMA.md in source, LICENSE-page-dither-SURMA.md in dist.
  Adapted code is marked "← Surma".
*/

/* ── Palette ───────────────────────────────────────────────────── */

/* Named palettes: data-palette="matyushin-ii-11" instead of a list of colours.
   Matyushin names: matyushin-<notebook>-<page>[-<order on page>][-deep|-light], from
   "Spravochnik po tsvetu", 1932 (see SOURCE.md); "-deep" / "-light" = we added
   a dark text / light base colour that is not in Matyushin's table. */
const PRESETS = {
  "black-white":             "#000000,#ffffff",                  // absolute black and white
  "ink-paper":               "#3a2c1c,#f7dfdd",                  // black-and-white adapted to the layout: dark text, light base
  "matyushin-ii-11":         "#a6c2ae,#d2e1a2,#f7dfdd",          // II, p. 11: environment, coupling, base
  "matyushin-ii-11-deep":    "#a6c2ae,#d2e1a2,#f7dfdd,#3a2c1c",  // same + dark text "ink"
  "matyushin-iv-28-1-deep":  "#a9afb4,#ffd28d,#b1c3c9,#3a2c1c",  // IV, p. 28, no. 1: environment, blue coupling, base + dark text "ink"
  "matyushin-iv-30-3-light": "#75aa9c,#784333,#f16f2a,#f7dfdd",  // IV, p. 30, no. 3: environment, orange coupling, base + light base "paper"
  "matyushin-ii-10":         "#93c1cc,#bfd9f0,#f1bb85",          // II, p. 10: environment, coupling, base
};

/* "matyushin-ii-11" or "#2a2a2a, #fbf9f4" → [[42,42,42], [251,249,244]] */
function parsePalette(str) {
  str = PRESETS[str.trim()] || str;
  return str.split(",").map(hex => {
    const h = hex.trim().replace("#", "");
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  });
}

/* sRGB (0–255) → CIELAB (D65).
   Formulas: CSS Color 4, "Sample code for color conversions":
   remove gamma → linear RGB → XYZ → Lab. */
function srgbToLab([r, g, b]) {
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y =  0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

/* Returns a function "colour → nearest palette colour".
   ← Surma, ditherpunk2/color-worker.js (closestcolors.srgb / .lab):
   the palette is converted to the target space once, up front. */
function makeNearest(palette, space) {
  const to = space === "lab" ? srgbToLab : c => c;
  const target = palette.map(to);
  return (r, g, b) => {
    const c = to([r, g, b]);
    let best = 0, bestDist = Infinity;
    for (let i = 0; i < target.length; i++) {
      const t = target[i];
      const d = (c[0] - t[0]) ** 2 + (c[1] - t[1]) ** 2 + (c[2] - t[2]) ** 2;
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return palette[best];
  };
}

/* ── Bayer matrix ──────────────────────────────────────────────── */

/* ← Surma, ditherpunk/bayer-worker.js: M(2n) = 4·M(n) + [0,3,2,1] per quadrant.
   Each cell holds the "turn" in which that pixel lights up. */
function bayerMatrix(n) {
  if (n === 2) return [[0, 2], [3, 1]];
  const half = n / 2, prev = bayerMatrix(half), base = [[0, 2], [3, 1]];
  return Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) =>
      4 * prev[y % half][x % half] + base[Math.floor(y / half)][Math.floor(x / half)]));
}

/* Turns → thresholds from −0.5 to +0.5, symmetric around zero.
   ditherjs only added its threshold, so images got lighter — not here. */
function thresholdMap(n) {
  return bayerMatrix(n).map(row => row.map(v => (v + 0.5) / (n * n) - 0.5));
}

/* ── Bayer core: one pixel ─────────────────────────────────────────
   r, g, b    — pixel colour (0–255)
   threshold  — threshold from the matrix for this position (−0.5…+0.5)
   spread     — how many colour units the threshold may shift the pixel
   nearest    — function (r, g, b) → [r, g, b] of the nearest palette colour */
function bayerPixel(r, g, b, threshold, spread, nearest) {

  // ── Variant A: classic Bayer — same shift on all three channels (changes lightness only)
  // const t = threshold * spread;          // −0.5…+0.5 → colour units, e.g. −127…+127
  // return nearest(r + t, g + t, b + t);   // shift, then find the nearest palette colour

  // ── Variant B: softer pattern — half the shift, more flat areas, less hatching
  // const t = threshold * spread * 0.5;
  // return nearest(r + t, g + t, b + t);

  // ── Variant D: same as A in one line (no helper variable)
  // return nearest(r + threshold * spread, g + threshold * spread, b + threshold * spread);

  // ── Variant C (chosen): colour moiré — green shifted the opposite way (experiment, not classic)
  const t = threshold * spread;
  return nearest(r + t, g - t, b + t);
}

/* ── Effects ───────────────────────────────────────────────────── *
   Each one receives a buffer px: Float32Array [r,g,b, r,g,b, …] of size w×h
   and overwrites it with palette colours. Float so that diffused error
   can go beyond 0–255 without being clipped too early. */

/* Error-diffusion kernels: [dx, dy, weight]. The current pixel's error
   is handed to neighbours to the right and below (not yet processed). */
const KERNELS = {
  // Floyd & Steinberg, 1976 — distributes all of the error (7+3+5+1 = 16/16)
  floyd: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  // Atkinson, Apple, 1984 — distributes only 6/8: lights and darks "burn out", higher contrast.
  // ← Surma, ditherpunk2/color-worker.js (4×3 atkinson matrix)
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
};

/* ← Surma, ditherpunk2/color-worker.js (matrixErrorDiffusion), simplified to a neighbour list */
function errorDiffusion(px, w, h, nearest, kernel) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const old = [px[i], px[i + 1], px[i + 2]];
      const q = nearest(...old);
      px[i] = q[0]; px[i + 1] = q[1]; px[i + 2] = q[2];
      for (const [dx, dy, wgt] of kernel) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny >= h) continue;  // don't carry error past the row edge
        const j = (ny * w + nx) * 3;
        for (let c = 0; c < 3; c++) px[j + c] += (old[c] - q[c]) * wgt;
      }
    }
  }
}

const EFFECTS = {
  bayer(px, w, h, o) {
    const map = thresholdMap(o.matrix), n = o.matrix;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const q = bayerPixel(px[i], px[i + 1], px[i + 2], map[y % n][x % n], o.spread, o.nearest);
      px[i] = q[0]; px[i + 1] = q[1]; px[i + 2] = q[2];
    }
  },
  // Threshold with no pattern — poster-like flat areas (posterize)
  threshold(px, w, h, o) {
    for (let i = 0; i < px.length; i += 3) px.set(o.nearest(px[i], px[i + 1], px[i + 2]), i);
  },
  // Random threshold — "white noise", grain like photographic film
  noise(px, w, h, o) {
    for (let i = 0; i < px.length; i += 3) {
      const t = (Math.random() - 0.5) * o.spread;
      px.set(o.nearest(px[i] + t, px[i + 1] + t, px[i + 2] + t), i);
    }
  },
  floyd: (px, w, h, o) => errorDiffusion(px, w, h, o.nearest, KERNELS.floyd),
  atkinson: (px, w, h, o) => errorDiffusion(px, w, h, o.nearest, KERNELS.atkinson),
};

/* ── Options from data attributes ──────────────────────────────── */
// Pillow ImageOps.colorize is the reference for mapping black/white onto
// a two-colour ramp. This RGBA implementation is local; it does not copy
// Pillow's code, change alpha, or resample the source.
function monoLuma(r, g, b) { return (299 * r + 587 * g + 114 * b) / 255000; }

function monoPalette(img) {
  function validHex(value) {
    const hex = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    if (/^#[0-9a-f]{3}$/i.test(hex)) return "#" + [...hex.slice(1)].map(c => c.repeat(2)).join("");
    return null;
  }

  const choice = img.dataset.palette?.trim();
  if (choice === "photo2" && typeof photoPalette === "function") {
    const colors = photoPalette(img, 2);
    if (colors.length === 2) {
      return parsePalette(colors.join(",")).sort((a, b) => monoLuma(...a) - monoLuma(...b));
    }
  } else if (choice && choice !== "ink-paper") {
    const colors = (Object.hasOwn(PRESETS, choice) ? PRESETS[choice] : choice).split(",").map(validHex);
    if (colors.length === 2 && colors.every(Boolean)) return parsePalette(colors.join(","));
  }
  const css = getComputedStyle(img.isConnected ? img : document.documentElement);
  const ink = validHex(css.getPropertyValue("--ink")) || "#29302a";
  const paper = validHex(css.getPropertyValue("--paper")) || "#f7f2e9";
  return parsePalette(ink + "," + paper);
}

function mapDuotone(data, [dark, light]) {
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const t = monoLuma(d[i], d[i + 1], d[i + 2]);
    for (let c = 0; c < 3; c++) d[i + c] = Math.round(dark[c] + t * (light[c] - dark[c]));
  }
}

function readOptions(img) {
  const d = img.dataset;
  if (d.dither === "mono") return {effect: "mono", palette: monoPalette(img), scale: 1};
  const palette = parsePalette(d.palette || "#2a2a2a,#fbf9f4");
  const effect = EFFECTS[d.dither] ? d.dither : "bayer";
  const matrix = [2, 4, 8].includes(Number(d.matrix)) ? Number(d.matrix) : 4;
  return {
    effect, matrix, palette,
    scale: Math.max(1, Number(d.scale) || 1),
    // The more colours, the smaller the step between them — and the weaker the threshold needs to be
    spread: Number(d.spread) || 255 / (palette.length - 1),
    // Lab by default: "nearest" as the eye sees it; rgb is the opt-out
    nearest: makeNearest(palette, d.match === "rgb" ? "rgb" : "lab"),
  };
}

/* ── Image → dither → back into the same <img> ─────────────────── */
function renderDitherCanvas(img, o) {
  // For dithering, each canvas pixel may represent a larger source grain.
  // Mono always uses one output pixel per source pixel.
  const w = Math.max(1, Math.round(img.naturalWidth / o.scale));
  const h = Math.max(1, Math.round(img.naturalHeight / o.scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  if (o.effect === "mono") {
    mapDuotone(data, o.palette);
  } else {
    // RGBA (0–255, integers) → RGB (float), run the effect, write back.
    const px = new Float32Array(w * h * 3);
    for (let i = 0, j = 0; i < data.data.length; i += 4, j += 3) px.set(data.data.subarray(i, i + 3), j);
    EFFECTS[o.effect](px, w, h, o);
    for (let i = 0, j = 0; i < data.data.length; i += 4, j += 3) data.data.set(px.subarray(j, j + 3), i);
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

async function encodeDitherPng(canvas) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not encode image");
  return blob;
}

function renderDitherBlob(img, o) {
  return encodeDitherPng(renderDitherCanvas(img, o));
}

async function ditherImage(img) {
  const o = readOptions(img);
  const original = img.currentSrc || img.src;
  const w = img.naturalWidth, h = img.naturalHeight;
  let processed = URL.createObjectURL(await renderDitherBlob(img, o));

  img.width = w;
  img.height = h;
  let showingEffect = true;
  const show = on => {
    showingEffect = on;
    img.src = on ? processed : original;
    img.classList.toggle("is-dithered", on && o.effect !== "mono");
  };
  img.addEventListener("error", () => img.src !== original && show(false));
  if (!img.closest("a")) {
    img.addEventListener("click", () => show(!showingEffect));
    img.title = "click: processed ↔ original";
  }
  show(true);

  // The configurator edits CSS palette variables live. Always reprocess
  // the original (never a previously recoloured version of the image).
  if (img.isConnected && o.effect === "mono" && (!img.dataset.palette || img.dataset.palette === "ink-paper")) {
    let paletteKey = String(o.palette), revision = 0, source;
    const refresh = async () => {
      if (!img.isConnected) { observer.disconnect(); URL.revokeObjectURL(processed); return; }
      const opt = readOptions(img), key = String(opt.palette);
      if (key === paletteKey) return;
      paletteKey = key;
      const run = ++revision;
      try {
        if (!source) {
          source = new Image();
          source.src = original;
        }
        await source.decode();
        const png = await renderDitherBlob(source, opt);
        if (run !== revision) return;
        const old = processed;
        processed = URL.createObjectURL(png);
        if (showingEffect) show(true);
        URL.revokeObjectURL(old);
      } catch {
        if (run === revision) paletteKey = null;
      }
    };
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    refresh();
  }
}

/* naturalWidth is 0 until loaded — wait for load */
document.querySelectorAll("img[data-dither]").forEach(img => {
  const run = () => requestAnimationFrame(() => ditherImage(img).catch(e => console.warn("dither:", img.src, e)));
  if (img.complete && img.naturalWidth) run();
  else img.addEventListener("load", run, { once: true });
});
