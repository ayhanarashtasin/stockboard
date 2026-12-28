"""StockBoard web server — CoinMarketCap-style mobile web app for real TradingView stocks.

  python server.py            local only:  http://127.0.0.1:8780
  python server.py --team     also reachable on your LAN
"""

from __future__ import annotations

import argparse
import gzip
import json
import mimetypes
import os
import queue
import socket
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict

import market as mk

STATIC = mk.ROOT / "static"
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("font/woff2", ".woff2")

CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: https://s3-symbol-logo.tradingview.com https:; "
    "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60

    def log_message(self, *_: Any) -> None:
        pass

    def _send(self, body: bytes, ctype: str, status: int = 200, cache: str = "no-store") -> None:
        packed = len(body) > 1400 and "gzip" in self.headers.get("Accept-Encoding", "") and "woff2" not in ctype
        if packed:
            body = gzip.compress(body, 5)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", CSP)
        if packed:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, data: Any, status: int = 200) -> None:
        self._send(json.dumps(data, separators=(",", ":")).encode("utf-8"), "application/json; charset=utf-8", status)

    def do_GET(self) -> None:
        url = urllib.parse.urlsplit(self.path)
        try:
            if url.path.startswith("/api/"):
                query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
                if url.path == "/api/live":
                    self._live(query)
                else:
                    self._api(url.path[5:].strip("/").split("/"), query)
            else:
                self._static(urllib.parse.unquote(url.path))
        except (BrokenPipeError, ConnectionError, TimeoutError):
            self.close_connection = True
        except (ValueError, KeyError) as exc:
            self._json({"error": str(exc).strip("'\"")}, 400)
        except Exception as exc:
            mk.log(f"{self.path}: {type(exc).__name__}: {exc}")
            self._json({"error": "TradingView data source did not respond. Please try again."}, 502)

    def _static(self, path: str) -> None:
        target = (STATIC / path.lstrip("/")).resolve()
        if target.is_relative_to(STATIC) and target.is_file():
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            if "vendor" in target.parts:
                cache = "public, max-age=604800"
            elif target.name == "icons.svg":
                # Safari re-requests the sprite for every new icon; without this, icons show up blank while it loads.
                cache = "public, max-age=3600"
            else:
                cache = "no-cache"
            self._send(target.read_bytes(), ctype, cache=cache)
        elif "." in path.rsplit("/", 1)[-1] and not path.startswith("/stocks/"):
            self._send(b"Not found", "text/plain", 404)
        else:
            self._send((STATIC / "index.html").read_bytes(), "text/html; charset=utf-8", cache="no-cache")

    def _api(self, parts: list, q: Dict[str, str]) -> None:
        head = parts[0]
        if head == "stock" and len(parts) in (2, 3):
            ident = urllib.parse.unquote(parts[1])
            sub = parts[2] if len(parts) == 3 else ""
            try:
                if sub == "":
                    return self._json(mk.detail(ident))
                if sub == "chart":
                    return self._json(mk.chart(ident, q.get("range", "1D")))
                if sub == "candles":
                    return self._json(mk.candles(ident, q.get("interval", "15m")))
                if sub == "news":
                    return self._json({"items": mk.stock_news(ident)})
            except ValueError as exc:
                return self._json({"error": str(exc)}, 404)
        elif head == "index" and len(parts) == 3 and parts[2] == "chart":
            ident = urllib.parse.unquote(parts[1])
            return self._json(mk.chart(ident, q.get("range", "1D"), is_index=True))
        elif len(parts) == 1:
            if head == "board":
                b = mk.BOARD
                rows = b.slim_rows(desktop=q.get("view") == "desktop")
                return self._json({"rows": rows, "updated": b.updated, "complete": b.complete, "fx": b.fx})
            if head == "summary":
                return self._json(mk.summary())
            if head == "news":
                return self._json({"items": mk.stock_news(q.get("s"))})
            if head == "search":
                return self._json({"rows": mk.search(q.get("q", ""))})
            if head == "sparklines":
                syms = [urllib.parse.unquote(x).strip().upper() for x in q.get("s", "").split(",") if ":" in x]
                sparks = mk.DESKTOP_SPARKS if q.get("view") == "desktop" else mk.SPARKS
                return self._json({"items": sparks.get_many(syms)})
            if head == "health":
                # 503 with no stocks, so Render never reports an empty app as healthy.
                return self._json({
                    "stocks": len(mk.BOARD.rows),
                    "savedList": mk.BOARD.stale(),
                    "stocksUpdated": mk.BOARD.updated,
                    "stocksError": mk.BOARD.error,
                    "live": mk.HUB.connected,
                    "viewers": mk.HUB.viewers(),
                    "source": "TradingView",
                }, 200 if mk.BOARD.rows else 503)
        self._json({"error": "Not found"}, 404)

    def _live(self, q: Dict[str, str]) -> None:
        raw = [urllib.parse.unquote(x).strip().upper() for x in q.get("s", "").split(",")[:150] if ":" in x]
        syms = {s for s in raw if s.split(":", 1)[0] not in mk.tv.BLOCKED_EXCHANGES}
        if not syms:
            raise ValueError("no valid stock symbols")
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        sid, ticks = mk.HUB.join(syms)
        try:
            self.wfile.write(b"retry: 3000\n\n")
            while True:
                batch: Dict[str, dict] = {}
                try:
                    tick = ticks.get(timeout=15)
                    batch[tick["s"]] = tick
                    time.sleep(0.25)
                    while True:
                        tick = ticks.get_nowait()
                        batch[tick["s"]] = tick
                except queue.Empty:
                    pass
                body = (
                    f"data: {json.dumps(list(batch.values()), separators=(',', ':'))}\n\n"
                    if batch
                    else ": keep-alive\n\n"
                )
                self.wfile.write(body.encode("utf-8"))
                self.wfile.flush()
        finally:
            mk.HUB.leave(sid)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128
    allow_reuse_address = False

    def handle_error(self, request: Any, client_address: Any) -> None:
        import sys
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
            return
        super().handle_error(request, client_address)


def lan_address() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
    except OSError:
        return "this-computer"


def main() -> None:
    ap = argparse.ArgumentParser(description="StockBoard")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8780")))
    ap.add_argument("--team", action="store_true", help="allow LAN access")
    args = ap.parse_args()
    hosted = "RENDER" in os.environ
    server = Server(("0.0.0.0" if args.team or hosted else "127.0.0.1", args.port), Handler)
    mk.start_background()
    print(f"StockBoard is running:  http://127.0.0.1:{args.port}", flush=True)
    if args.team:
        print(f"For your team:          http://{lan_address()}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
