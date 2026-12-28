const root = document.documentElement;
const block = document.getElementById("active-page-block");
const radioScope = name => name === "bg" ? root : block;

const editorTape = document.getElementById("editor-tape");
const tapeSeam = document.getElementById("tape-seam");

function keepTapeSeamAt(previousTop, keepVisible = false) {
  let target = previousTop;
  if (keepVisible) {
    const buttonHalf = tapeSeam.firstElementChild.offsetHeight / 2;
    const inset = Math.min(window.innerHeight / 2, buttonHalf + .5 * parseFloat(getComputedStyle(root).fontSize));
    target = Math.min(window.innerHeight - inset, Math.max(inset, target));
  }
  const shift = tapeSeam.getBoundingClientRect().top - target;
  if (shift) window.scrollBy({top: shift, behavior: "instant"});
}
// Adapted from this site's Brownfield/lab/bayer/demo.html: radio groups set data-* on their styling scope.
document.addEventListener("change", (e) => {
  if (e.target.type !== "radio") return;
  radioScope(e.target.name).dataset[e.target.name] = e.target.value;
});

const thinFrameStyle = document.getElementById("thin-frame-style");
const bayerFrameSettings = document.getElementById("bayer-frame-settings");
const thinFrameStatus = document.getElementById("thin-frame-status");
const borderSources = new Map();
let borderRenderRevision = 0;

// Border assets and nine-slice values: Broider by Max Bittker, https://maxbittker.github.io/broider/
// and Ribo Zone, https://ribo.zone/free/snippets/borders (see borders/SOURCE.md).
function configureThinFrame(scope, option) {
  const {value, dataset: {slice, repeat = "round", originalColor}} = option;
  scope.classList.toggle("no-wrapper-frame", value === "none");
  scope.toggleAttribute("data-frame-original-color", originalColor !== undefined);
  if (slice || value === "receipt") scope.dataset.thinFrame = value;
  else delete scope.dataset.thinFrame;

  for (const [name, setting] of [
    ["--thin-frame-image", slice && value !== "construction" && 'url("' + frameImageUrl(value) + '")'],
    ["--thin-frame-slice", slice],
    ["--thin-frame-repeat", slice && repeat]
  ]) {
    if (setting) scope.style.setProperty(name, setting);
    else scope.style.removeProperty(name);
  }
}

function frameImageUrl(value) {
  return new URL("borders/" + value + ".png", document.baseURI).href;
}

async function paintThinFrame(scope, isCurrent = () => true) {
  const value = scope.dataset.thinFrame;
  if (!value || ["construction", "receipt", "notepaper"].includes(value)) return;
  if (!borderSources.has(value)) {
    const image = new Image();
    image.src = frameImageUrl(value);
    borderSources.set(value, image.decode().then(() => image).catch(error => {
      borderSources.delete(value);
      throw error;
    }));
  }
  const image = await borderSources.get(value);
  if (!isCurrent()) return;
  const css = getComputedStyle(scope);
  const color = name => hexColor(css.getPropertyValue("--" + name).trim());
  const pattern = makeStyledThinFrame(image, css.getPropertyValue("--thin-frame-slice").trim(), {
    style: value, ink: color("ink"), canvas: color("canvas"),
    originalColor: scope.hasAttribute("data-frame-original-color")
  });
  scope.style.setProperty("--thin-frame-image", 'url("' + pattern + '")');
}

async function updateThinFrame({pinSeam = false} = {}) {
  const seamTop = pinSeam ? tapeSeam.getBoundingClientRect().top : null;
  const revision = ++borderRenderRevision;
  const option = thinFrameStyle.selectedOptions[0];
  bayerFrameSettings.hidden = option.value !== "bayer";
  thinFrameStatus.textContent = "";
  configureThinFrame(block, option);
  if (pinSeam) keepTapeSeamAt(seamTop, true);
  try {
    await paintThinFrame(block, () => revision === borderRenderRevision);
  } catch {
    if (revision !== borderRenderRevision) return;
    const fallbackTop = tapeSeam.getBoundingClientRect().top;
    configureThinFrame(block, thinFrameStyle.querySelector('[value="bayer"]'));
    thinFrameStatus.textContent = "Не удалось открыть узор. Показан Байер.";
    if (pinSeam) keepTapeSeamAt(fallbackTop, true);
  }
}

