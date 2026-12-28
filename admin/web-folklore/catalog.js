
"use strict";
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const ui = { grid: $("#grid"), query: $("#query"), year: $("#year"), status: $("#status"), filter: $("#tag-filter"), entry: $("#entry"), dialog: $("#editor"), feedback: $("#feedback") };
const statuses = { collectible: "Collectible", neighbourhood: "Neighbourhood", bridge: "Bridge", "1footer": "1footer" };
const wantsAdmin = new URLSearchParams(location.search).get("admin") === "1";
let model, access, activeTag = "", editing = null;
const neighbourhoodDrafts = new Map();
const noBanner = ":no-banner:";
const deleteButton = $("#delete-entry");
const entrySubmit = ui.entry.querySelector("[type=submit]");
const entryCancel = $("#cancel");

function setEntryBusy(busy) {
  entrySubmit.disabled = entryCancel.disabled = deleteButton.disabled = busy;
}

async function saveCatalogEntry(item, route = "api/entry") {
  const res = await fetch(route, {
    method: "POST",
    headers: {"Content-Type": "application/json", "X-Catalog-Token": access.token},
    body: JSON.stringify(item),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function chip(text, active, onClick) {
  const node = el("button", "tag", text);
  node.type = "button";
  node.setAttribute("aria-pressed", String(active));
  node.addEventListener("click", onClick);
  return node;
}

function applyTag(tag) {
  activeTag = activeTag === tag ? "" : tag;
  for (const button of ui.filter.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.textContent === activeTag));
  render();
}

function tagGroup(name) {
  const group = el("div", "tag-group");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", name);
  group.append(el("span", "tag-group-name", name + ":"));
  return group;
}

function card(item) {
  const node = el("article", "card");
  const media = el("div", "media");
  const button = el("a");
  button.href = safeLink(item.target) || "404.html";
  button.setAttribute("aria-label", item.name + (safeLink(item.target) ? "" : " — ссылки нет"));
  if (item.file) {
    const img = el("img");
    img.alt = item.name;
    img.width = item.width;
    img.height = item.height;
    img.src = "../../folklore%20collectibles/" + encodeURIComponent(item.file);
    button.append(img);
    media.append(button);
  } else {
    const label = el("span", "", "Баннера нет");
    if (safeLink(item.target)) {
      button.append(label);
      media.append(button);
    } else {
      media.append(label);
    }
  }
  const head = el("div", "card-head");
  const extension = item.file?.match(/\.[a-z0-9]+$/i)?.[0] || "";
  const title = extension && !item.name.toLowerCase().endsWith(extension.toLowerCase())
    ? item.name + extension
    : item.name;
  head.append(el("h2", "", title));
  if (item.file) head.append(el("span", "size", item.width + " × " + item.height));
  const body = el("div", "card-body");
  for (const [name, tags] of Object.entries(model.tagGroups)) {
    const selected = tags.filter(tag => item.tags.includes(tag));
    if (!selected.length) continue;
    const group = tagGroup(name);
    for (const tag of selected) group.append(chip(tag, activeTag === tag, () => {
      applyTag(tag);
      [...ui.filter.querySelectorAll("button")].find(b => b.textContent === tag)?.focus();
    }));
    body.append(group);
  }
  if (wantsAdmin && access) body.append(el("p", "detail", "Статус: " + statuses[item.status]));
  if (item.year) {
    const year = chip(String(item.year), ui.year.value === String(item.year), () => {
      ui.year.value = ui.year.value === String(item.year) ? "" : String(item.year);
      render();
      ui.year.focus();
    });
    const chips = el("div", "chips");
    chips.append(year);
    body.append(chips);
  }
  if (item.source) {
    const line = el("p", "detail", "Источник: ");
    const href = safeLink(item.source);
    if (href) {
      const a = el("a", "", item.source);
      a.href = href;
      line.append(a);
    } else line.append(item.source);
    body.append(line);
  }
  if (item.target) {
    const line = el("p", "detail detail-target", "Отправляет на ");
    const href = safeLink(item.target);
    if (href) {
      const a = el("a", "", item.target);
      a.href = href;
      line.append(a);
    } else line.append(item.target);
    body.append(line);
  }
  if (item.annotation) body.append(el("p", "detail", item.annotation));
  if (wantsAdmin && access) {
    const edit = el("button", "", "Изменить");
    edit.type = "button";
    edit.addEventListener("click", () => openEditor(item));
    body.append(edit);
  }
  node.append(media, head, body);
  return node;
}

function renderNeighbourhood() {
  const byFile = new Map(model.items.map(item => [item.file, item]));
  const entries = (model.otherCollections ?? []).map(file => byFile.get(file)).filter(Boolean);
  const canEdit = wantsAdmin && !!access?.token;
  $("#neighbourhood").hidden = !entries.length && !canEdit;
  $("#add-collection").hidden = !canEdit;
  $("#neighbourhood-list").replaceChildren(...entries.map(item => {
    const row = el("li", "neighbourhood-row");
    const media = el("div", "media");
    const link = el("a");
    link.href = safeLink(item.target) || safeLink(item.source) || "404.html";
    const image = el("img");
    image.src = "../../folklore%20collectibles/" + encodeURIComponent(item.file);
    image.alt = item.file;
    image.width = item.width;
    image.height = item.height;
    link.append(image);
    media.append(link);
    if (!wantsAdmin || !access) {
      const note = el("div", "neighbourhood-annotation");
      if (item.annotation) note.append(el("p", "", item.annotation));
      row.append(media, note);
      return row;
    }
    const form = el("form", "neighbourhood-annotation");
    const annotation = el("textarea");
    annotation.rows = 2;
    annotation.maxLength = 4000;
    annotation.placeholder = "Аннотация";
    annotation.setAttribute("aria-label", "Аннотация: " + item.file);
    annotation.value = neighbourhoodDrafts.get(item.file) ?? item.annotation;
    const save = el("button", "", "Сохранить");
    save.type = "submit";
    const feedback = el("p");
    feedback.setAttribute("role", "status");
    annotation.addEventListener("input", () => {
      neighbourhoodDrafts.set(item.file, annotation.value);
      feedback.textContent = "";
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      annotation.disabled = save.disabled = true;
      feedback.textContent = "";
      try {
        const response = await fetch("catalog.json", {cache: "no-store"});
        if (!response.ok) throw new Error("Не удалось открыть каталог.");
        const catalog = await response.json();
        const latest = catalog.items.find(entry => entry.file === item.file);
        if (!latest || !catalog.otherCollections?.includes(item.file)) throw new Error("Коллекция больше не в списке. Аннотация осталась в поле.");
        model = await saveCatalogEntry({...latest, annotation: annotation.value});
        neighbourhoodDrafts.delete(item.file);
        render();
        feedback.textContent = "Сохранено.";
      } catch (error) {
        feedback.textContent = error instanceof TypeError ? "Сервер недоступен. Аннотация осталась в поле." : error.message;
      } finally {
        annotation.disabled = save.disabled = false;
      }
    });
    form.append(annotation, save, feedback);
    row.append(media, form);
    return row;
  }));
}

function render() {
  const q = ui.query.value.trim().toLocaleLowerCase("ru");
  const visible = model.items.filter(x =>
    (!activeTag || x.tags.includes(activeTag)) &&
    (!ui.year.value || String(x.year) === ui.year.value) &&
    (!wantsAdmin || !access?.token || !ui.status.value || x.status === ui.status.value) &&
    (!q || [x.name, x.file ?? "", x.source, x.annotation].some(val => val.toLocaleLowerCase("ru").includes(q))));
  ui.grid.replaceChildren(...visible.map(card));
  $("#count").textContent = visible.length ? "Показано: " + visible.length + " / " + model.items.length : "По этим фильтрам ничего не найдено.";
}

function listYears() {
  const selected = ui.year.value;
  const years = [...new Set(model.items.map(x => x.year).filter(Boolean))].sort((a, b) => b - a);
  ui.year.replaceChildren(new Option("Все годы", ""), ...years.map(year => new Option(year, year)));
  if (years.includes(Number(selected))) ui.year.value = selected;
}

function input(name) { return ui.entry.elements.namedItem(name); }
async function openEditor(item) {
  editing = item;
  deleteButton.hidden = !item?.file && !item?.id;
  ui.entry.reset();
  ui.feedback.textContent = "";
  $("#edit-title").textContent = item ? "Редактор баннера" : "Новый баннер";
  const picker = input("file");
  picker.disabled = !!item?.file;
  picker.replaceChildren(...(item?.file ? [new Option(item.file, item.file)] : [
    new Option("Выбрать файл…", ""), new Option("Баннера нет", noBanner),
  ]));
  if (item && !item.file) picker.value = noBanner;
  for (const key of ["name", "year", "source", "annotation", "target", "status"]) {
    input(key).value = item?.[key] ?? (key === "status" ? "collectible" : "");
  }
  for (const box of ui.entry.querySelectorAll("[name=tags]")) box.checked = item?.tags.includes(box.value) ?? false;
  ui.dialog.showModal();
  if (!item?.file) {
    const firstOption = picker.firstElementChild;
    try {
      const r = await fetch("api/files", {cache: "no-store"});
      if (!r.ok) throw new Error();
      const names = await r.json();
      if (!ui.dialog.open || picker.firstElementChild !== firstOption) return;
      const available = names.filter(name => !model.items.some(x => x.file === name));
      picker.append(...available.map(x => new Option(x, x)));
    } catch {
      if (ui.dialog.open && picker.firstElementChild === firstOption)
        ui.feedback.textContent = "Не удалось получить список файлов. Можно выбрать «Баннера нет».";
    }
  }
}

input("file").addEventListener("change", () => {
  const file = input("file").value;
  if (!editing && !input("name").value.trim() && file && file !== noBanner)
    input("name").value = file.replace(/\.[^.]+$/, "");
});
entryCancel.addEventListener("click", () => ui.dialog.close());
ui.dialog.addEventListener("cancel", e => {
  if (entrySubmit.disabled) e.preventDefault();
});

deleteButton.addEventListener("click", async () => {
  if (!editing || entrySubmit.disabled) return;
  const {name, file, id} = editing;
  const prompt = file ? `Удалить карточку «${name}»? Файл ${file} останется в коллекции.`
    : `Удалить карточку «${name}»?`;
  if (!window.confirm(prompt)) return;
  setEntryBusy(true);
  ui.feedback.textContent = "";
  try {
    model = await saveCatalogEntry(file ? {file} : {id}, "api/entry/delete");
    neighbourhoodDrafts.delete(file);
    listYears();
    ui.dialog.close();
    renderNeighbourhood();
    render();
    ui.query.focus();
  } catch (error) {
    ui.feedback.textContent = error.message || "Не удалось удалить карточку.";
  } finally { setEntryBusy(false); }
});
ui.entry.addEventListener("submit", async e => {
  e.preventDefault();
  if (entrySubmit.disabled) return;
  setEntryBusy(true);
  ui.feedback.textContent = "";
  try {
    const values = new FormData(ui.entry);
    const item = Object.fromEntries(values);
    const file = editing?.file ?? values.get("file");
    item.file = file === noBanner ? null : file;
    if (editing?.id) item.id = editing.id;
    item.tags = values.getAll("tags");
    item.year = item.year ? Number(item.year) : null;
    model = await saveCatalogEntry(item);
    if (editing && editing.annotation !== item.annotation) neighbourhoodDrafts.delete(item.file);
    if (!editing) {
      ui.query.value = "";
      ui.year.value = "";
      ui.status.value = "";
      if (activeTag) applyTag(activeTag);
    }
    listYears();
    ui.dialog.close();
    renderNeighbourhood();
    render();
  } catch (error) { ui.feedback.textContent = error.message || "Не удалось сохранить."; }
  finally { setEntryBusy(false); }
});

const collectionForm = $("#collection-entry");
const collectionPicker = $("#collection-picker");
const collectionSelect = collectionForm.elements.namedItem("file");
const collectionFeedback = $("#collection-feedback");
const collectionSubmit = collectionForm.querySelector("[type=submit]");
$("#add-collection").addEventListener("click", async () => {
  collectionFeedback.textContent = "";
  collectionSelect.replaceChildren(new Option("Загрузка…", ""));
  collectionSubmit.disabled = true;
  collectionPicker.showModal();
  try {
    const response = await fetch("catalog.json", {cache: "no-store"});
    if (!response.ok) throw new Error("Не удалось открыть каталог.");
    const latest = await response.json();
    const available = latest.items.filter(item => item.file && !(latest.otherCollections ?? []).includes(item.file) &&
      (safeLink(item.target) || safeLink(item.source)));
    collectionSelect.replaceChildren(new Option("Выбрать веб-кнопку…", ""),
      ...available.map(item => new Option(item.file, item.file)));
    collectionSubmit.disabled = !available.length;
    if (!available.length) collectionFeedback.textContent = "Сначала добавь баннер со ссылкой в каталог.";
  } catch (error) {
    collectionFeedback.textContent = error.message;
  }
});
$("#cancel-collection").addEventListener("click", () => collectionPicker.close());
collectionForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!collectionSelect.value || collectionSubmit.disabled) return;
  collectionSubmit.disabled = true;
  collectionFeedback.textContent = "";
  try {
    model = await saveCatalogEntry({file: collectionSelect.value}, "api/other-collections");
    collectionPicker.close();
    renderNeighbourhood();
    render();
  } catch (error) {
    collectionFeedback.textContent = error instanceof TypeError ? "Сервер недоступен. Попробуй ещё раз." : error.message;
  } finally { collectionSubmit.disabled = false; }
});

