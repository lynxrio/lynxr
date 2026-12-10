"""Authenticated, loopback-only research experience. Never serves raw catalog files."""

import argparse
import json
import secrets
import sqlite3
import threading
import time
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from .auth import LocalAuth
from .engine import load_catalog
from .workspace import Workspace

WEB = Path(__file__).parent / "web"
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"


def create_server(catalog, auth, workspace, port=8768):
    sessions, lock = {}, threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def reply(self, status, value, kind="application/json", cookie=None):
            data = (
                value
                if isinstance(value, bytes)
                else json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
            )
            self.send_response(status)
            for k, v in {
                "Content-Type": kind + "; charset=utf-8",
                "Content-Length": str(len(data)),
                "Cache-Control": "no-store",
                "Content-Security-Policy": CSP,
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
                "Cross-Origin-Resource-Policy": "same-origin",
            }.items():
                self.send_header(k, v)
            if cookie:
                self.send_header("Set-Cookie", cookie)
            self.end_headers()
            self.wfile.write(data)

        def boundary(self):
            host = "127.0.0.1:" + str(self.server.server_port)
            origin = "http://" + host
            public_shell = self.command == "GET" and urlsplit(self.path).path in (
                "/",
                "/app.js",
                "/style.css",
                "/albert.woff2",
                "/plex.woff2",
            )
            if (
                self.headers.get("Host") != host
                or self.headers.get("Origin", origin) != origin
                or (
                    self.headers.get("Sec-Fetch-Site") == "cross-site"
                    and not public_shell
                )
            ):
                raise PermissionError("Private same-origin research workspace only")
            if len(self.path) > 2000:
                raise ValueError("Request too long")

        def identity(self):
            bearer = self.headers.get("Authorization", "")
            if bearer.startswith("Bearer "):
                token = bearer[7:]
            else:
                cookies = SimpleCookie(self.headers.get("Cookie", ""))
                sid = cookies.get("lynxr_research")
                with lock:
                    session = sessions.get(sid.value if sid else "")
                if not session or session[1] < time.monotonic():
                    raise PermissionError("Sign in again")
                token = session[0]
            return auth.user(token), token

        def handle_request(self):
            self.boundary()
            path = urlsplit(self.path).path
            if self.command == "GET" and path in ("/albert.woff2", "/plex.woff2"):
                name = (
                    "albert-sans-latin-wght.woff2"
                    if path == "/albert.woff2"
                    else "ibm-plex-mono-latin-400.woff2"
                )
                return self.reply(
                    200,
                    (Path(__file__).resolve().parents[2] / "fonts" / name).read_bytes(),
                    "font/woff2",
                )
            if self.command == "GET" and path in ("/", "/app.js", "/style.css"):
                file, kind = {
                    "/": ("index.html", "text/html"),
                    "/app.js": ("app.js", "text/javascript"),
                    "/style.css": ("style.css", "text/css"),
                }[path]
                return self.reply(200, (WEB / file).read_bytes(), kind)
            body = None
            if self.command == "POST":
                if self.headers.get("Origin") != "http://127.0.0.1:" + str(
                    self.server.server_port
                ):
                    raise PermissionError("Same-origin confirmation required")
                n = int(self.headers.get("Content-Length", "0"))
                if (
                    not 0 < n <= 50000
                    or self.headers.get_content_type() != "application/json"
                ):
                    raise ValueError("Bounded JSON required")
                body = json.loads(self.rfile.read(n))
                if not isinstance(body, dict):
                    raise ValueError("JSON object required")
            if path == "/session" and self.command == "POST":
                token = auth.login(body.get("email"), body.get("password"))
                sid = secrets.token_urlsafe(32)
                with lock:
                    # Bound memory and remove expired sessions; tokens are never persisted/logged.
                    for key in list(sessions):
                        if sessions[key][1] < time.monotonic():
                            del sessions[key]
                    if len(sessions) >= 32:
                        raise PermissionError("Workspace session limit reached")
                    sessions[sid] = token, time.monotonic() + 1800
                return self.reply(
                    200,
                    {"signed_in": True},
                    cookie="lynxr_research="
                    + sid
                    + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800",
                )
            owner, token = self.identity()
            if path == "/logout" and self.command == "POST":
                cookies = SimpleCookie(self.headers.get("Cookie", ""))
                sid = cookies.get("lynxr_research")
                with lock:
                    sessions.pop(sid.value if sid else "", None)
                return self.reply(
                    200,
                    {},
                    cookie="lynxr_research=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
                )
            if path == "/api/session" and self.command == "GET":
                return self.reply(
                    200, {"owner": owner, "brands": auth.brands(token, owner)}
                )
            if path == "/api/intelligence" and self.command == "GET":
                query = parse_qs(urlsplit(self.path).query, max_num_fields=12)
                params = {k: v[0] for k, v in query.items()}
                brand = next(
                    (
                        b
                        for b in auth.brands(token, owner)
                        if b["id"] == params.get("brand")
                    ),
                    None,
                )
                return self.reply(
                    200,
                    catalog.query(
                        params.get("source", "educational-reels"),
                        {
                            k: v
                            for k, v in params.items()
                            if k not in ("source", "brand", "order")
                        },
                        brand,
                        params.get("order", "evidence"),
                    ),
                )
            if path == "/api/preparations":
                catalog.source("educational-reels")
                if self.command == "GET":
                    return self.reply(
                        200, {"owner_id": owner, "preparations": workspace.list(owner)}
                    )
                if self.command == "POST":
                    return self.reply(
                        201,
                        workspace.save(owner, body, catalog, auth.brands(token, owner)),
                    )
            return self.reply(404, {"error": "Not available"})

        def run_request(self):
            try:
                self.handle_request()
            except PermissionError:
                self.reply(
                    401, {"error": "Sign in to this private research workspace."}
                )
            except (
                ValueError,
                TypeError,
                KeyError,
                OSError,
                sqlite3.Error,
                CookieError,
            ):
                self.reply(
                    400,
                    {
                        "error": "Request unavailable. Check source eligibility, owned brand and authored script."
                    },
                )

        do_GET = run_request
        do_POST = run_request

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main():
    p = argparse.ArgumentParser(
        description="Private historical format research; no production or inference"
    )
    p.add_argument("--data-dir", type=Path, required=True)
    p.add_argument("--split", type=Path, required=True)
    p.add_argument("--workspace", type=Path, required=True)
    p.add_argument("--mobile-backend", type=Path, required=True)
    p.add_argument("--port", type=int, default=8768)
    a = p.parse_args()
    server = create_server(
        load_catalog(a.data_dir, a.split),
        LocalAuth.from_local_stack(a.mobile_backend),
        Workspace(a.workspace),
        a.port,
    )
    print(
        f"Format Intelligence · private research preview · http://127.0.0.1:{server.server_port}",
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