function paintPlacedFrame(scope) {
  paintThinFrame(scope).catch(() => { /* Keep the shared original as a fallback. */ });
}
thinFrameStyle.addEventListener("change", () => updateThinFrame({pinSeam: true}));
const matToggle = document.getElementById("mat-toggle");
const matSettings = document.getElementById("mat-settings");
const matWidth = document.getElementById("mat-width");
const toggle = document.getElementById("no-masks-toggle");
const radios = [...document.querySelectorAll(".settings input[type=radio]")];
const paletteInputs = [...document.querySelectorAll(".palette input")];
const settingsStatus = document.getElementById("settings-status");
// Keep the old storage keys so the renamed editor can still read saved settings.
const settingsKey = "metoda-bayer-mat-settings";
const paletteKey = "metoda-bayer-mat-palette";

// File preview reference (object URLs): MDN's File API example,
// https://github.com/mdn/content/blob/main/files/en-us/web/api/file_api/using_files_from_web_applications/index.md
// IndexedDB is kept for restoring or deleting wallpaper saved by older versions.
// The original Blob stays in the browser; it is not uploaded to a server.
const backgroundTile = document.getElementById("background-tile");
const customTile = backgroundTile.querySelector('[value="custom"]');
const fallbackWallpaperUrl = new URL("backgrounds/attachement-issues.jpeg", document.baseURI).href;
let presetTile = "ribo";
let preferCustomWallpaper = true;
const wallpaperInput = document.getElementById("wallpaper-file");
const wallpaperReset = document.getElementById("wallpaper-reset");
const wallpaperProcessing = document.getElementById("wallpaper-processing");
const wallpaperStatus = document.getElementById("wallpaper-status");
const exportSettings = document.getElementById("export-settings");
const exportForm = document.getElementById("export-form");
const exportName = document.getElementById("export-name");
const exportSubmit = document.getElementById("export-submit");
const exportCancel = document.getElementById("export-cancel");

function syncExportControls() {
  exportSettings.disabled = exportSubmit.disabled = wallpaperLoading || exporting;
  exportName.disabled = exportCancel.disabled = exporting;
}
const wallpaperDither = document.getElementById("wallpaper-dither");
const wallpaperPalette = document.getElementById("wallpaper-palette");
// Fixed RGB colors supplied by Kirill in the demo's browser annotation.
const wallpaperRgb8 = ["#000000", "#00FFFF", "#FF00FF", "#FFFF00",
  "#00FF00", "#0000FF", "#FF0000", "#FFFFFF"];
const wallpaperPhotoCounts = new Map([["photo", 8], ["photo4", 4]]);
const wallpaperGrain = document.getElementById("wallpaper-grain");
const ditherStatus = document.getElementById("wallpaper-dither-status");
const wallpaperLayer = document.getElementById("wallpaper-preview");
let wallpaperTile = null;
let wallpaperPaintFrame = 0;
let renderRevision = 0;
let wallpaperPreviewReady = Promise.resolve(null);
let wallpaper = null;
let wallpaperUrl = null;
let wallpaperRevision = 0;
let wallpaperLoading = false;
let exporting = false;

