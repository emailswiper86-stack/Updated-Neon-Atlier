#!/usr/bin/env python3
"""Lightweight zero-dependency local HTTP server for Neon Atelier PRO."""

from __future__ import annotations

import argparse
import io
import ipaddress
import json
import mimetypes
import os
import platform
import re
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP_NAME = "Neon Atelier PRO"
DEFAULT_HOST = "0.0.0.0"
DEFAULT_PORT = 8000

ROOT_DIR = Path(__file__).resolve().parent
PREBUILT_DIR = ROOT_DIR / "prebuilt"
DIST_DIR = ROOT_DIR / "dist"
RUNTIME_DIR = ROOT_DIR / "runtime"
APP_DATA_DIR = ROOT_DIR / "app_data"
BLOBS_DIR = APP_DATA_DIR / "blobs"
LIBRARY_FILE = APP_DATA_DIR / "library.json"
DATA_LOCK = threading.Lock()
MAX_UPLOAD_BYTES = 64 * 1024 * 1024
SAFE_BLOB_KEY_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")

def _detect_blob_mime(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"GIF8"):
        return "image/gif"
    head = data[:256].lstrip()
    if head.startswith(b"<svg") or head.startswith(b"<?xml"):
        return "image/svg+xml"
    return "application/octet-stream"

ESBUILD_VERSION = "0.25.12"
TAILWIND_VERSION = "v4.3.5"
NPM_PACKAGES = [
    ("react", "https://registry.npmjs.org/react/-/react-19.3.1.tgz"),
    ("react-dom", "https://registry.npmjs.org/react-dom/-/react-dom-19.3.1.tgz"),
    ("scheduler", "https://registry.npmjs.org/scheduler/-/scheduler-0.28.0.tgz"),
    ("lucide-react", "https://registry.npmjs.org/lucide-react/-/lucide-react-0.546.0.tgz"),
]

# Explicit MIME overrides prevent Windows Registry quirks (e.g., .js mapped to text/plain).
MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
}


def is_bundle_complete(bundle_dir: Path) -> bool:
    """Verify index.html and its local /assets/* references exist."""
    index_file = bundle_dir / "index.html"
    if not index_file.is_file():
        return False
    try:
        html = index_file.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    refs = re.findall(r'(?:src|href)="(/assets/[^"]+)"', html)
    if not refs:
        return False
    for ref in refs:
        target = bundle_dir / ref.lstrip("/")
        if not target.is_file() or target.stat().st_size == 0:
            return False
    return True


def resolve_bundle_dir() -> Path | None:
    if is_bundle_complete(PREBUILT_DIR):
        return PREBUILT_DIR
    if is_bundle_complete(DIST_DIR):
        return DIST_DIR
    return None


def _platform_tool_urls() -> tuple[str, str, str, str]:
    """Return (esbuild_tgz_url, esbuild_bin_name, tailwind_url, tailwind_bin_name)."""
    system = platform.system().lower()
    machine = platform.machine().lower()
    is_arm = machine in ("arm64", "aarch64")
    is_x86 = machine in ("x86", "i386", "i686")

    if system == "windows":
        if is_arm:
            esbuild_pkg = "win32-arm64"
        elif is_x86:
            esbuild_pkg = "win32-ia32"
        else:
            esbuild_pkg = "win32-x64"
        esbuild_url = f"https://registry.npmjs.org/@esbuild/{esbuild_pkg}/-/{esbuild_pkg}-{ESBUILD_VERSION}.tgz"
        tailwind_url = f"https://github.com/tailwindlabs/tailwindcss/releases/download/{TAILWIND_VERSION}/tailwindcss-windows-x64.exe"
        return esbuild_url, "esbuild.exe", tailwind_url, "tailwindcss.exe"

    if system == "darwin":
        arch = "arm64" if is_arm else "x64"
        esbuild_pkg = f"darwin-{arch}"
        esbuild_url = f"https://registry.npmjs.org/@esbuild/{esbuild_pkg}/-/{esbuild_pkg}-{ESBUILD_VERSION}.tgz"
        tailwind_url = f"https://github.com/tailwindlabs/tailwindcss/releases/download/{TAILWIND_VERSION}/tailwindcss-macos-{arch}"
        return esbuild_url, "esbuild", tailwind_url, "tailwindcss"

    arch = "arm64" if is_arm else "x64"
    esbuild_pkg = f"linux-{arch}"
    esbuild_url = f"https://registry.npmjs.org/@esbuild/{esbuild_pkg}/-/{esbuild_pkg}-{ESBUILD_VERSION}.tgz"
    tailwind_url = f"https://github.com/tailwindlabs/tailwindcss/releases/download/{TAILWIND_VERSION}/tailwindcss-linux-{arch}"
    return esbuild_url, "esbuild", tailwind_url, "tailwindcss"


