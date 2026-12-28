"use strict";
const $ = s => document.querySelector(s);
const stage = $("#stage"), save = $("#save"), feedback = $("#feedback");
const smaller = $("#smaller"), larger = $("#larger"), original = $("#original"), selection = $("#selection");
const key = "metoda-footer-layout-v1";
const renamedFiles = {
  "drawdoro-session.png": "drawdoro.png",
  "2279259100_034fcb27c8.jpg": "semicolon-question.jpg",
  "fueledbycoffee.gif": "fueled-by-coffee.gif",
  "CC BY-SA.png": "CC-BY-SA.png",
  "knopka.gif": "literpage.narod.ru.gif"
};
let items = [], layout = [], active = null, token = "", activeGesture = null;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const round = v => Math.round(v * 10000) / 10000;
function itemFor(p) { return items.find(i => i.file === p.file); }
function limit(p, item) { return (100 - p.y) / 100 * item.width / item.height; }

function store() {
  try { localStorage.setItem(key, JSON.stringify(layout)); }
  catch { /* Saving to dist still works without browser storage. */ }
}
function select(p) {
  active = p;
  for (const n of stage.querySelectorAll(".piece")) n.classList.toggle("selected", n.dataset.file === p?.file);
  selection.textContent = p ? itemFor(p).name : "Ничего не выбрано";
  smaller.disabled = larger.disabled = original.disabled = !p;
}
function update(p, node) {
  const item = itemFor(p);
  node.style.left = `${p.x}%`;
  node.style.top = `${p.y}%`;
  node.style.width = `${p.w}%`;
  node.style.maxWidth = `calc(var(--footer-height) * ${limit(p, item)})`;
}
function nodeFor(p) { return Array.from(stage.children).find(n => n.dataset.file === p.file); }
function snapTargets(node) {
  const origin = stage.getBoundingClientRect();
  const x = [], y = [];
  for (const other of stage.querySelectorAll(".piece")) {
    if (other === node) continue;
    const r = other.getBoundingClientRect();
    x.push(r.left - origin.left, r.right - origin.left);
    y.push(r.top - origin.top, r.bottom - origin.top);
  }
  return {x, y};
}
function snapOffsets(edge, step, targets) {
  return [...targets, Math.round(edge / step) * step]
    .map(target => target - edge)
    .filter(offset => Math.abs(offset) <= 6);
}
function resize(p, desired, node, snap = false) {
  const item = itemFor(p);
  const ratio = item.width / item.height;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  const x = p.x / 100 * sw, y = p.y / 100 * sh;
  const max = Math.min(sw - x, (sh - y) * ratio);
  const min = Math.min(.0025 * sw, max);
  let width = clamp(desired / 100 * sw, min, max);
  if (snap) {
    const right = x + width, bottom = y + width / ratio;
    const targets = snapTargets(node);
    const candidates = [
      ...snapOffsets(right, 88, targets.x).map(dx => [dx, width + dx]),
      ...snapOffsets(bottom, 31, targets.y).map(dy => [dy, width + dy * ratio])
    ]
      .filter(([, w]) => w >= min && w <= max)
      .sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
    if (candidates.length) width = candidates[0][1];
  }
  p.w = round(width / sw * 100);
  update(p, node);
}
function snapEdge(position, size, step, targets, max) {
  const offsets = [position, position + size]
    .flatMap(edge => snapOffsets(edge, step, targets))
    .filter(offset => position + offset >= 0 && position + offset <= max)
    .sort((a, b) => Math.abs(a) - Math.abs(b));
  return position + (offsets[0] ?? 0);
}
function move(p, desiredX, desiredY, node, snap = false) {
  const r = node.getBoundingClientRect();
  if (snap) {
    const targets = snapTargets(node);
    desiredX = snapEdge(desiredX / 100 * stage.clientWidth, r.width, 88, targets.x, stage.clientWidth - r.width) / stage.clientWidth * 100;
    desiredY = snapEdge(desiredY / 100 * stage.clientHeight, r.height, 31, targets.y, stage.clientHeight - r.height) / stage.clientHeight * 100;
  }
  const maxX = Math.max(0, 100 - r.width / stage.clientWidth * 100);
  const maxY = Math.max(0, 100 - r.height / stage.clientHeight * 100);
  p.x = round(clamp(desiredX, 0, maxX));
  p.y = round(clamp(desiredY, 0, maxY));
  // Keep the intended width inside the right edge, even if height currently limits it.
  p.w = round(Math.min(p.w, 100 - p.x));
  update(p, node);
}
function render() {
  stage.replaceChildren();
  for (const p of layout) {
    const item = itemFor(p);
    const node = document.createElement("div");
    node.className = "piece"; node.dataset.file = p.file; node.tabIndex = 0;
    node.setAttribute("aria-label", item.name); node.title = item.name;
    const image = document.createElement("img");
    image.src = "../../folklore%20collectibles/" + encodeURIComponent(item.file);
    image.alt = item.name; image.width = item.width; image.height = item.height; image.draggable = false;
    const handle = document.createElement("span"); handle.className = "handle"; handle.setAttribute("aria-hidden", "true");
    node.append(image, handle); stage.append(node); update(p, node);
    node.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault(); select(p); node.focus({preventScroll: true});
      const rect = node.getBoundingClientRect();
      activeGesture = {id:e.pointerId, node, p, resize:e.target === handle, x:e.clientX, y:e.clientY, ox:p.x, oy:p.y, w:rect.width / stage.clientWidth * 100};
      node.setPointerCapture(e.pointerId);
    });
    node.addEventListener("pointermove", e => {
      const g = activeGesture;
      if (!g || g.id !== e.pointerId || g.node !== node) return;
      const dx = (e.clientX - g.x) / stage.clientWidth * 100;
      const dy = (e.clientY - g.y) / stage.clientHeight * 100;
      if (g.resize) resize(p, g.w + dx, node, !e.altKey);
      else move(p, g.ox + dx, g.oy + dy, node, !e.altKey);
    });
    const finish = e => { if (activeGesture?.id === e.pointerId) { activeGesture = null; store(); } };
    node.addEventListener("pointerup", finish); node.addEventListener("pointercancel", finish);
    node.addEventListener("focus", () => select(p));
    node.addEventListener("keydown", e => {
      const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (dx || dy) { e.preventDefault(); move(p,p.x+dx,p.y+dy,node); store(); }
    });
  }
}
function scale(factor) {
  if (!active) return;
  const node = nodeFor(active);
  resize(active, node.getBoundingClientRect().width / stage.clientWidth * 100 * factor, node);
  store();
}
smaller.addEventListener("click", () => scale(.9));
larger.addEventListener("click", () => scale(1.1));
original.addEventListener("click", () => {
  if (!active) return;
  const item = itemFor(active);
  const factor = Math.min(1, stage.clientWidth / item.width, stage.clientHeight / item.height);
  const width = item.width * factor, height = item.height * factor;
  active.x = clamp(active.x, 0, (1 - width / stage.clientWidth) * 100);
  active.y = clamp(active.y, 0, (1 - height / stage.clientHeight) * 100);
  active.w = width / stage.clientWidth * 100;
  update(active, nodeFor(active));
  store();
});
stage.addEventListener("pointerdown", e => { if (e.target === stage) select(null); });
save.addEventListener("click", async () => {
  save.disabled = true; feedback.textContent = "Сохранение…";
  try {
    const res = await fetch("api/footer-layout", {
      method:"POST", headers:{"Content-Type":"application/json","X-Catalog-Token":token},
      body:JSON.stringify({items:layout})
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error);
    feedback.textContent = `Сохранено в dist: ${result.saved} изображений. Ничего не опубликовано.`;
  } catch (e) { feedback.textContent = e.message || "Не удалось сохранить."; }
  finally { save.disabled = false; }
});
async function start() {
  const [catalog, access] = await Promise.all([fetch("catalog.json"), fetch("api/session")]);
  if (!catalog.ok || !access.ok) throw new Error("Локальный редактор недоступен.");
  const model = await catalog.json();
  token = (await access.json()).token;
  items = model.items.filter(i => i.status === "1footer" && i.file && i.width > 0 && i.height > 0);
  // A file can be replaced without editing its catalog entry.
  await Promise.all(items.map(item => new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        item.width = img.naturalWidth; item.height = img.naturalHeight;
      }
      resolve();
    };
    img.onerror = resolve;
    img.src = "../../folklore%20collectibles/" + encodeURIComponent(item.file);
  })));
  if (!items.length) { feedback.textContent = "В подборке 1footer пока нет изображений."; return; }
  let draft = [];
  try { const saved = JSON.parse(localStorage.getItem(key) || "[]"); if (Array.isArray(saved)) draft = saved; } catch {}
  const slot = 100 / items.length;
  layout = items.map((item, index) => {
    const p = draft.find(v => ((renamedFiles[v?.file] ?? v?.file) === item.file) && [v.x,v.y,v.w].every(Number.isFinite) && v.x >= 0 && v.y >= 0 && v.y < 100 && v.w > 0 && v.x + v.w <= 100.002);
    if (p) return {file:item.file,x:p.x,y:p.y,w:p.w};
    const width = Math.min(slot*.72, 45 / 100 * stage.clientHeight * item.width / item.height / stage.clientWidth * 100);
    const height = width / 100 * stage.clientWidth * item.height / item.width / stage.clientHeight * 100;
    return {file:item.file,x:round(slot*index + (slot-width)/2),y:round((100-height)/2),w:round(width)};
  });
  render(); store(); save.disabled = !token;
  feedback.textContent = `Изображений: ${items.length}. Черновик сохраняется в браузере; главная изменится только по кнопке сохранения.`;
}
start().catch(e=>{feedback.textContent=e.message || "Не удалось открыть редактор.";});
