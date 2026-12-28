"""Loopback-only preview and JSON editor for Web folklore."""
import argparse
import hashlib
import html
import math
import json
import mimetypes
import os
import re
import secrets
import subprocess
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

HERE = Path(__file__).resolve().parent
PORT = 8793
CURSOR_MIME = "image/x-icon"
ROOT = HERE.parents[1]
PREFIX = "/admin/web-folklore/"
COLLECTION_NAME = "folklore collectibles"
COLLECTION_PATH = f"/{COLLECTION_NAME}/"
LEGACY_COLLECTION_PATH = "/folklore collectables/"  # Compatibility with existing local URLs.
LEGACY_PREFIXES = {prefix + "catalog" + slash for prefix in (COLLECTION_PATH, LEGACY_COLLECTION_PATH) for slash in ("", "/")}
EXT = {".gif", ".png", ".jpg", ".jpeg", ".webp", ".avif", ".cur"}
PUBLIC = {"index.html", "404.html", "style.css", "catalog.js", "catalog.json", "footer.html", "footer.js"}
TOKEN = secrets.token_urlsafe(24)
LOCK = threading.Lock()

def image_path(folder, name):
    if not isinstance(name, str) or not name or Path(name).name != name or name.startswith("."):
        return None
    path = folder / name
    return path if path.suffix.lower() in EXT and path.is_file() and not path.is_symlink() else None

def measure(path):
    if path.suffix.lower() == ".cur":
        # CUR directory: six-byte header followed by 16-byte image entries.
        # Size bytes use 0 to represent 256 pixels.
        with path.open("rb") as handle:
            directory = handle.read(22)
        if (len(directory) != 22 or directory[:4] != b"\x00\x00\x02\x00"
                or int.from_bytes(directory[4:6], "little") == 0):
            raise OSError("Invalid CUR directory")
        return directory[6] or 256, directory[7] or 256
    result = subprocess.run(
        ["/usr/bin/sips", "-g", "pixelWidth", "-g", "pixelHeight", str(path)],
        capture_output=True, text=True, check=True, timeout=8,
    )
    width, height = (int(re.search(key + r": (\d+)", result.stdout)[1]) for key in ("pixelWidth", "pixelHeight"))
    return width, height

def save_entry(folder, filename, data):
    if not isinstance(data, dict):
        raise ValueError("Ожидалась запись каталога.")
    with LOCK:
        model = json.loads(filename.read_text(encoding="utf-8"))
        key = data.get("id")
        index = None
        if key is not None:
            if not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{32}", key):
                raise ValueError("Неверный идентификатор записи.")
            index = next((i for i, old in enumerate(model["items"])
                          if old.get("id") == key and old.get("file") is None), None)
            if index is None:
                raise ValueError("Запись изменилась. Обнови каталог.")
        selected_file = data.get("file", "")
        if selected_file is None:
            path = None  # Explicit “Баннера нет”; an empty string is not a choice.
        else:
            path = image_path(folder, selected_file)
            if path is None:
                raise ValueError("Выбери файл или «Баннера нет».")
        item = {"file": path.name if path else None}
        if path is None:
            item["id"] = key or uuid.uuid4().hex
        for field, cap in {"name": 160, "source": 600, "annotation": 4000, "target": 1000}.items():
            value = data.get(field, "")
            if not isinstance(value, str) or len(value) > cap:
                raise ValueError("Слишком длинное или неверное поле: " + field)
            item[field] = value.strip() if field != "annotation" else value
        if not item["name"]:
            raise ValueError("Нужно указать название.")
        if item["target"]:
            link = urlsplit(item["target"])
            if link.scheme not in {"https", "http"} or not link.hostname or link.username or link.password:
                raise ValueError("Ссылка кнопки должна начинаться с http:// или https://.")
        tags = data.get("tags")
        allowed_tags = [tag for group in model["tagGroups"].values() for tag in group]
        if not isinstance(tags, list) or any(t not in allowed_tags for t in tags):
            raise ValueError("Неизвестный тег.")
        item["tags"] = [t for t in allowed_tags if t in tags]
        item["year"] = data.get("year")
        if item["year"] is not None and (type(item["year"]) is not int or not 1000 <= item["year"] <= 9999):
            raise ValueError("Введи четырёхзначный год или оставь поле пустым.")
        item["status"] = data.get("status")
        if item["status"] not in ("collectible", "neighbourhood", "bridge", "1footer"):
            raise ValueError("Неизвестный статус.")
        if path is not None:
            existing = next((i for i, old in enumerate(model["items"]) if old["file"] == path.name), None)
            if index is not None and existing is not None:
                raise ValueError("Этот файл уже есть в каталоге.")
            if index is None:
                index = existing
            try:
                item["width"], item["height"] = measure(path)
            except (OSError, subprocess.SubprocessError, TypeError):
                raise ValueError("Не удалось определить размер изображения.") from None
        else:
            item["width"] = item["height"] = None
        if index is None:
            model["items"].insert(0, item)
        else:
            model["items"][index] = item
        write_catalog(filename, model)
        return model

