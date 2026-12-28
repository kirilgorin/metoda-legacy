const page = document.querySelector("iframe");
const overlay = document.querySelector(".bridge-map polygon");
let observer;
function bindPreview() {
  observer?.disconnect();
  const doc = page.contentDocument;
  const badge = doc?.getElementById("metoda-download");
  if (typeof badge?.getHoverBridge !== "function") return;
  function paint() {
    if (badge.hidden) {
      overlay.removeAttribute("points");
      return;
    }
    const {left, right, from, to, boundsAt} = badge.getHoverBridge();
    const xs = [left, from, to, right].sort((a, b) => a - b);
    const top = xs.map(x => [x, boundsAt(x)[0]]);
    const bottom = xs.reverse().map(x => [x, boundsAt(x)[1]]);
    overlay.setAttribute("points", [...top, ...bottom].map(point => point.join(",")).join(" "));
  }
  observer = new MutationObserver(paint);
  observer.observe(badge, {attributes: true, attributeFilter: ["hidden", "style"]});
  doc.addEventListener("pointermove", paint, {passive: true});
  doc.addEventListener("transitionend", paint);
  paint();
}
page.addEventListener("load", bindPreview);
bindPreview();

const edit = document.querySelector("#edit-position");
const reset = document.querySelector("#reset-position");
const offset = document.querySelector("#position-offset");
const key = "metoda-badge-position-preview-v2";
let draft = {x: 0, y: 0};
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) draft = saved;
} catch {}
let editing = false;
let drag;
let badge;
let frameSize = 1;

function updateDraft() {
  badge.style.translate = `${draft.x * frameSize}px ${draft.y * frameSize}px`;
  offset.value = `Смещение в толщинах рамки: X ${draft.x.toFixed(2)}, Y ${draft.y.toFixed(2)}`;
  try { localStorage.setItem(key, JSON.stringify(draft)); } catch {}
}
function enablePlacement() {
  const doc = page.contentDocument;
  badge = doc?.getElementById("metoda-download");
  const trigger = doc?.querySelector('[aria-controls="metoda-download"]');
  if (!badge || !trigger) return;
  if (!badge.hidden) doc.dispatchEvent(new doc.defaultView.KeyboardEvent("keydown", {key: "Escape"}));
  trigger.dispatchEvent(new doc.defaultView.MouseEvent("click", {bubbles: true}));
  frameSize = parseFloat(doc.defaultView.getComputedStyle(badge, "::after").borderTopWidth) || 1;
  badge.style.cursor = "grab";
  badge.style.touchAction = "none";
  badge.style.userSelect = "none";
  badge.querySelector("img").draggable = false;
  badge.addEventListener("click", event => event.preventDefault());
  badge.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, base: {...draft}};
    badge.setPointerCapture(event.pointerId);
    badge.style.cursor = "grabbing";
  });
  badge.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    draft = {
      x: drag.base.x + (event.clientX - drag.x) / frameSize,
      y: drag.base.y + (event.clientY - drag.y) / frameSize,
    };
    updateDraft();
  });
  badge.addEventListener("lostpointercapture", () => { drag = undefined; badge.style.cursor = "grab"; });
  badge.addEventListener("keydown", event => {
    const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
    if (!delta) return;
    event.preventDefault();
    draft = {x: draft.x + delta[0] / frameSize, y: draft.y + delta[1] / frameSize};
    updateDraft();
  });
  updateDraft();
}
edit.addEventListener("click", () => {
  editing = !editing;
  edit.setAttribute("aria-pressed", String(editing));
  edit.textContent = editing ? "Закончить примерку" : "Двигать кнопку";
  reset.hidden = offset.hidden = !editing;
  if (editing) enablePlacement();
  else {
    drag = undefined;
    page.contentWindow.location.reload();
  }
});
reset.addEventListener("click", () => {
  draft = {x: 0, y: 0};
  updateDraft();
});
page.addEventListener("load", () => { if (editing) enablePlacement(); });