async function wallpaperStorage(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("metoda-bayer-mat-wallpaper", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("images", mode);
      const request = operation(transaction.objectStore("images"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

function paintWallpaperLayer() {
  wallpaperPaintFrame = 0;
  if (!wallpaperTile || root.classList.contains("no-masks")) return;
  const { tile, width, height, pixelated } = wallpaperTile;
  const w = wallpaperLayer.clientWidth, h = wallpaperLayer.clientHeight;
  if (!w || !h) return;
  const deviceW = Math.round(w * devicePixelRatio), deviceH = Math.round(h * devicePixelRatio);
  if (wallpaperLayer.width !== deviceW) wallpaperLayer.width = deviceW;
  if (wallpaperLayer.height !== deviceH) wallpaperLayer.height = deviceH;
  const ctx = wallpaperLayer.getContext("2d");
  ctx.setTransform(deviceW / w, 0, 0, deviceH / h, 0, 0);
  ctx.imageSmoothingEnabled = !pixelated;
  ctx.clearRect(0, 0, w, h);
  const pattern = ctx.createPattern(tile, "repeat");
  // Match a CSS wallpaper's document origin and original tile size on scroll.
  pattern.setTransform(new DOMMatrix().translate(-scrollX, -scrollY).scale(width / tile.width, height / tile.height));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
}

function queueWallpaperPaint() {
  if (wallpaperTile && !wallpaperPaintFrame) wallpaperPaintFrame = requestAnimationFrame(paintWallpaperLayer);
}
window.addEventListener("scroll", queueWallpaperPaint, { passive: true });
window.addEventListener("resize", queueWallpaperPaint);
window.visualViewport?.addEventListener("resize", queueWallpaperPaint);

function showWallpaper(url, preview = null) {
  wallpaperTile = preview;
  wallpaperLayer.hidden = !preview;
  if (url) root.style.setProperty("--wallpaper-image", 'url("' + url + '")');
  else root.style.removeProperty("--wallpaper-image");
  if (preview) root.style.setProperty("--wallpaper-size", preview.width + "px " + preview.height + "px");
  else root.style.removeProperty("--wallpaper-size");
  root.classList.toggle("wallpaper-dithered", Boolean(preview?.pixelated));
  queueWallpaperPaint();
}

// dither.js comes from this site's Greenfield version; the demo and exported pages share it.
// Its adapted code and algorithm sources are credited in ../bayer-dither/SOURCE.md.
// The adapter below uses an offscreen image and applies the result to this demo's CSS background.
function activeWallpaperUrl() {
  return backgroundTile.value === "custom" ? wallpaperUrl ?? fallbackWallpaperUrl : null;
}

function syncWallpaperControls() {
  const photoVisible = Boolean(activeWallpaperUrl()) && !root.classList.contains("no-masks");
  const mono = wallpaperDither.value === "mono";
  wallpaperProcessing.hidden = wallpaperDither.disabled = !photoVisible;
  wallpaperPalette.closest("label").hidden = wallpaperPalette.disabled = !photoVisible || wallpaperDither.value === "off";
  wallpaperGrain.closest("label").hidden = wallpaperGrain.disabled = wallpaperPalette.disabled || mono;
  for (const option of wallpaperPalette.options) {
    option.hidden = option.disabled = option.value !== "duotone" && (mono !== (option.value === "photo2"));
  }
  if (wallpaperPalette.selectedOptions[0]?.disabled) wallpaperPalette.value = "duotone";
  wallpaperReset.hidden = wallpaperReset.disabled = !photoVisible || !wallpaper;
}

function queueWallpaperDither() {
  syncWallpaperControls();
  const revision = ++renderRevision;
  // Only the latest settings paint the preview. Export waits for that same bitmap.
  wallpaperPreviewReady = new Promise(resolve => setTimeout(resolve, 140))
    .then(() => renderWallpaper(revision));
}

async function renderWallpaper(revision) {
  if (revision !== renderRevision) return;
  const original = activeWallpaperUrl();
  const effect = wallpaperDither.value;
  ditherStatus.textContent = "";
  if (!original || effect === "off") {
    showWallpaper(original);
    return;
  }
  ditherStatus.textContent = "Обрабатываю обои…";
  const img = new Image();
  img.src = original;
  try {
    await img.decode();
    if (revision !== renderRevision) return;
    const {naturalWidth: width, naturalHeight: height} = img;
    // Keep the selected grain, except when the image is smaller than one grain.
    const scale = effect === "mono" ? 1 : Math.min(Number(wallpaperGrain.value), width, height);
    const fullHex = value => value.length === 4 ? "#" + [...value.slice(1)].map(c => c + c).join("") : value;
    const paletteChoice = wallpaperPalette.value;
    const photoCount = wallpaperPhotoCounts.get(paletteChoice);
    const palette = paletteChoice === "photo2" ? ["photo2"] : photoCount ? photoPalette(img, photoCount)
      : paletteChoice === "rgb8" ? wallpaperRgb8
      : ["--ink", "--paper"].map(name => fullHex(root.style.getPropertyValue(name)));
    if (palette.length < 2 && paletteChoice !== "photo2") {
      showWallpaper(original);
      ditherStatus.textContent = "На фото меньше двух различимых цветов. Показан оригинал.";
      return;
    }
    Object.assign(img.dataset, {dither: effect, palette: palette.join(","), scale: String(scale)});
    const tile = renderDitherCanvas(img, readOptions(img));
    // Keep the original display size even if the grain reduced the bitmap.
    showWallpaper(null, {tile, width, height, pixelated: effect !== "mono"});
    ditherStatus.textContent = "";
    let png;
    return {getPng: () => png ??= encodeDitherPng(tile).catch(error => {
      png = null;
      throw error;
    })};
  } catch {
    if (revision === renderRevision) {
      showWallpaper(original);
      ditherStatus.textContent = "Не удалось обработать обои. Показан оригинал.";
    }
  }
}

function applyWallpaper(file, url = file ? URL.createObjectURL(file) : null) {
  if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
  wallpaper = file;
  wallpaperUrl = url;
  const keepCustom = preferCustomWallpaper && (url || backgroundTile.value === "custom");
  updateBackgroundTile(keepCustom ? "custom" : presetTile);
  wallpaperStatus.textContent = file?.name ?? "";
}

const backgroundClasses = [...backgroundTile.options]
  .filter(option => option !== customTile).map(option => "bg-" + option.value);

function updateBackgroundTile(value) {
  backgroundTile.value = value;
  const custom = value === "custom";
  root.classList.remove(...backgroundClasses);
  if (!custom) root.classList.add("bg-" + value);
  root.classList.toggle("has-wallpaper", custom);
  showWallpaper(activeWallpaperUrl());
  queueWallpaperDither();
}

backgroundTile.addEventListener("change", () => {
  preferCustomWallpaper = backgroundTile.value === "custom";
  if (!preferCustomWallpaper) presetTile = backgroundTile.value;
  updateBackgroundTile(backgroundTile.value);
});

wallpaperStorage("readonly", store => store.get("wallpaper")).then(file => {
  if (wallpaperRevision === 0 && file instanceof Blob) applyWallpaper(file);
}).catch(() => { /* Keep the default background if browser storage is unavailable. */ });

wallpaperInput.addEventListener("change", async () => {
  const [file] = wallpaperInput.files;
  wallpaperInput.value = "";
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) {
    wallpaperStatus.textContent = "Выберите PNG, JPEG, WebP, GIF или AVIF.";
    return;
  }
  const revision = ++wallpaperRevision;
  wallpaperLoading = true;
  syncExportControls();
  syncWallpaperControls();
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (revision === wallpaperRevision) {
      preferCustomWallpaper = true;
      applyWallpaper(file, url);
    } else URL.revokeObjectURL(url);
  } catch {
    URL.revokeObjectURL(url);
    if (revision === wallpaperRevision) {
      wallpaperStatus.textContent = "Не удалось открыть картинку.";
    }
  } finally {
    if (revision === wallpaperRevision) {
      wallpaperLoading = false;
      syncExportControls();
    }
  }
});

wallpaperReset.addEventListener("click", () => {
  wallpaperRevision++;
  applyWallpaper(null);
  wallpaperLoading = false;
  syncExportControls();
  wallpaperStorage("readwrite", store => store.delete("wallpaper")).catch(() => {
    wallpaperStatus.textContent = "Не удалось удалить обои, сохранённые в браузере.";
  });
  settingsStatus.textContent = "";
});

function applyMatWidth() {
  const valid = matWidth.validity.valid;
  matWidth.setAttribute("aria-invalid", String(!valid));
  if (!valid) return;
  if (matWidth.value === "") block.style.removeProperty("--mat-width");
  else block.style.setProperty("--mat-width", matWidth.valueAsNumber + "rem");
}

function setMatVisible(showMat) {
  block.classList.toggle("has-mat", showMat);
  matSettings.hidden = !showMat;
  matToggle.setAttribute("aria-expanded", String(showMat));
  matToggle.textContent = showMat ? "Убрать паспарту" : "Добавить паспарту";
}

matToggle.addEventListener("click", () => {
  const seamTop = tapeSeam.getBoundingClientRect().top;
  setMatVisible(matSettings.hidden);
  keepTapeSeamAt(seamTop, true);
});

tapeSeam.addEventListener("click", event => {
  const button = event.target.closest("[data-tear]");
  if (!button) return;
  const seamTop = tapeSeam.getBoundingClientRect().top;
  // Leave the styled shell behind and reuse the one working panel and its controls.
  const placed = block.cloneNode(false);
  placed.removeAttribute("id");
  placed.classList.add("page-block");
  const mat = block.firstElementChild.cloneNode(false);
  const surface = block.querySelector(".container");
  const piece = surface.cloneNode(false);
  const rem = parseFloat(getComputedStyle(root).fontSize);
  piece.style.minBlockSize = surface.getBoundingClientRect().height / rem + "rem";
  mat.append(piece);
  placed.append(mat);
  configureThinFrame(placed, thinFrameStyle.selectedOptions[0]);
  editorTape.before(placed);
  paintPlacedFrame(placed);

  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const direction = button.dataset.tear === "left" ? -1 : 1;
    placed.animate([
      {transform: "translateY(.5rem)"},
      {transform: `translateY(-.3rem) rotate(${direction * 1.5}deg)`, offset: .4},
      {transform: "none"}
    ], {duration: 320, easing: "ease-out"});
  }

  thinFrameStyle.value = "receipt";
  for (const radio of radios) {
    if (radioScope(radio.name) !== block) continue;
    radio.checked = radio.defaultChecked;
    if (radio.checked) block.dataset[radio.name] = radio.value;
  }
  matWidth.value = "";
  applyMatWidth();
  setMatVisible(false);
  updateThinFrame();
  settingsStatus.textContent = "";
  thinFrameStyle.focus({preventScroll: true});
  // Compensate for the new sheet before the browser paints the next frame.
  keepTapeSeamAt(seamTop);
});

// Brownfield/public/bayer-lab.html
function applyNoMasks(on) {
  root.classList.toggle("no-masks", on);
  toggle.setAttribute("aria-pressed", String(on));
  syncWallpaperControls();
  if (!on) queueWallpaperPaint();
}

function hexColor(value) {
  const hex = typeof value === "string" ? value.trim().replace(/^#/, "") : "";
  return /^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(hex) ? "#" + hex : null;
}

// Local storage with a safe fallback, following Brownfield/public/palette.js.
function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {};
  }
}