def write_catalog(filename, model):
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=filename.parent, delete=False) as handle:
            temp = Path(handle.name)
            json.dump(model, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
        os.replace(temp, filename)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)

def delete_entry(_folder, filename, data):
    if not isinstance(data, dict):
        raise ValueError("Ожидался идентификатор карточки.")
    if set(data) == {"file"} and isinstance(data["file"], str) and data["file"]:
        field, value = "file", data["file"]
    elif set(data) == {"id"} and isinstance(data["id"], str) and re.fullmatch(r"[a-f0-9]{32}", data["id"]):
        field, value = "id", data["id"]
    else:
        raise ValueError("Неверный идентификатор карточки.")
    with LOCK:
        model = json.loads(filename.read_text(encoding="utf-8"))
        items = model["items"]
        index = next((i for i, item in enumerate(items) if item.get(field) == value), None)
        if index is None:
            raise ValueError("Карточка уже удалена. Обнови каталог.")
        del items[index]
        if field == "file" and "otherCollections" in model:
            model["otherCollections"] = [file for file in model["otherCollections"] if file != value]
        write_catalog(filename, model)
        return model


def add_other_collection(folder, filename, data):
    if not isinstance(data, dict):
        raise ValueError("Ожидалась веб-кнопка из каталога.")
    with LOCK:
        model = json.loads(filename.read_text(encoding="utf-8"))
        path = image_path(folder, data.get("file"))
        item = next((entry for entry in model["items"] if path and entry["file"] == path.name), None)
        if item is None:
            raise ValueError("Выбери существующий баннер из каталога.")
        links = (urlsplit(item.get(key, "")) for key in ("target", "source"))
        if not any(link.scheme in {"http", "https"} and link.hostname and not link.username and not link.password for link in links):
            raise ValueError("У веб-кнопки должна быть ссылка на коллекцию.")
        selected = model.setdefault("otherCollections", [])
        if item["file"] not in selected:
            selected.append(item["file"])
            write_catalog(filename, model)
        return model


