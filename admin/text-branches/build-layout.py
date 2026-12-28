"""Apply the approved branch geometry from the editor's saved JSON to dist."""
import argparse
import json
import os
import re
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PREFIX = "window.METODA_BRANCH_DATA = "
NUMBER = r"-?(?:\d+(?:\.\d+)?|\.\d+)"
POINT = rf"\s+({NUMBER})\s+({NUMBER})"
PATH = re.compile(rf"M{POINT}(?:\s+L{POINT})+")


def build(export, dest):
    draft = json.loads(export.read_text(encoding="utf-8"))
    if draft.get("format") == "metoda-site-layout":
        draft = draft["branches"]
    approved = json.loads(dest.read_text(encoding="utf-8").strip().removeprefix(PREFIX).removesuffix(";"))
    known = {entry["id"]: entry for entry in approved["paths"]}
    seen = set()
    for entry in draft["paths"]:
        key = entry["id"]
        if key not in known:
            continue
        if key in seen:
            raise ValueError(f"Повтор ветви: {key}")
        curve = entry["d"].strip()
        if len(curve) > 250_000 or not PATH.fullmatch(curve):
            raise ValueError(f"Некорректная кривая: {key}")
        if any(not -0.1 <= float(n) <= 1.1 for n in re.findall(NUMBER, curve)):
            raise ValueError(f"Координата вне диапазона: {key}")
        scale = entry.get("textScale", 1)
        if type(scale) not in (int, float) or not .7 <= scale <= 1.7:
            raise ValueError(f"Некорректный масштаб: {key}")
        known[key]["d"] = curve
        if scale == 1:
            known[key].pop("textScale", None)
        else:
            known[key]["textScale"] = scale
        seen.add(key)
    if not seen:
        raise ValueError("В экспорте нет известных ветвей.")
    payload = PREFIX + json.dumps(approved, ensure_ascii=False, separators=(",", ":")) + ";\n"
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=dest.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(payload)
        os.chmod(temporary, dest.stat().st_mode & 0o777)
        os.replace(temporary, dest)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return len(seen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path, help="Скачанный из локального редактора JSON")
    parser.add_argument("--dist", type=Path, default=ROOT / "dist", help="Каталог готового сайта")
    args = parser.parse_args()
    output = args.dist / "scripts/branch-data.js"
    try:
        count = build(args.export, output)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
        parser.exit(1, f"Сборка не записана: {error}\n")
    print(f"Обновлено ветвей: {count}. Сайт не опубликован.")