const saved = readSaved(settingsKey);
if ([...backgroundTile.options].some(option => option !== customTile && option.value === saved.backgroundTile)) {
  presetTile = saved.backgroundTile;
}
preferCustomWallpaper = saved.useCustomWallpaper !== false;
const savedPalette = saved.palette ?? readSaved(paletteKey);
const savedThinFrame = saved.hideWrapperFrame === true ? "none"
  : saved.thinFrameStyle === "untitled" ? "kitten" : saved.thinFrameStyle;
if ([...thinFrameStyle.options].some(option => option.value === savedThinFrame)) {
  thinFrameStyle.value = savedThinFrame;
}
if ([...wallpaperDither.options].some(option => option.value === saved.wallpaperDither)) {
  wallpaperDither.value = saved.wallpaperDither;
}
if ([...wallpaperPalette.options].some(option => option.value === saved.wallpaperPalette)) {
  wallpaperPalette.value = saved.wallpaperPalette;
}
if ([...wallpaperGrain.options].some(option => option.value === saved.wallpaperGrain)) {
  wallpaperGrain.value = saved.wallpaperGrain;
}
updateBackgroundTile(presetTile);
wallpaperDither.addEventListener("change", queueWallpaperDither);
wallpaperPalette.addEventListener("change", queueWallpaperDither);
wallpaperGrain.addEventListener("change", queueWallpaperDither);
for (const radio of radios) {
  if (saved.radios?.[radio.name] === radio.value) radio.checked = true;
}
for (const radio of radios.filter(radio => radio.checked)) {
  radioScope(radio.name).dataset[radio.name] = radio.value;
}
if (typeof saved.matWidth === "number") matWidth.value = String(saved.matWidth);
if (!matWidth.validity.valid) matWidth.value = "";
applyMatWidth();
matWidth.addEventListener("input", applyMatWidth);
window.addEventListener("pageshow", applyMatWidth);
applyNoMasks(saved.noMasks === true);
toggle.addEventListener("click", () => {
  applyNoMasks(!root.classList.contains("no-masks"));
  settingsStatus.textContent = "";
});
document.querySelector(".page-layout").addEventListener("change", () => {
  settingsStatus.textContent = "";
});