def save_footer(folder, filename, data, dist=None):
    """Export a user-arranged footer; the public page has no editor dependency."""
    dist = ROOT / "dist" if dist is None else dist
    if not isinstance(data, dict) or set(data) != {"items"} or not isinstance(data["items"], list):
        raise ValueError("Ожидалась раскладка футера.")
    with LOCK:
        model = json.loads(filename.read_text(encoding="utf-8"))
        selected = {i["file"]: i for i in model["items"] if i.get("status") == "1footer" and i.get("file")}
        entries = data["items"]
        if not selected or len(selected) != len(entries) or len(entries) > 100:
            raise ValueError("Подборка 1footer изменилась. Обнови редактор.")
        used = set()
        assets = []
        markup = []
        for pos in entries:
            if not isinstance(pos, dict) or set(pos) != {"file", "x", "y", "w"}:
                raise ValueError("Неверная запись раскладки.")
            name = pos["file"]
            if not isinstance(name, str) or name not in selected or name in used:
                raise ValueError("Подборка 1footer изменилась. Обнови редактор.")
            used.add(name)
            item = selected[name]
            path = image_path(folder, name)
            if path is None or path.suffix.lower() == ".cur":
                raise ValueError("Изображение недоступно: " + name)
            try:
                iw, ih = measure(path)
            except (OSError, subprocess.SubprocessError, TypeError):
                raise ValueError("Не удалось определить размер изображения: " + name) from None
            if type(iw) is not int or type(ih) is not int or min(iw, ih) <= 0:
                raise ValueError("Неизвестны размеры: " + name)
            x, y, w = [pos[k] for k in ("x", "y", "w")]
            if not all(type(v) in (float, int) and 0 <= v <= 100 and math.isfinite(v) for v in (x, y, w)):
                raise ValueError("Неверные координаты.")
            if not (0 <= x < 100 and 0 <= y < 100 and 0 < w <= 100 and x + w <= 100.002):
                raise ValueError("Изображение выходит за границы футера.")
            # Width scales with viewport; limit height to the remaining stage.
            limit = (100 - y) / 100 * iw / ih
            positioning = f"position:absolute;left:{x:.4f}%;top:{y:.4f}%;width:{w:.4f}%;max-width:calc(var(--footer-height) * {limit:.8f})"
            # Reuse an existing identical web-button asset; otherwise copy the selected source.
            existing = dist / "media/buttons" / name
            payload = path.read_bytes()
            if existing.is_file() and not existing.is_symlink() and existing.read_bytes() == payload:
                rel = "media/buttons/" + quote(name)
            else:
                rel = "media/footer/" + quote(name)
                assets.append((dist / "media/footer" / name, payload))
            alt = html.escape(item.get("name") or name, quote=True)
            img_style = "display:block;width:100%;height:auto"
            target = item.get("target") or ""
            try:
                link = urlsplit(target)
                valid = link.scheme in {"http", "https"} and link.hostname and not link.username and not link.password
            except ValueError:
                valid = False
            if name == "metoda-november-2026.png":
                img = f'<img src="{rel}" alt="{alt}" width="{iw}" height="{ih}" style="{img_style}">'
                markup.append(f'      <a href="{rel}" download="{html.escape(name, quote=True)}" aria-label="Скачать веб-кнопку metoda (PNG)" style="{positioning}">{img}</a>')
            elif valid:
                # Local media links also work in the localhost preview.
                if target.startswith("https://metoda.neocities.org/media/"):
                    target = target.removeprefix("https://metoda.neocities.org/")
                img = f'<img src="{rel}" alt="{alt}" width="{iw}" height="{ih}" style="{img_style}">'
                markup.append(f'      <a href="{html.escape(target, quote=True)}" style="{positioning}">{img}</a>')
            else:
                markup.append(f'      <img src="{rel}" alt="{alt}" width="{iw}" height="{ih}" style="{positioning};display:block;height:auto">')
        index = dist / "index.html"
        old = index.read_text(encoding="utf-8")
        footer = '<footer class="home-footer" aria-label="Web buttons" style="position:relative;overflow:visible">\n      <div class="footer-layout">\n' + "\n".join(markup) + "\n      </div>\n    </footer>"
        new, replaced = re.subn(r'<footer class="home-footer" aria-label="Web buttons"(?: style="[^"]*")?>.*?</footer>', lambda _: footer, old, flags=re.S)
        if replaced != 1:
            raise ValueError("Не найден однозначный футер в главной странице.")
        # Validate everything before copying; publish HTML last. Do not remove any unrelated assets.
        for path, payload in assets:
            if path.is_symlink() or path.parent.resolve() != (dist.resolve() / "media/footer"):
                raise ValueError("Недопустимый путь к изображению.")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(payload)
        temp = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=index.parent, delete=False) as handle:
                temp = Path(handle.name)
                handle.write(new)
            temp.chmod(index.stat().st_mode & 0o777)
            os.replace(temp, index)
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)
        return {"saved": len(entries)}

# Idea (not copied code): https://github.com/tapio/live-server — inject a reload
# client into served HTML, without editing the publishable files. Reuse this
# Python server and poll file metadata rather than adding a WebSocket dependency.
def preview_revision(dist):
    digest = hashlib.sha256()
    for path in sorted(dist.rglob("*")):
        rel = path.relative_to(dist)
        if any(part.startswith(".") for part in rel.parts) or path.is_symlink():
            continue
        try:
            if path.is_file():
                stat = path.stat()
                digest.update(os.fsencode(str(rel)))
                digest.update(f"\0{stat.st_mtime_ns}\0{stat.st_size}\0".encode())
        except FileNotFoundError:
            pass  # An editor may replace a file while we scan.
    return digest.hexdigest()