async function start() {
  const res = await fetch("catalog.json", {cache: "no-cache"});
  if (!res.ok) throw new Error();
  model = await res.json();
  listYears();
  for (const [name, tags] of Object.entries(model.tagGroups)) {
    const group = tagGroup(name);
    const fields = el("fieldset");
    fields.append(el("legend", "", name));
    for (const tag of tags) {
      group.append(chip(tag, false, () => applyTag(tag)));
      const label = el("label", "check");
      const box = el("input");
      box.type = "checkbox"; box.value = tag; box.name = "tags";
      label.append(box, tag);
      fields.append(label);
    }
    ui.filter.append(group);
    $("#edit-tags").append(fields);
  }
  $("#filters").addEventListener("submit", e => e.preventDefault());
  $("#filters").addEventListener("reset", e => {
    e.preventDefault();
    ui.query.value = "";
    ui.year.value = "";
    ui.status.value = "";
    if (activeTag) applyTag(activeTag); else render();
  });
  ui.query.addEventListener("input", render);
  ui.year.addEventListener("change", render);
  ui.status.addEventListener("change", render);
  render();
  try {
    const response = await fetch("api/session", {cache: "no-store"});
    if (response.ok && response.headers.get("Content-Type")?.includes("application/json")) access = await response.json();
  } catch { /* Static view has no writer. */ }
  if (access?.token) {
    const mode = $("#mode");
    mode.href = wantsAdmin ? "./" : "?admin=1";
    mode.textContent = wantsAdmin ? "К каталогу" : "Редактор";
    mode.hidden = false;
    $("#add").hidden = !wantsAdmin;
    $("#add").addEventListener("click", () => openEditor(null));
    if (wantsAdmin) {
      $("#footer-editor").hidden = false;
      for (const [value, label] of Object.entries(statuses)) ui.status.add(new Option(label, value));
      $("#status-filter").hidden = false;
      render();
    }
  }
  renderNeighbourhood();
}

start().catch(() => { $("#count").textContent = "Не удалось загрузить каталог. Открой его через локальный сервер, не как файл."; });
