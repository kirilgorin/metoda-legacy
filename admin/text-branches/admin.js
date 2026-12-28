(() => {
  const storageKey = "metoda-branch-layout-v2";
  const base = window.METODA_BRANCH_DATA;
  if (!base) return;

  const canvas = document.querySelector("#placementCanvas");
  const definitions = document.querySelector("#pathDefinitions");
  const preview = document.querySelector("#branchPreview");
  const select = document.querySelector("#branchSelect");
  const scaleInput = document.querySelector("#textScale");
  const scaleValue = document.querySelector("#scaleValue");
  const status = document.querySelector("#status");
  const hint = document.querySelector("#modeHint");
  const shell = document.querySelector(".branch-editor");
  const panelToggle = document.querySelector("#togglePanel");
  const panelReveal = document.querySelector("#showPanel");
  const nativePreview = document.querySelector("#nativePreview");
  const nativeToggle = document.querySelector("#nativePreviewToggle");
  const ns = "http://www.w3.org/2000/svg";
  const data = loadLayout();
  // Only geometry is editable; both views use the same published set of labels.
  data.contentTree = structuredClone(base.contentTree);
  for (const path of base.paths) {
    if (!data.paths.some(item => item.id === path.id)) data.paths.push(structuredClone(path));
  }
  let selectedId = data.paths[0]?.id ?? "branch-1";
  let mode = "move";
  let gesture = null;
  let native = false;
  let frameReady = false;

  function renderNative() {
    if (native && frameReady) nativePreview.contentWindow.renderMetodaBranches(data, { interactive: false });
  }

  nativePreview.addEventListener("load", () => {
    frameReady = typeof nativePreview.contentWindow?.renderMetodaBranches === "function";
    if (frameReady) {
      renderNative();
      nativePreview.hidden = !native;
      shell.classList.toggle("is-native-preview", native);
    }
  });

  nativeToggle.addEventListener("click", () => {
    native = !native;
    nativeToggle.setAttribute("aria-pressed", String(native));
    if (native && !nativePreview.hasAttribute("src")) {
      nativePreview.src = "../../dist/index.html";
    }
    if (frameReady) {
      renderNative();
      nativePreview.hidden = !native;
      shell.classList.toggle("is-native-preview", native);
    }
  });

  function loadLayout() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && Array.isArray(saved.paths) && saved.contentTree) return window.normalizeMetodaBranchLayout(saved);
    } catch { /* use the bundled layout */ }
    return structuredClone(base);
  }

  function flatten(node, parent = "") {
    if (!node) return [];
    const trail = parent ? `${parent} › ${node.text}` : node.text;
    return [{ ...node, trail }, ...(node.children ?? []).flatMap((child) => flatten(child, trail))];
  }

  function parsePath(d) {
    return Array.from(d.matchAll(/([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g), (match) => ({
      command: match[1], x: Number(match[2]), y: Number(match[3]),
    }));
  }

  function printPath(points) {
    return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(4)} ${point.y.toFixed(4)}`).join(" ");
  }

  function point(event) {
    const p = canvas.createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY;
    const mapped = p.matrixTransform(canvas.getScreenCTM().inverse());
    return { x: mapped.x / 100, y: mapped.y / 80 };
  }

  function render() {
    const labels = flatten(data.contentTree);
    const nodes = new Map(labels.map((label) => [label.branch, label]));
    definitions.replaceChildren();
    preview.replaceChildren();
    for (const pathData of data.paths) {
      const label = nodes.get(pathData.id);
      if (!label) continue;
      const d = pathData.d;
      const def = document.createElementNS(ns, "path");
      def.id = `${pathData.id}-curve`;
      def.setAttribute("d", d.replace(/([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, c, x, y) => `${c} ${Number(x) * 100} ${Number(y) * 80}`));
      definitions.append(def);

      const group = document.createElementNS(ns, "g");
      group.classList.add("branch");
      group.dataset.branch = pathData.id;
      group.classList.toggle("is-selected", pathData.id === selectedId);
      const guide = document.createElementNS(ns, "path");
      guide.classList.add("branch-guide");
      if (pathData.id === selectedId) guide.classList.add("is-selected");
      guide.setAttribute("d", def.getAttribute("d"));
      group.append(guide);

      const text = document.createElementNS(ns, "text");
      text.classList.add("branch-label");
      text.setAttribute("textLength", String(guide.getTotalLength() * .92 * (pathData.textScale ?? 1)));
      text.setAttribute("lengthAdjust", "spacingAndGlyphs");
      const textPath = document.createElementNS(ns, "textPath");
      textPath.setAttribute("href", `#${def.id}`);
      for (const char of label.text) {
        const glyph = document.createElementNS(ns, "tspan");
        glyph.classList.add("branch-glyph");
        glyph.textContent = char;
        textPath.append(glyph);
      }
      text.append(textPath);
      group.append(text);
      preview.append(group);
    }
    const selected = data.paths.find((path) => path.id === selectedId);
    scaleInput.value = String(selected?.textScale ?? 1);
    scaleValue.value = `${Math.round(Number(scaleInput.value) * 100)}%`;
    renderNative();
  }

  for (const label of flatten(data.contentTree)) {
    const option = document.createElement("option");
    option.value = label.branch;
    option.textContent = label.trail;
    select.append(option);
  }
  select.value = selectedId;
  select.addEventListener("change", () => { selectedId = select.value; render(); });
  panelToggle.addEventListener("click", () => {
    shell.classList.add("is-panel-collapsed");
    panelToggle.setAttribute("aria-expanded", "false");
    panelReveal.hidden = false;
  });
  panelReveal.addEventListener("click", () => {
    shell.classList.remove("is-panel-collapsed");
    panelToggle.setAttribute("aria-expanded", "true");
    panelReveal.hidden = true;
  });

  document.querySelector("#moveMode").addEventListener("click", () => setMode("move"));
  document.querySelector("#drawMode").addEventListener("click", () => setMode("draw"));
  function setMode(next) {
    mode = next;
    document.querySelector("#moveMode").setAttribute("aria-pressed", String(mode === "move"));
    document.querySelector("#drawMode").setAttribute("aria-pressed", String(mode === "draw"));
    hint.textContent = mode === "move" ? "Перетащи надпись или линию на нужное место." : "Проведи новую линию поверх стебля подсолнуха.";
    canvas.style.cursor = mode === "draw" ? "crosshair" : "grab";
  }

  scaleInput.addEventListener("input", () => {
    const path = data.paths.find((item) => item.id === selectedId);
    if (!path) return;
    path.textScale = Number(scaleInput.value);
    scaleValue.value = `${Math.round(path.textScale * 100)}%`;
    render();
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (mode === "draw") {
      gesture = { type: "draw", points: [point(event)] };
    } else {
      const target = native && frameReady
        ? nativePreview.contentDocument.elementFromPoint(event.clientX, event.clientY)
        : event.target;
      const group = target?.closest?.("[data-branch]");
      if (!group || group.dataset.branch !== selectedId) return;
      const path = data.paths.find((item) => item.id === selectedId);
      gesture = { type: "move", start: point(event), original: parsePath(path.d) };
    }
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!gesture) return;
    const path = data.paths.find((item) => item.id === selectedId);
    if (!path) return;
    if (gesture.type === "draw") {
      const p = point(event);
      const last = gesture.points.at(-1);
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > .001) gesture.points.push(p);
      path.d = printPath(gesture.points.map((p, index) => ({ command: index === 0 ? "M" : "L", ...p })));
    } else {
      const p = point(event);
      const dx = p.x - gesture.start.x;
      const dy = p.y - gesture.start.y;
      path.d = printPath(gesture.original.map((item, index) => ({
        ...item,
        x: Math.max(-.1, Math.min(1.1, item.x + dx)),
        y: Math.max(-.1, Math.min(1.1, item.y + dy)),
      })));
    }
    render();
  });

  function finish(event) {
    if (!gesture) return;
    if (gesture.type === "draw" && gesture.points.length < 2) {
      status.textContent = "Линия слишком короткая — проведи её ещё раз.";
    } else {
      status.textContent = "Положение изменено. Сохрани черновик или скачай JSON для сборки.";
    }
    gesture = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);

  document.querySelector("#undo").addEventListener("click", () => {
    const path = data.paths.find((item) => item.id === selectedId);
    const original = base.paths.find((item) => item.id === selectedId);
    if (!path || !original) return;
    path.d = original.d;
    render();
    status.textContent = "Вернул исходный путь выбранной ветви.";
  });

  document.querySelector("#resetBranch").addEventListener("click", () => {
    const index = data.paths.findIndex((item) => item.id === selectedId);
    const original = base.paths.find((item) => item.id === selectedId);
    if (index < 0 || !original) return;
    data.paths[index] = structuredClone(original);
    render();
    status.textContent = "Ветвь сброшена к исходному положению и размеру.";
  });

  document.querySelector("#save").addEventListener("click", () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      status.textContent = "Сохранено в этом браузере. Главная не изменилась.";
    } catch {
      status.textContent = "Не удалось сохранить в браузере. Скачай JSON и передай его для обновления сайта.";
    }
  });

  document.querySelector("#download").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "metoda-branches.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  render();
})();
