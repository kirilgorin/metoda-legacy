#!/usr/bin/env python3
"""Publish the committed dist/ only, using the official Neocities API.
Reference: https://neocities.org/api (request formats and hash comparison).
Keychain: service neocities-metoda, account metoda. No key is stored here.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import secrets
import subprocess
import tarfile
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
API = "https://neocities.org/api/"
SITE = "metoda"


def committed_files():
    archive = subprocess.check_output(
        ["git", "-C", str(ROOT), "archive", "--format=tar", "HEAD", "dist"]
    )
    files = {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as bundle:
        for member in bundle:
            if member.isfile():
                name = member.name.removeprefix("dist/")
                if any(part.startswith(".") for part in Path(name).parts):
                    continue
                # Neocities free hosting cannot serve this audio; the pages use Cloudflare.
                if name == "media/Moscow_was_not_under_construction_at_once_too.mp3":
                    continue
                if any(c in name for c in ('"', '\r', '\n', '\\')):
                    raise SystemExit(f"Unsupported filename: {name}")
                files[name] = bundle.extractfile(member).read()
    if "index.html" not in files:
        raise SystemExit("Committed dist/index.html is missing.")
    return files


def keychain_key():
    try:
        return subprocess.check_output(
            ["/usr/bin/security", "find-generic-password", "-a", SITE,
             "-s", "neocities-metoda", "-w"], stderr=subprocess.DEVNULL
        ).decode().strip()
    except subprocess.CalledProcessError:
        raise SystemExit("Neocities API key is missing or Keychain access denied.") from None


def api(key, endpoint, payload=None, content_type=None):
    headers = {"Authorization": f"Bearer {key}"}
    if content_type:
        headers["Content-Type"] = content_type
    req = Request(API + endpoint, data=payload, headers=headers)
    try:
        with urlopen(req, timeout=120) as response:
            result = json.load(response)
    except HTTPError as exc:
        try:
            result = json.load(exc)
        except (ValueError, OSError):
            raise SystemExit(f"{endpoint}: HTTP {exc.code}") from None
    if result.get("result") != "success":
        message = str(result.get("message", result.get("error_type", "Unknown error")))
        raise SystemExit(f"{endpoint}: {message.replace(key, '[redacted]')}")
    return result


def compare(key, files):
    hashes = {name: hashlib.sha1(data).hexdigest() for name, data in files.items()}
    result = api(key, "upload_hash", urlencode(hashes).encode(),
                 "application/x-www-form-urlencoded")["files"]
    return {name: data for name, data in files.items() if result.get(name) is not True}


def multipart(files):
    boundary = "metoda-" + secrets.token_hex(24)
    body = bytearray()
    for name, data in files.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{Path(name).name}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode())
        body.extend(data)
        body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())
    if len(body) >= 100_000_000:
        raise SystemExit("Upload exceeds the Neocities 100 MB request limit.")
    return bytes(body), f"multipart/form-data; boundary={boundary}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish", action="store_true", help="Upload changed files; otherwise dry run.")
    args = parser.parse_args()
    files = committed_files()
    key = keychain_key()
    if not key:
        raise SystemExit("Empty API key.")
    info = api(key, "info")["info"]
    if info.get("sitename") != SITE:
        raise SystemExit("Unexpected site; no files uploaded.")
    changed = compare(key, files)
    print(f"{SITE}: {len(files)} committed files, {len(changed)} changed.")
    for name in sorted(changed):
        print(name)
    if not args.publish:
        print("Dry run: nothing uploaded.")
        return
    if changed:
        payload, content_type = multipart(changed)
        api(key, "upload", payload, content_type)
    remaining = compare(key, files)
    if remaining:
        raise SystemExit(f"Verification failed: {len(remaining)} files differ.")
    print(f"Verified all {len(files)} files. No remote files deleted.")


if __name__ == "__main__":
    main()