def _download_bytes(url: str, label: str) -> bytes:
    print(f"  Downloading {label}...")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "NeonAtelierPRO-Setup/1.0"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def _download_to_file(url: str, dest: Path, label: str, executable: bool = False) -> None:
    if dest.is_file() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_dest = dest.with_suffix(dest.suffix + ".tmp")
    print(f"  Downloading {label}...")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "NeonAtelierPRO-Setup/1.0"},
    )
    with urllib.request.urlopen(req, timeout=90) as resp, tmp_dest.open("wb") as out:
        shutil.copyfileobj(resp, out, length=128 * 1024)
    if executable and os.name != "nt":
        tmp_dest.chmod(tmp_dest.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    tmp_dest.replace(dest)


def _extract_npm_package(tgz_bytes: bytes, dest_dir: Path) -> None:
    if dest_dir.exists():
        shutil.rmtree(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(tgz_bytes), mode="r:gz") as tf:
        for member in tf.getmembers():
            if not member.isfile():
                continue
            parts = Path(member.name).parts
            rel_parts = parts[1:] if len(parts) > 1 and parts[0] == "package" else parts
            if not rel_parts:
                continue
            target = (dest_dir / Path(*rel_parts)).resolve()
            try:
                target.relative_to(dest_dir.resolve())
            except ValueError:
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            src = tf.extractfile(member)
            if src is not None:
                with src, target.open("wb") as out:
                    shutil.copyfileobj(src, out)


def build_prebuilt_without_node() -> Path:
    """Build the production bundle into prebuilt/ using standalone esbuild + tailwindcss (no Node.js)."""
    src_entry = ROOT_DIR / "src" / "main.tsx"
    src_css = ROOT_DIR / "src" / "index.css"
    index_tpl = ROOT_DIR / "index.html"
    if not src_entry.is_file() or not index_tpl.is_file():
        raise RuntimeError("Missing source files (src/main.tsx or index.html) needed to prepare bundle.")

    print()
    print(f"[{APP_NAME}] Preparing prebuilt application bundle (one-time setup, no Node.js required)...")

    tools_dir = RUNTIME_DIR / "tools"
    pkg_modules = RUNTIME_DIR / "pkg" / "node_modules"
    esbuild_url, esbuild_name, tailwind_url, tailwind_name = _platform_tool_urls()
    esbuild_bin = tools_dir / esbuild_name
    tailwind_bin = tools_dir / tailwind_name

    # 1. Standalone esbuild binary (zero Node.js)
    if not esbuild_bin.is_file() or esbuild_bin.stat().st_size == 0:
        tgz_bytes = _download_bytes(esbuild_url, "standalone JS bundler (esbuild)")
        tools_dir.mkdir(parents=True, exist_ok=True)
        extracted = False
        with tarfile.open(fileobj=io.BytesIO(tgz_bytes), mode="r:gz") as tf:
            for member in tf.getmembers():
                if member.isfile() and member.name.endswith(esbuild_name):
                    src = tf.extractfile(member)
                    if src is not None:
                        tmp_bin = esbuild_bin.with_suffix(".tmp")
                        with src, tmp_bin.open("wb") as out:
                            shutil.copyfileobj(src, out)
                        if os.name != "nt":
                            tmp_bin.chmod(tmp_bin.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
                        tmp_bin.replace(esbuild_bin)
                        extracted = True
                        break
        if not extracted:
            raise RuntimeError("Could not extract standalone esbuild binary.")

    # 2. Standalone Tailwind CSS CLI binary (zero Node.js)
    _download_to_file(tailwind_url, tailwind_bin, "standalone CSS compiler (Tailwind v4)", executable=True)

    # 3. Pure-JS frontend packages (no npm, no build tools)
    for pkg_name, pkg_url in NPM_PACKAGES:
        pkg_dir = pkg_modules / pkg_name
        if not (pkg_dir / "package.json").is_file():
            tgz_bytes = _download_bytes(pkg_url, f"package {pkg_name}")
            _extract_npm_package(tgz_bytes, pkg_dir)

    # 4. Build cleanly into staging dir then swap into prebuilt/
    staging_dir = ROOT_DIR / "prebuilt.tmp"
    if staging_dir.exists():
        shutil.rmtree(staging_dir)
    staging_assets = staging_dir / "assets"
    staging_assets.mkdir(parents=True, exist_ok=True)

    public_dir = ROOT_DIR / "public"
    if public_dir.is_dir():
        shutil.copytree(public_dir, staging_dir, dirs_exist_ok=True)

    src_assets = ROOT_DIR / "src" / "assets"
    if src_assets.is_dir():
        shutil.copytree(src_assets, staging_dir / "src" / "assets", dirs_exist_ok=True)

    # Compile Tailwind v4 CSS
    print("  Compiling stylesheet...")
    css_out = staging_assets / "app.css"
    subprocess.run(
        [str(tailwind_bin), "-i", str(src_css), "-o", str(css_out), "--minify"],
        cwd=str(ROOT_DIR),
        check=True,
    )

    # Bundle & minify React/TSX app
    print("  Bundling application...")
    js_out = staging_assets / "app.js"
    env = os.environ.copy()
    env["NODE_PATH"] = str(pkg_modules)
    subprocess.run(
        [
            str(esbuild_bin),
            str(src_entry),
            "--bundle",
            "--minify",
            "--format=esm",
            "--jsx=automatic",
            "--define:process.env.NODE_ENV=\"production\"",
            "--loader:.css=empty",
            "--alias:@=.",
            f"--outfile={js_out}",
        ],
        cwd=str(ROOT_DIR),
        env=env,
        check=True,
    )

    # Generate prebuilt/index.html
    html = index_tpl.read_text(encoding="utf-8")
    html = re.sub(
        r'<script\s+type="module"\s+src="/src/main\.tsx"\s*>\s*</script>',
        '<script type="module" src="/assets/app.js"></script>',
        html,
    )
    if "/assets/app.css" not in html:
        html = html.replace("</head>", '    <link rel="stylesheet" href="/assets/app.css" />\n  </head>', 1)
    (staging_dir / "index.html").write_text(html, encoding="utf-8")

    if not is_bundle_complete(staging_dir):
        raise RuntimeError("Prebuilt bundle verification failed after compilation.")

    if PREBUILT_DIR.exists():
        shutil.rmtree(PREBUILT_DIR)
    staging_dir.replace(PREBUILT_DIR)
    print(f"[{APP_NAME}] Prebuilt application ready in {PREBUILT_DIR.name}/.")
    return PREBUILT_DIR


def guess_mime_type(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext in MIME_OVERRIDES:
        return MIME_OVERRIDES[ext]
    guessed, _ = mimetypes.guess_type(str(file_path))
    return guessed or "application/octet-stream"


def probe_existing_instance(port: int, timeout: float = 1.2) -> str:
    """Return 'atelier', 'busy', or 'free' for 127.0.0.1:port."""
    url = f"http://127.0.0.1:{port}/api/health"
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw)
            if isinstance(data, dict) and data.get("ok") and data.get("app") == APP_NAME:
                return "atelier"
            return "busy"
    except urllib.error.HTTPError:
        return "busy"
    except Exception:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.6):
                return "busy"
        except OSError:
            return "free"


def is_private_lan_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
        return ip.version == 4 and ip.is_private and not ip.is_loopback and not ip.is_link_local
    except ValueError:
        return False


def detect_lan_ip() -> str | None:
    """Detect the primary LAN IPv4 address without sending outbound traffic."""
    candidates: list[str] = []

    for probe_target in ("192.168.1.1", "10.0.0.1", "8.8.8.8"):
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(0.3)
            sock.connect((probe_target, 80))
            ip = sock.getsockname()[0]
            if is_private_lan_ip(ip) and ip not in candidates:
                candidates.append(ip)
        except OSError:
            pass
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if is_private_lan_ip(ip) and ip not in candidates:
                candidates.append(ip)
    except OSError:
        pass

    return candidates[0] if candidates else None


class AtelierHTTPServer(ThreadingHTTPServer):
    # On Windows, disable SO_REUSEADDR so two servers cannot bind the same port simultaneously.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True

    def __init__(self, server_address: tuple[str, int], handler_class, dist_dir: Path, port: int):
        self.dist_dir = dist_dir.resolve()
        self.port = port
        super().__init__(server_address, handler_class)


class AtelierRequestHandler(BaseHTTPRequestHandler):
    server: AtelierHTTPServer
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        return

    def _send_json(self, status: HTTPStatus, payload: dict, send_body: bool = True) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if send_body:
            self.wfile.write(body)

    def _send_file(self, file_path: Path, cache_control: str, send_body: bool = True) -> None:
        try:
            stat_info = file_path.stat()
            mime = guess_mime_type(file_path)
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(stat_info.st_size))
            self.send_header("Cache-Control", cache_control)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if send_body:
                with file_path.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, length=64 * 1024)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _resolve_safe_path(self, rel_path: str) -> Path | None:
        clean = rel_path.lstrip("/")
        if not clean:
            return self.server.dist_dir / "index.html"
        try:
            candidate = (self.server.dist_dir / clean).resolve()
            candidate.relative_to(self.server.dist_dir)
            return candidate
        except (ValueError, OSError):
            return None

    def _read_request_body(self) -> bytes | None:
        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            return b""
        try:
            length = int(raw_len)
        except ValueError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Content-Length"})
            return None
        if length < 0 or length > MAX_UPLOAD_BYTES:
            self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"error": "Payload too large"})
            return None
        return self.rfile.read(length) if length > 0 else b""

    def _send_blob_bytes(self, data: bytes, mime: str, send_body: bool = True) -> None:
        try:
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "public, max-age=3600")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if send_body:
                self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _handle_request(self, send_body: bool) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        req_path = urllib.parse.unquote(parsed.path or "/")

        if req_path == "/api/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "app": APP_NAME,
                    "mode": "prebuilt-python",
                    "port": self.server.port,
                },
                send_body=send_body,
            )
            return

        if req_path == "/api/library":
            with DATA_LOCK:
                if not LIBRARY_FILE.is_file():
                    self._send_json(HTTPStatus.OK, {"exists": False, "library": None}, send_body=send_body)
                    return
                try:
                    data = json.loads(LIBRARY_FILE.read_text(encoding="utf-8"))
                except Exception:
                    self._send_json(HTTPStatus.OK, {"exists": False, "library": None}, send_body=send_body)
                    return
            self._send_json(HTTPStatus.OK, {"exists": True, "library": data}, send_body=send_body)
            return

        if req_path.startswith("/api/blobs/"):
            blob_key = req_path[len("/api/blobs/"):]
            if not SAFE_BLOB_KEY_RE.fullmatch(blob_key):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid blob key"}, send_body=send_body)
                return
            blob_file = (BLOBS_DIR / blob_key).resolve()
            try:
                blob_file.relative_to(BLOBS_DIR.resolve())
            except ValueError:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"}, send_body=send_body)
                return
            if not blob_file.is_file():
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Blob not found"}, send_body=send_body)
                return
            data = blob_file.read_bytes()
            mime_file = blob_file.with_name(f"{blob_key}.mime")
            mime = mime_file.read_text(encoding="utf-8").strip() if mime_file.is_file() else _detect_blob_mime(data)
            self._send_blob_bytes(data, mime, send_body=send_body)
            return

        candidate = self._resolve_safe_path(req_path)
        if candidate is None:
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"}, send_body=send_body)
            return

        if candidate.is_file():
            if candidate.name == "index.html":
                cache = "no-cache"
            elif req_path.startswith("/assets/"):
                cache = "public, max-age=31536000, immutable"
            else:
                cache = "public, max-age=3600"
            self._send_file(candidate, cache, send_body=send_body)
            return

        if req_path.startswith("/assets/") or "." in Path(req_path).name:
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"}, send_body=send_body)
            return

        index_file = self.server.dist_dir / "index.html"
        if index_file.is_file():
            self._send_file(index_file, "no-cache", send_body=send_body)
        else:
            self._send_json(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                {"error": "Prebuilt index.html is missing."},
                send_body=send_body,
            )

    def _handle_write(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        req_path = urllib.parse.unquote(parsed.path or "/")

        if req_path == "/api/library":
            raw = self._read_request_body()
            if raw is None:
                return
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON body"})
                return
            with DATA_LOCK:
                APP_DATA_DIR.mkdir(parents=True, exist_ok=True)
                tmp = LIBRARY_FILE.with_suffix(".json.tmp")
                tmp.write_text(json.dumps(payload), encoding="utf-8")
                tmp.replace(LIBRARY_FILE)
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if req_path.startswith("/api/blobs/"):
            blob_key = req_path[len("/api/blobs/"):]
            if not SAFE_BLOB_KEY_RE.fullmatch(blob_key):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid blob key"})
                return
            raw = self._read_request_body()
            if raw is None:
                return
            mime = (self.headers.get("Content-Type") or "").split(";")[0].strip() or _detect_blob_mime(raw)
            with DATA_LOCK:
                BLOBS_DIR.mkdir(parents=True, exist_ok=True)
                target = BLOBS_DIR / blob_key
                tmp = BLOBS_DIR / f"{blob_key}.tmp"
                tmp.write_bytes(raw)
                tmp.replace(target)
                target.with_name(f"{blob_key}.mime").write_text(mime, encoding="utf-8")
            self._send_json(HTTPStatus.OK, {"ok": True, "blobKey": blob_key})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_GET(self) -> None:
        try:
            self._handle_request(send_body=True)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_HEAD(self) -> None:
        try:
            self._handle_request(send_body=False)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_PUT(self) -> None:
        try:
            self._handle_write()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_POST(self) -> None:
        try:
            self._handle_write()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        req_path = urllib.parse.unquote(parsed.path or "/")
        try:
            if req_path == "/api/blobs":
                with DATA_LOCK:
                    if BLOBS_DIR.exists():
                        shutil.rmtree(BLOBS_DIR, ignore_errors=True)
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
            if req_path.startswith("/api/blobs/"):
                blob_key = req_path[len("/api/blobs/"):]
                if not SAFE_BLOB_KEY_RE.fullmatch(blob_key):
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid blob key"})
                    return
                with DATA_LOCK:
                    target = BLOBS_DIR / blob_key
                    mime_target = BLOBS_DIR / f"{blob_key}.mime"
                    target.unlink(missing_ok=True)
                    mime_target.unlink(missing_ok=True)
                self._send_json(HTTPStatus.OK, {"ok": True})
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def print_banner(port: int, lan_ip: str | None) -> None:
    print()
    print("============================================================")
    print(f"  {APP_NAME}  —  Local Prebuilt Server")
    print("============================================================")
    print(f"  PC / Desktop : http://localhost:{port}")
    if lan_ip:
        print(f"  Phone (Wi-Fi): http://{lan_ip}:{port}")
        print()
        print("  Phone Tip: Make sure your phone is on the same Wi-Fi.")
        print("  If your phone cannot connect on Windows, run")
        print("  setup-firewall.bat once to allow Private Wi-Fi traffic.")
    else:
        print("  Phone (Wi-Fi): No active private LAN IP detected.")
    print()
    print("  Keep this window open while using Neon Atelier PRO.")
    print("  Press Ctrl+C or close this window to stop the server.")
    print("============================================================")
    print(flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=f"Run {APP_NAME} local server")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", DEFAULT_PORT)),
        help=f"Port to listen on (default: {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--host",
        default=os.environ.get("HOST", DEFAULT_HOST),
        help=f"Host interface to bind (default: {DEFAULT_HOST})",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not automatically open the desktop browser",
    )
    args = parser.parse_args()

    mimetypes.init()
    for ext, mime in MIME_OVERRIDES.items():
        mimetypes.add_type(mime.split(";")[0], ext, strict=False)

    # Single-instance & occupied-port check before building or binding
    status = probe_existing_instance(args.port)
    if status == "atelier":
        print(f"[{APP_NAME}] Already running on port {args.port}. Opening browser tab...")
        if not args.no_browser:
            webbrowser.open(f"http://localhost:{args.port}")
        return 0
    if status == "busy":
        print(
            f"[ERROR] Port {args.port} is already in use by another application.\n"
            f"Close the conflicting app or run with a different port (e.g. PORT=8080).",
            file=sys.stderr,
        )
        return 1

    bundle_dir = resolve_bundle_dir()
    if bundle_dir is None:
        try:
            bundle_dir = build_prebuilt_without_node()
        except Exception as exc:
            print(
                f"[ERROR] Failed to prepare prebuilt application bundle: {exc}\n"
                "Please check your internet connection for first-time setup and try again.",
                file=sys.stderr,
            )
            return 1

    try:
        server = AtelierHTTPServer((args.host, args.port), AtelierRequestHandler, bundle_dir, args.port)
    except OSError as exc:
        if probe_existing_instance(args.port) == "atelier":
            print(f"[{APP_NAME}] Already running on port {args.port}. Opening browser tab...")
            if not args.no_browser:
                webbrowser.open(f"http://localhost:{args.port}")
            return 0
        print(
            f"[ERROR] Unable to start server on {args.host}:{args.port}: {exc}\n"
            f"Check if another program is using port {args.port}.",
            file=sys.stderr,
        )
        return 1

    stop_event = threading.Event()

    def request_stop(_signum=None, _frame=None) -> None:
        stop_event.set()

    signal.signal(signal.SIGINT, request_stop)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, request_stop)

    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    lan_ip = detect_lan_ip()
    print_banner(args.port, lan_ip)

    if not args.no_browser:
        def open_browser_when_ready() -> None:
            time.sleep(0.35)
            try:
                webbrowser.open(f"http://localhost:{args.port}")
            except Exception:
                pass

        threading.Thread(target=open_browser_when_ready, daemon=True).start()

    try:
        while not stop_event.is_set():
            stop_event.wait(0.4)
    except KeyboardInterrupt:
        pass
    finally:
        print(f"\n[{APP_NAME}] Shutting down cleanly...")
        try:
            server.shutdown()
            server.server_close()
        except Exception:
            pass
        server_thread.join(timeout=2.0)
        print(f"[{APP_NAME}] Server stopped.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