def preview_html(path, dist):
    revision = preview_revision(dist)
    payload = path.read_bytes()
    script = f"""<script data-sff-live-reload>
(() => {{
  const initial = {json.dumps(revision)};
  let previous = initial;
  async function check() {{
    try {{
      const response = await fetch('/dist/__live-reload', {{cache: 'no-store'}});
      if (response.ok) {{
        const {{revision}} = await response.json();
        if (revision !== initial && revision === previous) {{
          location.reload();
          return;
        }}
        previous = revision;
      }}
    }} catch (_) {{ /* Retry when the local server comes back. */ }}
    setTimeout(check, 1000);
  }}
  setTimeout(check, 1000);
}})();
</script>""".encode()
    # Keep the actual dist files and their published checksums unchanged.
    end = payload.lower().rfind(b"</body>")
    return payload + script if end < 0 else payload[:end] + script + payload[end:]


class Handler(BaseHTTPRequestHandler):
    def send_data(self, code, payload, kind, *, site=False, editor=False):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if not site:
            policy = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
            if editor:
                policy += "; img-src 'self' blob: data:"
            self.send_header("Content-Security-Policy", policy)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def json(self, data, code=200):
        self.send_data(code, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def recognized(self):
        return self.headers.get("Host") == "127.0.0.1:" + str(self.server.server_port)

    def do_GET(self):
        if not self.recognized():
            self.send_error(403)
            return
        path = unquote(urlsplit(self.path).path)
        if path == "/":
            self.send_response(303)
            self.send_header("Location", PREFIX)
            self.end_headers()
            return
        legacy = {
            "/admin/text-branches": "/admin/text-branches/admin.html",
            "/admin/text-branches/": "/admin/text-branches/admin.html",
            "/admin/metteur-en-pages": "/admin/metteur-en-pages/",
            "/features/admin": "/admin/",
            "/features/admin/": "/admin/",
            "/features/admin/index.html": "/admin/",
            "/features/text-branches/admin.html": "/admin/text-branches/admin.html",
            "/features/metteur-en-pages": "/admin/metteur-en-pages/",
            "/features/metteur-en-pages/": "/admin/metteur-en-pages/",
            "/features/metteur-en-pages/index.html": "/admin/metteur-en-pages/",
            "/features/web-folklore": PREFIX,
            "/features/web-folklore/": PREFIX,
            "/features/web-folklore/index.html": PREFIX,
        }
        if path in legacy:
            self.send_response(303)
            query = urlsplit(self.path).query
            self.send_header("Location", legacy[path] + ("?admin=1" if legacy[path] == PREFIX and query == "admin=1" else ""))
            self.end_headers()
            return
        if path in LEGACY_PREFIXES or path == PREFIX.rstrip("/"):
            query = urlsplit(self.path).query
            self.send_response(303)
            self.send_header("Location", PREFIX + ("?" + query if query == "admin=1" else ""))
            self.end_headers()
            return
        candidate = None
        editor_asset = False
        if path == "/admin":
            self.send_response(303)
            self.send_header("Location", "/admin/")
            self.end_headers()
            return
        if path == "/admin/":
            candidate = ROOT / "admin/index.html"
        elif path in {"/admin/text-branches/admin.html", "/admin/text-branches/admin.css",
                      "/admin/text-branches/admin.js", "/admin/text-branches/normalize-layout.js", "/admin/bayer-dither/dither.js", "/admin/bayer-dither/demo.html",
                      "/admin/bayer-dither/style.css", "/admin/bayer-dither/sprouts.jpg",
                      "/admin/bayer-dither/sandbox.html", "/admin/bayer-dither/sandbox.js"}:
            candidate = ROOT / path.lstrip("/")
            editor_asset = True
        elif path.startswith("/admin/metteur-en-pages/"):
            folder = ROOT / "admin/metteur-en-pages"
            rel = path.removeprefix("/admin/metteur-en-pages/") or "index.html"
            if not any(not part or part.startswith(".") or "\x00" in part for part in rel.split("/")):
                resolved = (folder / rel).resolve()
                if folder in resolved.parents and resolved.suffix.lower() in {".html", ".js", ".css", ".png", ".svg", ".jpg", ".jpeg"}:
                    candidate = resolved
                    editor_asset = True
        elif path.startswith(PREFIX):
            rel = path[len(PREFIX):]
            if rel == "api/session":
                self.json({"token": TOKEN})
                return
            if rel == "api/files":
                self.json(sorted(p.name for p in self.server.collection.iterdir() if image_path(self.server.collection, p.name)))
                return
            if not rel or rel in PUBLIC:
                candidate = self.server.catalog if rel == "catalog.json" else HERE / (rel or "index.html")
        elif path.startswith((COLLECTION_PATH, LEGACY_COLLECTION_PATH)):
            prefix = COLLECTION_PATH if path.startswith(COLLECTION_PATH) else LEGACY_COLLECTION_PATH
            candidate = image_path(self.server.collection, path.removeprefix(prefix))
        elif path == "/dist":
            self.send_response(303)
            self.send_header("Location", "/dist/")
            self.end_headers()
            return
        elif path.startswith("/dist/"):
            dist = ROOT / "dist"
            if path == "/dist/__live-reload":
                self.json({"revision": preview_revision(dist)})
                return
            parts = path.removeprefix("/dist/").split("/")
            if not any(part.startswith(".") or "\x00" in part for part in parts):
                resolved = (dist / "/".join(parts)).resolve()
                if resolved.is_dir():
                    if not path.endswith("/"):
                        self.send_response(303)
                        self.send_header("Location", urlsplit(self.path).path + "/")
                        self.end_headers()
                        return
                    resolved = (resolved / "index.html").resolve()
                if dist in resolved.parents and not any(part.startswith(".") for part in resolved.relative_to(dist).parts):
                    # The site uses inline scripts/styles and external embeds.
                    # Keep the stricter catalogue policy scoped to the catalogue.
                    if resolved.is_file():
                        kind = mimetypes.guess_type(str(resolved))[0] or "application/octet-stream"
                        payload = preview_html(resolved, dist) if kind == "text/html" else resolved.read_bytes()
                        self.send_data(200, payload, kind, site=True)
                        return
        if candidate is None or not candidate.is_file():
            self.send_error(404)
            return
        kind = (CURSOR_MIME if candidate.suffix.lower() == ".cur"
                else mimetypes.guess_type(str(candidate))[0] or "application/octet-stream")
        self.send_data(200, candidate.read_bytes(), kind + ("; charset=utf-8" if kind.startswith("text/") or kind == "application/json" else ""), editor=editor_asset)

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        path = unquote(urlsplit(self.path).path)
        writers = {
            PREFIX + "api/entry": save_entry,
            PREFIX + "api/entry/delete": delete_entry,
            PREFIX + "api/other-collections": add_other_collection,
            PREFIX + "api/footer-layout": save_footer,
        }
        if not self.recognized() or path not in writers:
            self.json({"error": "Недоступно."}, 403)
            return
        origin = "http://127.0.0.1:" + str(self.server.server_port)
        if self.headers.get("Origin") != origin or not secrets.compare_digest(self.headers.get("X-Catalog-Token", ""), TOKEN):
            self.json({"error": "Обнови страницу локального редактора."}, 403)
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 32000 or self.headers.get_content_type() != "application/json":
                raise ValueError("Неверный формат записи.")
            data = json.loads(self.rfile.read(size))
            self.json(writers[path](self.server.collection, self.server.catalog, data))
        except ValueError as exc:
            self.json({"error": str(exc)}, 400)
        except OSError:
            self.json({"error": "Не удалось записать catalog.json."}, 500)

if __name__ == "__main__":
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--port", type=int, default=PORT)
    arg.add_argument("--collection", type=Path, default=ROOT / COLLECTION_NAME)
    arg.add_argument("--catalog", type=Path, default=HERE / "catalog.json")
    args = arg.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.collection = args.collection.resolve()
        server.catalog = args.catalog.resolve()
        print(f"http://127.0.0.1:{server.server_port}{PREFIX}", flush=True)
        server.serve_forever()
