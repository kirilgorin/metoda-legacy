/* JSZip 3.10.1 (MIT) only packages the files; see vendor/SOURCE.md.
   ZIP API: https://stuk.github.io/jszip/documentation/api_jszip/generate_async.html */
async function downloadPageZip({root, pageName, wallpaperBlob, isDithered, isMonochrome}) {
  // Unpack this ZIP in dist/pages/ to create dist/pages/<pageName>/.
  const pageDir = "pages/" + pageName + "/";
  const fromPage = path => "../../" + path;
  const pageAsset = name => pageName + "-" + name;
  const zip = new JSZip();
  const files = zip.folder(pageName);
  const page = document.implementation.createHTMLDocument();
  page.documentElement.lang = "ru";
  const sourceContent = document.getElementById("page-content");
  page.title = sourceContent.getAttribute("aria-label") || "Страница";

  const charset = page.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  page.head.prepend(charset);
  const viewport = page.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  page.head.append(viewport);
  for (const path of ["styles/nunito.css", "styles/pages/pages.css"]) {
    const link = page.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("href", fromPage(path));
    page.head.append(link);
  }

  const target = page.documentElement;
  if (root.dataset.bg) target.dataset.bg = root.dataset.bg;
  for (const name of root.classList) {
    if (name.startsWith("bg-") || name === "no-masks") {
      target.classList.add(name);
    }
  }
  for (const name of ["--ink", "--paper", "--canvas", "--text"]) {
    const value = root.style.getPropertyValue(name);
    if (value) target.style.setProperty(name, value);
  }

  // Unregistered CSS variables resolve URLs where the property uses them:
  // styles/pages/pages.css. Keep these links relative so nested previews work too.
  const pageAssetUrl = path => `url("../../${path}")`;

  if (wallpaperBlob) {
    const path = pageAsset(isMonochrome ? "wallpaper-monochrome.png" : isDithered ? "wallpaper-dithered.png" : "wallpaper.png");
    files.file(path, wallpaperBlob, {compression: "STORE"});
    target.classList.add("has-wallpaper");
    target.style.setProperty("--wallpaper-image", pageAssetUrl(pageDir + path));
    if (isDithered) {
      if (!isMonochrome) target.classList.add("wallpaper-dithered");
      target.style.setProperty("--wallpaper-size", root.style.getPropertyValue("--wallpaper-size"));
    }
  }

  const main = page.createElement("main");
  main.className = "page-layout";
  const content = page.importNode(sourceContent, true);
  content.removeAttribute("id");
  // A published site asset keeps its original URL and opts in to live dithering
  // with data-dither. Never export the demo's temporary blob URL.
  let liveDither = false, livePhotoPalette = false;
  for (const img of content.querySelectorAll("img")) {
    const siteAsset = img.dataset.siteAsset;
    if (siteAsset) {
      if (!/^media\/(?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(siteAsset)) {
        throw new Error("Для живого дизеринга нужен локальный файл из media/.");
      }
      img.setAttribute("src", fromPage(siteAsset));
      delete img.dataset.siteAsset;
      if (img.hasAttribute("data-dither")) liveDither = true;
      if (img.dataset.dither === "mono" && img.dataset.palette === "photo2") livePhotoPalette = true;
    } else {
      img.removeAttribute("data-dither");
      if (img.getAttribute("src")?.startsWith("blob:")) {
        throw new Error("Сначала подготовьте изображение для экспорта.");
      }
    }
    img.classList.remove("is-dithered");
    if (img.getAttribute("class") === "") img.removeAttribute("class");
    if (["click: dithered ↔ original", "click: processed ↔ original"].includes(img.title)) img.removeAttribute("title");
  }
  if (livePhotoPalette) {
    const script = page.createElement("script");
    script.setAttribute("src", fromPage("scripts/page-photo-palette.js"));
    script.defer = true;
    page.head.append(script);
  }
  if (liveDither) {
    const script = page.createElement("script");
    script.setAttribute("src", fromPage("scripts/page-dither.js"));
    script.defer = true;
    page.head.append(script);
  }
  // Export placed shells and their frame settings, not the working panel.
  let liveFrames = false;
  for (const draft of document.querySelectorAll(".page-layout > .page-block")) {
    const section = page.importNode(draft, true);
    section.style.removeProperty("--thin-frame-image");
    const frame = section.dataset.thinFrame;
    if (frame && /^[a-z0-9-]+$/.test(frame) && !["construction", "receipt"].includes(frame)
        && !target.classList.contains("no-masks")) {
      section.style.setProperty("--thin-frame-image", pageAssetUrl("styles/pages/borders/" + frame + ".png"));
      if (frame !== "notepaper") liveFrames = true;
    }
    main.append(section);
  }
  if (liveFrames) {
    const script = page.createElement("script");
    script.setAttribute("src", fromPage("scripts/page-frames.js"));
    script.defer = true;
    page.head.append(script);
  }
  main.append(content);
  page.body.append(main);
  // Serialize the new document, never the demo controls or its live object URLs.
  const newline = "\n";
  const html = "<!doctype html>" + newline + page.documentElement.outerHTML
    .replace(/><(head|body|\/html)([ >])/g, ">" + newline + "<$1$2")
    .replace(/><(meta|title|link|script|\/head|main|\/body)([ >])/g, ">" + newline + "<$1$2") + newline;
  files.file(pageName + ".html", html);
  const blob = await zip.generateAsync({type: "blob", compression: "DEFLATE"});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = pageName + ".zip";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function wallpaperAsPng(blob) {
  // Without dithering, still export a freshly encoded bitmap, not the uploaded file.
  const image = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("Не удалось сохранить обои как PNG.");
    return png;
  } finally {
    image.close();
  }
}
