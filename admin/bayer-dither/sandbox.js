(() => {
  const byId = id => document.getElementById(id);
  const preset = byId("palette");
  const source = byId("image-source");
  const file = byId("image-file");
  const effect = byId("effect");
  const grain = byId("grain");
  const matrix = byId("matrix");
  const dark = byId("dark");
  const light = byId("light");
  const img = byId("image-original");
  const output = byId("image-result");
  const save = byId("save-png");
  const status = byId("dither-status");
  const exportSettings = byId("export-settings");
  let name = "image";
  let renderedSettings;
  let localUrl;
  let loadId = 0;
  let ready = false;
  let redraw;

  const labPresets = {"sunflowers": "#020202,#430001,#23241c,#1c2d55,#4c432b,#74330d,#364f5e,#85533b,#b03e1d,#7c744c,#ac6c4b,#6c9eb9,#ada6a4,#d3ac54,#e4cb84,#dde2e4"}; // From sunflowers.json.
  preset.add(new Option("Подсолнухи · 16 цветов", "sunflowers"));

  for (const key of Object.keys(PRESETS)) {
    if (key !== "ink-paper") preset.add(new Option(key, key));
  }

  function settings() {
    const mono = effect.value === "mono";
    grain.disabled = mono;
    matrix.disabled = effect.value !== "bayer";
    byId("custom-palette").hidden = preset.value !== "custom";
    for (const option of preset.options) {
      const colors = labPresets[option.value] ?? PRESETS[option.value];
      option.disabled = mono && Boolean(colors && colors.split(",").length !== 2);
    }
    if (preset.selectedOptions[0]?.disabled) preset.value = "site";
    const selection = preset.value;
    let palette = selection === "site" ? "#29302a,#f7f2e9" : (labPresets[selection] ?? selection);
    if (selection === "custom") palette = dark.value + "," + light.value;
    if (selection === "photo2") {
      const colors = photoPalette(img, 2);
      palette = colors.length === 2 ? colors.sort((a, b) => monoLuma(...parsePalette(a)[0]) - monoLuma(...parsePalette(b)[0])).join(",") : "#29302a,#f7f2e9";
    }
    Object.assign(img.dataset, {dither: effect.value, matrix: matrix.value, scale: grain.value, palette});
    return readOptions(img);
  }

  function render() {
    if (!ready) return;
    try {
      if (img.naturalWidth * img.naturalHeight > 16000000) throw new Error("Выбери изображение до 16 мегапикселей.");
      const config = settings();
      const result = renderDitherCanvas(img, config);
      output.width = img.naturalWidth;
      output.height = img.naturalHeight;
      const ctx = output.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(result, 0, 0, output.width, output.height);
      output.hidden = false;
      save.disabled = false;
      status.textContent = `${output.width} × ${output.height} · PNG`;
      renderedSettings = {
        version: 1,
        effect: config.effect,
        palette: config.palette.map(color => "#" + color.map(n => n.toString(16).padStart(2, "0")).join("")),
        scale: config.scale,
        ...(config.effect === "bayer" ? {matrix: config.matrix} : {}),
        ...(config.effect === "bayer" || config.effect === "noise" ? {spread: config.spread} : {}),
        ...(config.effect !== "mono" ? {match: "lab"} : {}),
      };
      exportSettings.disabled = false;
    } catch (error) {
      output.hidden = true;
      save.disabled = true;
      exportSettings.disabled = true;
      status.textContent = error.message || "Не удалось обработать изображение.";
    }
  }

  async function load(url, filename) {
    const id = ++loadId;
    ready = false;
    output.hidden = true;
    save.disabled = true;
    exportSettings.disabled = true;
    status.textContent = "Загружаю изображение…";
    img.src = url;
    try {
      await img.decode();
      if (id !== loadId) return;
      name = filename.split("/").pop().replace(/\.[^.]+$/, "");
      ready = true;
      render();
    } catch {
      if (id === loadId) status.textContent = "Не удалось открыть изображение.";
    }
  }

  function loadSite() {
    const key = source.value;
    if (localUrl) URL.revokeObjectURL(localUrl);
    localUrl = undefined;
    file.value = "";
    load(key === "demo" ? "sprouts.jpg" : "../../dist/media/" + key, key === "demo" ? "sprouts.jpg" : key);
  }

  source.addEventListener("change", loadSite);
  file.addEventListener("change", () => {
    const picked = file.files[0];
    if (!picked) return;
    if (localUrl) URL.revokeObjectURL(localUrl);
    localUrl = URL.createObjectURL(picked);
    load(localUrl, picked.name);
  });
  for (const field of [preset, effect, grain, matrix, dark, light]) {
    field.addEventListener("input", () => {
      byId("custom-palette").hidden = preset.value !== "custom";
      save.disabled = true;
      exportSettings.disabled = true;
      cancelAnimationFrame(redraw);
      redraw = requestAnimationFrame(render);
    });
  }
  exportSettings.addEventListener("click", () => {
    if (!renderedSettings || exportSettings.disabled) return;
    const blob = new Blob([JSON.stringify(renderedSettings, null, 2) + "\n"], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name + "-dither-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  save.addEventListener("click", async () => {
    const filename = name + "-dither.png";
    try {
      const url = URL.createObjectURL(await encodeDitherPng(output));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      status.textContent = "Не удалось подготовить PNG.";
    }
  });
  loadSite();
})();