function colorInputAffectsWallpaper(input) {
  return backgroundTile.value === "custom" && wallpaperDither.value !== "off" &&
    (wallpaperPalette.value === "duotone" || (wallpaperDither.value === "mono" && wallpaperPalette.value === "photo2")) &&
    ["ink", "paper"].includes(input.name) && hexColor(input.value);
}

for (const input of paletteInputs) {
  const savedColor = hexColor(savedPalette?.[input.name]);
  if (savedColor) input.value = savedColor;

  function paint() {
    const color = hexColor(input.value);
    input.setAttribute("aria-invalid", String(!color));
    input.title = color ? "" : "Введите HEX, например #abc или #aabbcc";
    // Keep the last valid color while a replacement is being typed.
    if (color) root.style.setProperty("--" + input.name, color);
  }
  input.addEventListener("input", () => {
    paint();
    if (colorInputAffectsWallpaper(input)) queueWallpaperDither();
    if (["ink", "canvas"].includes(input.name) && hexColor(input.value)) {
      if (thinFrameStyle.value !== "notepaper") updateThinFrame();
      document.querySelectorAll(".page-layout > .page-block").forEach(paintPlacedFrame);
    }
    settingsStatus.textContent = "";
  });
  paint();
}

updateThinFrame();

function readExportName() {
  const name = exportName.value.trim().replace(/\.html$/i, "").toLowerCase();
  const reserved = /^(?:index|con|prn|aux|nul|com[1-9]|lpt[1-9])$/;
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(name) || reserved.test(name)) {
    exportName.setAttribute("aria-invalid", "true");
    settingsStatus.textContent = name === "index"
      ? "Имя index занято. Введи другое."
      : "Введи до 63 латинских букв, цифр, дефисов или подчёркиваний. Например, murchat.";
    exportName.focus();
    return null;
  }
  exportName.removeAttribute("aria-invalid");
  return name;
}

