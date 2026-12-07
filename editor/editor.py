#!/usr/bin/env python3
"""
Site editor — a small local helper that lets the editor page (editor/index.html)
save changes to content.js and add photos to the photos/ folder.

Start it by double-clicking "Edit Site.command" in the website folder.
It only runs on this computer (nobody else can reach it) and stops when you
close the Terminal window or press "Stop editor" on the page.
"""
import http.server
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.parse
import webbrowser

PORT = 8421
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONTENT = os.path.join(ROOT, "content.js")
PHOTOS = os.path.join(ROOT, "photos")
DELETED = os.path.join(PHOTOS, "_deleted")
BACKUPS = os.path.join(ROOT, "editor", "backups")
TOKEN = secrets.token_urlsafe(24)
MAX_UPLOAD = 80 * 1024 * 1024
LONG_EDGE = 2400  # photos larger than this are scaled down (same advice as content.js)
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif", ".tif", ".tiff"}
WEB_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
STRING_RE = re.compile(r'(?:file|cover)\s*:\s*"((?:[^"\\]|\\.)*)"')


def slugify(text, fallback="photo"):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return text[:60].strip("-") or fallback


def split_content():
    """Return (text before PROJECTS, PROJECTS text)."""
    with open(CONTENT, encoding="utf-8") as f:
        text = f.read()
    i = text.find("const PROJECTS")
    if i < 0:
        raise ValueError("Couldn't find 'const PROJECTS' in content.js")
    return text[:i], text[i:]


def referenced(text):
    out = set()
    for m in STRING_RE.finditer(text):
        try:
            out.add(json.loads('"' + m.group(1) + '"'))
        except ValueError:
            pass
    return out


def js(s):
    return json.dumps(s, ensure_ascii=False)


def render_projects(projects):
    lines = ["const PROJECTS = ["]
    for p in projects:
        lines += [
            "  {",
            f"    slug: {js(p['slug'])},",
            f"    title: {js(p['title'])},",
            f"    year: {js(p['year'])},",
            f"    description: {js(p['description'])},",
            f"    cover: {js(p['cover'])},",
            "    photos: [",
        ]
        for ph in p["photos"]:
            lines.append(f"      {{ file: {js(ph['file'])}, caption: {js(ph['caption'])} }},")
        lines += ["    ],", "  },"]
    lines.append("];")
    return "\n".join(lines) + "\n"


def safe_photo_path(rel):
    """A path like photos/x/y.jpg that exists inside the photos folder."""
    if not isinstance(rel, str) or not rel.startswith("photos/") or "\\" in rel:
        return None
    full = os.path.realpath(os.path.join(ROOT, rel))
    if not full.startswith(os.path.realpath(PHOTOS) + os.sep) or not os.path.isfile(full):
        return None
    if full.startswith(os.path.realpath(DELETED) + os.sep):
        return None
    return full


def clean_text(v, limit):
    if not isinstance(v, str):
        return ""
    v = v.replace("\r", "").strip()
    return v[:limit]


def validate(projects):
    if not isinstance(projects, list):
        raise ValueError("Bad data")
    seen = set()
    out = []
    for p in projects:
        slug = p.get("slug", "")
        if not isinstance(slug, str) or not SLUG_RE.match(slug):
            raise ValueError(f"Gallery web name '{slug}' isn't valid")
        if slug in seen:
            raise ValueError(f"Two galleries share the web name '{slug}'")
        seen.add(slug)
        title = clean_text(p.get("title"), 120)
        if not title:
            raise ValueError("Every gallery needs a title")
        photos = []
        for ph in p.get("photos") or []:
            f = ph.get("file") if isinstance(ph, dict) else None
            if not safe_photo_path(f):
                raise ValueError(f"Photo not found: {f}")
            photos.append({"file": f, "caption": clean_text(ph.get("caption"), 300).replace("\n", " ")})
        cover = p.get("cover") or ""
        if cover and not any(ph["file"] == cover for ph in photos):
            cover = ""
        if not cover and photos:
            cover = photos[0]["file"]
        out.append({
            "slug": slug,
            "title": title.replace("\n", " "),
            "year": clean_text(p.get("year"), 40).replace("\n", " "),
            "description": clean_text(p.get("description"), 1000).replace("\n", " "),
            "cover": cover,
            "photos": photos,
        })
    return out


def backup():
    os.makedirs(BACKUPS, exist_ok=True)
    shutil.copy2(CONTENT, os.path.join(BACKUPS, time.strftime("content-%Y-%m-%d_%H-%M-%S.js")))
    old = sorted(f for f in os.listdir(BACKUPS) if f.startswith("content-"))
    for f in old[:-20]:  # keep the 20 most recent
        os.remove(os.path.join(BACKUPS, f))


