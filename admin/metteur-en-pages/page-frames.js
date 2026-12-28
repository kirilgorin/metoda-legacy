// Standalone pages recolor shared PNG frames; no editor or ZIP code is needed.
(() => {
  const root = document.documentElement;
  if (root.classList.contains("no-masks")) return;
  const scriptUrl = document.currentScript.src;
  const images = new Map();
  for (const scope of [root, ...document.querySelectorAll(".page-layout > .page-block[data-thin-frame]")]) {
    const style = scope.dataset.thinFrame;
    if (!style || !/^[a-z0-9-]+$/.test(style) || ["construction", "receipt", "notepaper"].includes(style)) continue;
    const css = getComputedStyle(scope);
    const slice = css.getPropertyValue("--thin-frame-slice").trim();
    if (!slice) continue;
    if (!images.has(style)) {
      const image = new Image();
      image.src = new URL("../styles/pages/borders/" + style + ".png", scriptUrl).href;
      images.set(style, image.decode().then(() => image));
    }
    images.get(style).then(image => {
      const hex = name => {
        const value = css.getPropertyValue(name).trim();
        return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : null;
      };
      const pattern = makeStyledThinFrame(image, slice, {
        style, ink: hex("--ink"), canvas: hex("--canvas"), originalColor: scope.hasAttribute("data-frame-original-color")
      });
      scope.style.setProperty("--thin-frame-image", 'url("' + pattern + '")');
    }).catch(() => { /* Keep the shared original if rendering isn't available. */ });
  }
})();