async function exportSettingsPage(event) {
  event.preventDefault();
  if (wallpaperLoading || exporting) return;
  const pageName = readExportName();
  if (!pageName) return;
  const invalid = paletteInputs.find(input => !hexColor(input.value));
  if (invalid) {
    settingsStatus.textContent = "Проверьте HEX-цвет " + invalid.name;
    invalid.focus();
    return;
  }

  exporting = true;
  syncExportControls();
  settingsStatus.textContent = "Готовлю ZIP…";
  const plainMode = root.classList.contains("no-masks");
  const revision = wallpaperRevision;
  const render = renderRevision;
  const isCustom = !plainMode && backgroundTile.value === "custom";
  const isDithered = isCustom && wallpaperDither.value !== "off";
  try {
    const preview = isDithered ? await wallpaperPreviewReady : null;
    if (revision !== wallpaperRevision || render !== renderRevision ||
        root.classList.contains("no-masks") !== plainMode) {
      throw new Error("Настройки изменились. Нажмите «Экспортировать» ещё раз.");
    }
    let wallpaperBlob;
    if (isDithered) {
      if (!preview) {
        throw new Error("Не получилось обработать обои. Измените настройки или выберите «Без обработки».");
      }
      wallpaperBlob = await preview.getPng();
    } else if (isCustom) {
      let source = wallpaper;
      if (!source) {
        const response = await fetch(fallbackWallpaperUrl);
        if (!response.ok) throw new Error("Не удалось открыть стандартное изображение.");
        source = await response.blob();
      }
      wallpaperBlob = await wallpaperAsPng(source);
    }
    if (revision !== wallpaperRevision || render !== renderRevision ||
        root.classList.contains("no-masks") !== plainMode) {
      throw new Error("Настройки изменились. Нажмите «Экспортировать» ещё раз.");
    }
    await downloadPageZip({
      root, pageName, wallpaperBlob, isDithered,
      isMonochrome: isDithered && wallpaperDither.value === "mono"
    });
    settingsStatus.textContent = "ZIP готов к скачиванию.";
  } catch (error) {
    settingsStatus.textContent = error.message || "Не удалось подготовить ZIP.";
  } finally {
    exporting = false;
    syncExportControls();
  }
}

exportSettings.addEventListener("click", () => {
  exportSettings.hidden = true;
  exportSettings.setAttribute("aria-expanded", "true");
  exportForm.hidden = false;
  settingsStatus.textContent = "";
  exportName.focus();
  exportName.select();
});
function closeExportForm() {
  if (exporting) return;
  exportForm.hidden = true;
  exportSettings.hidden = false;
  exportSettings.setAttribute("aria-expanded", "false");
  exportName.removeAttribute("aria-invalid");
  settingsStatus.textContent = "";
  exportSettings.focus();
}
exportName.addEventListener("input", () => {
  exportName.removeAttribute("aria-invalid");
  settingsStatus.textContent = "";
});
exportCancel.addEventListener("click", closeExportForm);
exportForm.addEventListener("keydown", event => {
  if (event.key === "Escape") closeExportForm();
});
exportForm.addEventListener("submit", exportSettingsPage);