def save(projects):
    projects = validate(projects)
    head, old_projects = split_content()
    before = referenced(old_projects)
    after = {ph["file"] for p in projects for ph in p["photos"]}
    backup()
    tmp = CONTENT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(head + render_projects(projects))
    os.replace(tmp, CONTENT)
    # Give the pages a new version tag so visitors' browsers fetch the new content.js.
    subprocess.run(["bash", os.path.join(ROOT, "editor", "stamp-versions.sh")], capture_output=True)
    # Photos no longer used anywhere go to photos/_deleted (not erased).
    moved = []
    for rel in sorted(before - after):
        if rel in head:  # still used by the banner or home page photos
            continue
        full = safe_photo_path(rel)
        if not full:
            continue
        dest = os.path.join(DELETED, os.path.relpath(full, os.path.realpath(PHOTOS)))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.exists(dest):
            base, ext = os.path.splitext(dest)
            dest = f"{base}-{int(time.time())}{ext}"
        shutil.move(full, dest)
        moved.append(rel)
    return {"ok": True, "moved": moved}


def store_upload(slug, filename, data):
    if not SLUG_RE.match(slug or ""):
        raise ValueError("Bad gallery name")
    base, ext = os.path.splitext(filename)
    ext = ext.lower()
    if ext not in IMAGE_EXT:
        raise ValueError(f"{filename} isn't a photo file (use JPG, PNG, WEBP or HEIC)")
    folder = os.path.join(PHOTOS, slug)
    os.makedirs(folder, exist_ok=True)
    name = slugify(base)

    def free(stem, e):
        path, n = os.path.join(folder, stem + e), 2
        while os.path.exists(path):
            path, n = os.path.join(folder, f"{stem}-{n}{e}"), n + 1
        return path

    tmp_dir = os.path.join(ROOT, "editor", ".incoming")
    os.makedirs(tmp_dir, exist_ok=True)
    tmp = os.path.join(tmp_dir, secrets.token_hex(8) + ext)
    with open(tmp, "wb") as f:
        f.write(data)
    try:
        # Convert to a web-friendly JPG and scale down huge files using macOS's built-in sips.
        converted = False
        if shutil.which("sips") and ext not in {".gif"}:
            dest = free(name, ".jpg")
            cmd = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "82"]
            size = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", tmp],
                                  capture_output=True, text=True)
            dims = [int(x) for x in re.findall(r"pixel(?:Width|Height):\s*(\d+)", size.stdout)]
            if dims and max(dims) > LONG_EDGE:
                cmd += ["-Z", str(LONG_EDGE)]
            if ext in {".jpg", ".jpeg"} and not (dims and max(dims) > LONG_EDGE):
                shutil.move(tmp, dest)  # already a reasonable JPG: keep it untouched
                converted = True
            else:
                r = subprocess.run(cmd + [tmp, "--out", dest], capture_output=True)
                converted = r.returncode == 0 and os.path.isfile(dest)
                if not converted and os.path.exists(dest):
                    os.remove(dest)
        if not converted:
            if ext not in WEB_EXT:
                raise ValueError(f"Couldn't convert {filename}. Export it as a JPG and try again.")
            dest = free(name, ".jpg" if ext == ".jpeg" else ext)
            shutil.move(tmp, dest)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return os.path.relpath(dest, ROOT).replace(os.sep, "/")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        pass  # keep the Terminal window quiet

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("localhost", "127.0.0.1")

    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.host_ok():
            return self.send_error(403)
        path = urllib.parse.urlparse(self.path).path
        if path in ("/editor", "/editor/", "/editor/index.html"):
            with open(os.path.join(ROOT, "editor", "index.html"), encoding="utf-8") as f:
                body = f.read().replace("__EDITOR_TOKEN__", TOKEN).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        if path.startswith("/editor/backups") or path.startswith("/editor/.incoming") or path.endswith(".py"):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        if not self.host_ok() or self.headers.get("X-Editor-Token") != TOKEN:
            return self.send_json(403, {"error": "Please reload the editor page."})
        url = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(url.query)
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_UPLOAD:
            return self.send_json(413, {"error": "That file is too large (80 MB max)."})
        data = self.rfile.read(length)
        try:
            if url.path == "/api/save":
                return self.send_json(200, save(json.loads(data)["projects"]))
            if url.path == "/api/upload":
                name = urllib.parse.unquote(self.headers.get("X-Filename") or "photo.jpg")
                rel = store_upload(q.get("gallery", [""])[0], os.path.basename(name), data)
                return self.send_json(200, {"file": rel})
            if url.path == "/api/quit":
                self.send_json(200, {"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            self.send_json(404, {"error": "Unknown action"})
        except (ValueError, KeyError, TypeError) as e:
            self.send_json(400, {"error": str(e)})
        except Exception as e:  # pragma: no cover
            self.send_json(500, {"error": f"Something went wrong: {e}"})


def main():
    url = f"http://localhost:{PORT}/editor/"
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("The editor is already running — opening it in your browser.")
        webbrowser.open(url)
        return
    print("\n  Site editor is running.")
    print(f"  {url}\n")
    print("  Leave this window open while you edit.")
    print("  When you're done, click \"Stop editor\" on the page or close this window.\n")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    server.server_close()
    print("  Editor stopped. You can close this window.")


if __name__ == "__main__":
    main()
