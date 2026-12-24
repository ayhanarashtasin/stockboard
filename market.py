"""Market data layer for StockBoard.

Uses the client in stocks_client.py and adds what a
shared team site needs: a full-market snapshot (so sorting and filtering cover every
stock), strict stock checks for tokens, and one upstream price socket for everybody.
"""

from __future__ import annotations

import json
import pathlib
import queue
import socket
import threading
import time
from collections import OrderedDict
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

ROOT = pathlib.Path(__file__).resolve().parent
import stocks_client as sc

DATA_DIR = ROOT / "data"
STOCK = sc.ASSET_TYPE_STOCK

BOARD_REFRESH_SEC = 180
TOKENS_REFRESH_SEC = 600
INDEX_REFRESH_SEC = 6 * 3600
PAGE_PAUSE_SEC = 0.4


def log(msg: str) -> None:
    print(time.strftime("%H:%M:%S"), msg, flush=True)


# --------------------------------------------------------------------------- cache
class Cache:
    """TTL cache: one upstream call per key at a time, old value served if upstream fails."""

    def __init__(self, max_items: int = 800) -> None:
        self._lock = threading.Lock()
        self._items: "OrderedDict[str, Tuple[float, Any]]" = OrderedDict()
        self._key_locks: Dict[str, threading.Lock] = {}
        self._max = max_items

    def get(self, key: str, ttl: float, load: Callable[[], Any]) -> Any:
        with self._lock:
            hit = self._items.get(key)
            if hit and time.monotonic() < hit[0]:
                self._items.move_to_end(key)
                return hit[1]
            key_lock = self._key_locks.setdefault(key, threading.Lock())
        with key_lock:
            with self._lock:
                hit = self._items.get(key)
                if hit and time.monotonic() < hit[0]:
                    return hit[1]
            try:
                value = load()
            except ValueError:
                raise
            except Exception:
                if hit:
                    with self._lock:  # brief back-off before asking upstream again
                        self._items[key] = (time.monotonic() + 15, hit[1])
                    return hit[1]
                raise
            with self._lock:
                self._items[key] = (time.monotonic() + ttl, value)
                self._items.move_to_end(key)
                while len(self._items) > self._max:
                    old, _ = self._items.popitem(last=False)
                    self._key_locks.pop(old, None)
            return value


CACHE = Cache()


# --------------------------------------------------------------------------- snapshots
def _slim_stock(s: Dict[str, Any], exchange: Optional[str]) -> Dict[str, Any]:
    return {
        "id": s["rwaId"],
        "iid": s.get("rwaIntId"),
        "rank": s.get("rank"),
        "name": s.get("name"),
        "slug": s.get("slug"),
        "sym": s.get("symbol"),
        "ex": exchange,
        "price": s.get("assetPrice"),
        "chg": s.get("assetPriceChangePercent"),
        "chg1h": s.get("assetPriceChangePercent1h"),
        "chg7d": s.get("assetPriceChangePercent7d"),
        "mcap": s.get("assetMarketCap"),
        "vol": s.get("assetVolume24h"),
        "tprice": s.get("tokenizedPrice"),
        "tmcap": s.get("tokenizedMarketCap"),
        "tvol": s.get("tokenizedVolume24h"),
        "spread": s.get("arbitrageSpreadPercent"),
        "status": s.get("marketStatus"),
        "tokens": len(s.get("tokenList") or []),
    }


def is_stock_id(rwa_id: Any) -> bool:
    return bool(rwa_id) and str(rwa_id) in sc._STOCK_BY_ID


def _slim_token(t: Dict[str, Any]) -> Dict[str, Any]:
    q = (t.get("quotes") or [{}])[0]
    platform = t.get("platform") or {}
    under = sc._STOCK_BY_ID.get(str(t.get("underlyingRwaId"))) or {}
    return {
        "id": t.get("id"),
        "name": t.get("name"),
        "sym": t.get("symbol"),
        "rank": t.get("cmcRank"),
        "issuer": t.get("issuer"),
        "issuerId": t.get("issuerId"),
        "chain": platform.get("name"),
        "chainId": platform.get("id"),
        "address": platform.get("token_address"),
        "slug": under.get("slug"),
        "stock": under.get("symbol"),
        "stockId": t.get("underlyingRwaId"),
        "price": q.get("price"),
        "chg1h": q.get("percentChange1h"),
        "chg": q.get("percentChange24h"),
        "chg7d": q.get("percentChange7d"),
        "mcap": q.get("marketCap"),
        "vol": q.get("volume24h"),
        "volChg": q.get("volumePercentChange"),
        "pairs": t.get("marketPairCount"),
    }


class Snapshot:
    """Rows refreshed in the background and saved to disk so a restart is instant."""

    def __init__(self, name: str, every: float, load: Callable[[Callable[[List[dict]], None]], List[dict]]) -> None:
        self.name, self.every, self._load = name, every, load
        self.rows: List[Dict[str, Any]] = []
        self.updated: float = 0.0
        self.complete = False
        self.error: Optional[str] = None
        self._file = DATA_DIR / f"{name}.json"

    def restore(self) -> None:
        try:
            saved = json.loads(self._file.read_text("utf-8"))
            self.rows, self.updated, self.complete = saved["rows"], saved["updated"], True
        except (OSError, ValueError, KeyError):
            pass

    def _partial(self, rows: List[dict]) -> None:
        if not self.complete:  # first ever load: show rows as they arrive
            self.rows, self.updated = list(rows), time.time()

    def refresh(self) -> None:
        rows = self._load(self._partial)
        if not rows:
            raise RuntimeError("upstream returned no rows")
        if self.complete and len(rows) < 0.8 * len(self.rows):
            raise RuntimeError(f"only {len(rows)} of about {len(self.rows)} rows came back")
        self.rows, self.updated, self.complete, self.error = rows, time.time(), True, None
        DATA_DIR.mkdir(exist_ok=True)
        tmp = self._file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"rows": rows, "updated": self.updated}, separators=(",", ":")), "utf-8")
        tmp.replace(self._file)

    def run_forever(self) -> None:
        fails = 0
        while True:
            try:
                self.refresh()
                fails = 0
                log(f"{self.name}: {len(self.rows)} rows")
            except Exception as exc:  # keep the previous rows, retry with back-off
                fails += 1
                self.error = str(exc)
                log(f"{self.name}: refresh failed ({exc})")
            time.sleep(self.every if not fails else min(20 * 2**fails, 900))


def _load_board(partial: Callable[[List[dict]], None]) -> List[dict]:
    sc._load_rwa_index()
    rows: Dict[str, dict] = {}
    start, size, total = 1, 500, None
    # Upstream cuts pages by overall rank before removing non-stocks, so pages can be
    # short. Walk by rank and stop once every stock is in, or after the end is empty.
    empty = 0
    while empty < 2 and start < 30000:
        page = sc.get_stocks_list(start=start, limit=size)
        total = total or int(page.get("totalCount") or 0)
        items = page["rwaList"]
        empty = 0 if items else empty + 1
        for s in items:
            exchange = (sc._STOCK_BY_ID.get(s["rwaId"]) or {}).get("exchangeName")
            rows[s["rwaId"]] = _slim_stock(s, exchange)
        partial(list(rows.values()))
        if total and len(rows) >= total:
            break
        start += size
        time.sleep(PAGE_PAUSE_SEC)
    ordered = sorted(rows.values(), key=lambda r: r["rank"] or 10**9)
    for n, r in enumerate(ordered, 1):  # upstream ranks include gold and funds; number stocks only
        r["rank"] = n
    return ordered


def _load_tokens(partial: Callable[[List[dict]], None]) -> List[dict]:
    sc._load_rwa_index()
    rows: Dict[Any, dict] = {}
    start, size = 1, 200
    while True:
        # No `aux` here: naming aux fields makes upstream drop platform and tags.
        data = sc._get_json(
            f"{sc._API}/data-api/v3/rwa/list/allTokens",
            {"start": start, "limit": size, "tagSlugs": "tokenized-stock", "convert": "USD"},
        )["data"]
        items = data.get("cryptoCurrencyList") or []
        for t in items:
            # A token counts only if the asset behind it is listed as a stock.
            if is_stock_id(t.get("underlyingRwaId")):
                rows[t["id"]] = _slim_token(t)
        partial(list(rows.values()))
        start += size
        if not items or start > int(data.get("totalCount") or 0):
            break
        time.sleep(PAGE_PAUSE_SEC)
    return sorted(rows.values(), key=lambda r: -(r["mcap"] or 0))


BOARD = Snapshot("board", BOARD_REFRESH_SEC, _load_board)
TOKENS = Snapshot("tokens", TOKENS_REFRESH_SEC, _load_tokens)


def _refresh_index_forever() -> None:
    while True:
        time.sleep(INDEX_REFRESH_SEC)
        try:
            sc._load_rwa_index(force_refresh=True)
        except Exception as exc:
            log(f"stock index refresh failed ({exc})")


def start_background() -> None:
    for snap in (BOARD, TOKENS):
        snap.restore()
        threading.Thread(target=snap.run_forever, name=snap.name, daemon=True).start()
    threading.Thread(target=_refresh_index_forever, name="index", daemon=True).start()


# --------------------------------------------------------------------------- summaries
def _shares(rows: List[dict], key: str, top: int = 5) -> List[dict]:
    totals: Dict[str, float] = {}
    for r in rows:
        totals[r.get(key) or "Unknown"] = totals.get(r.get(key) or "Unknown", 0) + (r["mcap"] or 0)
    total = sum(totals.values())
    if not total:
        return []
    ranked = sorted(totals.items(), key=lambda kv: -kv[1])
    out = [{"name": n, "value": v, "pct": 100 * v / total} for n, v in ranked[:top]]
    rest = sum(v for _, v in ranked[top:])
    if rest:
        out.append({"name": "Others", "value": rest, "pct": 100 * rest / total})
    return out


def _change(rows: List[dict], value: str, pct: str) -> Optional[float]:
    """Change of a total, rebuilt from each row's own percentage change."""
    now = before = 0.0
    for r in rows:
        v, p = r.get(value), r.get(pct)
        if v and p is not None and p > -100:
            now += v
            before += v / (1 + p / 100)
    return 100 * (now - before) / before if before else None


def summary() -> Dict[str, Any]:
    stocks, tokens = BOARD.rows, TOKENS.rows
    moves = [s["chg"] for s in stocks if s["chg"] is not None]
    # Small, thinly traded names swing wildly and would fill the movers list.
    liquid = [s for s in stocks if s["chg"] is not None and (s["mcap"] or 0) >= 2e9 and (s["vol"] or 0) >= 5e6]
    liquid.sort(key=lambda s: s["chg"])
    return {
        "stocks": len(stocks),
        "up": sum(m > 0 for m in moves),
        "down": sum(m < 0 for m in moves),
        "flat": sum(m == 0 for m in moves),
        "status": stocks[0]["status"] if stocks else None,
        "tokenCount": len(tokens),
        "tokenMcap": sum(t["mcap"] or 0 for t in tokens),
        "tokenMcapChg": _change(tokens, "mcap", "chg"),
        "tokenVol": sum(t["vol"] or 0 for t in tokens),
        "tokenVolChg": _change(tokens, "vol", "volChg"),
        "issuers": _shares(tokens, "issuer"),
        "chains": _shares(tokens, "chain"),
        "gainers": liquid[::-1][:5],
        "losers": liquid[:5],
        "updated": BOARD.updated,
        "complete": BOARD.complete,
        "tokensComplete": TOKENS.complete,
    }


# --------------------------------------------------------------------------- one stock
def detail(ident: str) -> Dict[str, Any]:
    slug = sc.resolve_stock(ident)["slug"]
    d = CACHE.get(f"detail:{slug}", 20, lambda: sc.get_stock_detail(slug))
    try:
        sess = CACHE.get(f"sess:{slug}", 120, lambda: sc.get_stock_sessions(slug))
    except Exception:
        sess = None
    rank = next((r["rank"] for r in BOARD.rows if r["id"] == d.get("rwaId")), None) if BOARD.complete else None
    return {"detail": {**d, "rank": rank}, "sessions": sess}


def chart(ident: str, range_: str) -> Dict[str, Any]:
    slug = sc.resolve_stock(ident)["slug"]
    if range_ not in sc.CHART_RANGE_INTERVALS:
        raise ValueError("range must be one of " + ", ".join(sc.CHART_RANGE_INTERVALS))
    ttl = {"1D": 45, "7D": 120, "1M": 300}.get(range_, 1800)
    data = CACHE.get(f"chart:{slug}:{range_}", ttl, lambda: sc.get_stock_chart(slug, range_=range_))

    def series(name: str) -> List[list]:
        out: List[list] = []
        for p in data.get("points") or []:
            v = p.get(name)  # overnight points have tokens only, old points assets only
            if v and v[0] is not None:
                t = int(p["s"]) // 1000
                if not out or t > out[-1][0]:
                    out.append([t, v[0], v[1] if len(v) > 1 else None])
        return out

    return {"stock": series("assets"), "token": series("tokens")}


CANDLE_DAYS = {"15m": 10, "1h": 45, "4h": 180, "1d": 1100, "7d": 3650}


def candles(ident: str, interval: str) -> List[list]:
    slug = sc.resolve_stock(ident)["slug"]
    if interval not in CANDLE_DAYS:
        raise ValueError("interval must be one of " + ", ".join(CANDLE_DAYS))
    data = CACHE.get(
        f"ohlcv:{slug}:{interval}", 60 if interval == "15m" else 300,
        lambda: sc.get_stock_ohlcv(slug, interval=interval, days=CANDLE_DAYS[interval]),
    )
    from datetime import datetime
    out: List[list] = []
    for q in data.get("quotes") or []:
        if None in (q.get("open"), q.get("high"), q.get("low"), q.get("close")):
            continue
        t = int(datetime.fromisoformat(q["timestamp"].replace("Z", "+00:00")).timestamp())
        if not out or t > out[-1][0]:
            out.append([t, q["open"], q["high"], q["low"], q["close"], q.get("volume")])
    return out


def markets(ident: str, category: str, center: str) -> Dict[str, Any]:
    slug = sc.resolve_stock(ident)["slug"]
    if category not in ("spot", "perpetual", "futures") or center not in ("all", "cex", "dex"):
        raise ValueError("unknown market filter")
    return CACHE.get(
        f"mkts:{slug}:{category}:{center}", 60,
        lambda: sc.get_stock_tokenized_markets(slug, limit=100, category=category, center_type=center),
    )


def brokers(ident: str) -> Dict[str, Any]:
    slug = sc.resolve_stock(ident)["slug"]
    return CACHE.get(f"brokers:{slug}", 600, lambda: sc.get_stock_tradfi_markets(slug))


def tokens_of(ident: str, backing: int) -> Dict[str, Any]:
    slug = sc.resolve_stock(ident)["slug"]
    return CACHE.get(f"toks:{slug}:{backing}", 90, lambda: sc.get_stock_tokens(slug, cr_type=backing, page_size=50))


def social(ident: str) -> Dict[str, Any]:
    rec = sc.resolve_stock(ident)
    slug, rid = rec["slug"], rec["id"]
    out: Dict[str, Any] = {"sentiment": None, "posts": []}
    try:
        s = CACHE.get(f"sent:{slug}", 300, lambda: sc.get_stock_sentiment(slug))
        out["sentiment"] = (s.get("detail") or [None])[0]
    except Exception as exc:
        log(f"sentiment {slug}: {exc}")
    try:
        data = CACHE.get(f"posts:{slug}", 180, lambda: sc.get_stock_social_posts(slug))
    except Exception as exc:
        log(f"posts {slug}: {exc}")
        out["error"] = "The community feed did not load."
        return out
    for p in data.get("list") or []:
        # Upstream pads the feed with unrelated coin posts. Keep ones tagging this stock.
        if not any(r.get("rwaId") == rid for r in p.get("rwas") or []):
            continue
        o = p.get("owner") or {}
        out["posts"].append({
            "id": p.get("gravityId"), "name": o.get("nickname"), "handle": o.get("handle"),
            "avatar": (o.get("avatar") or {}).get("url"), "text": p.get("textContent"),
            "time": int(p.get("postTime") or 0), "likes": int(p.get("likeCount") or 0),
            "comments": int(p.get("commentCount") or 0), "views": int(p.get("impressionCount") or 0),
        })
    return out


def onchain(platform: int) -> List[dict]:
    """Tokenized stocks trading in on-chain pools. Paired meme coins are left out."""
    if platform and platform not in sc.DEX_STOCK_PLATFORM_IDS:
        raise ValueError("unknown network")

    def load() -> List[dict]:
        sc._load_rwa_index()
        ids = (platform,) if platform else sc.DEX_STOCK_PLATFORM_IDS
        rows: List[dict] = []
        cursor = None
        for _ in range(6):
            page = sc.get_dex_stock_tokens(platform_ids=ids, limit=100, cursor=cursor, sort="volumeUsd24h", sort_dir="desc")
            for i in page.get("items") or []:
                info = i.get("rwaInfo") or {}
                if not is_stock_id(info.get("rwaId")):
                    continue
                rows.append({
                    "sym": i.get("symbol"), "name": i.get("name"), "address": i.get("tokenAddress"),
                    "chainId": i.get("platformId"), "slug": info.get("slug"), "stockId": info.get("rwaId"),
                    "iid": info.get("rwaIntId"), "price": i.get("priceUsd"), "stockPrice": info.get("priceUsd"),
                    "premium": None if i.get("premiumPercent") is None else i["premiumPercent"] * 100,
                    "fdv": i.get("fdv"), "vol": i.get("volumeUsd24h"),
                    "poolPct": None if i.get("poolLockedSupplyPercent") is None else i["poolLockedSupplyPercent"] * 100,
                    "poolUsd": (i.get("poolLockedSupply") or 0) * (i.get("priceUsd") or 0),
                    "status": info.get("marketStatus"),
                })
            cursor = page.get("nextCursor")
            if not page.get("hasMore") or not cursor:
                break
            time.sleep(PAGE_PAUSE_SEC)
        return rows

    return CACHE.get(f"onchain:{platform}", 60, load)


# --------------------------------------------------------------------------- live prices
class LiveHub:
    """One upstream price socket shared by every open page."""

    BATCH = 200  # most ids upstream accepts per message
    MAX_IDS = 2000

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: Dict[int, Tuple[Set[int], "queue.Queue[dict]"]] = {}
        self._next = 1
        self._latest: Dict[int, dict] = {}
        self._thread: Optional[threading.Thread] = None
        self.connected = False

    def join(self, ids: Set[int]) -> Tuple[int, "queue.Queue[dict]"]:
        q: "queue.Queue[dict]" = queue.Queue(maxsize=1000)
        with self._lock:
            sid, self._next = self._next, self._next + 1
            for i in ids:
                if i in self._latest:
                    q.put_nowait(self._latest[i])
            self._subs[sid] = (ids, q)
            if self._thread is None:
                self._thread = threading.Thread(target=self._run, name="live", daemon=True)
                self._thread.start()
        return sid, q

    def leave(self, sid: int) -> None:
        with self._lock:
            self._subs.pop(sid, None)

    def viewers(self) -> int:
        with self._lock:
            return len(self._subs)

    def _wanted(self) -> Set[int]:
        with self._lock:
            out: Set[int] = set()
            for ids, _ in self._subs.values():
                out |= ids
        return set(sorted(out)[: self.MAX_IDS])

    def _publish(self, d: dict) -> None:
        tick = {"i": int(d["id"]), "p": d.get("p"), "c": d.get("pcp"), "m": d.get("mc")}
        with self._lock:
            self._latest[tick["i"]] = tick
            targets = [q for ids, q in self._subs.values() if tick["i"] in ids]
        for q in targets:
            try:
                q.put_nowait(tick)
            except queue.Full:
                pass  # slow page: it catches up on the next tick

    def _run(self) -> None:
        delay, idle_since = 2.0, None
        while True:
            if not self._wanted():
                idle_since = idle_since or time.monotonic()
                with self._lock:
                    if time.monotonic() - idle_since > 10 and not self._subs:
                        self._thread = None
                        return
                time.sleep(0.5)
                continue
            idle_since = None
            started = time.monotonic()
            try:
                self._stream()
            except Exception as exc:
                log(f"live prices: reconnecting ({exc})")
            self.connected = False
            delay = 2.0 if time.monotonic() - started > 60 else min(delay * 2, 60)
            if self._wanted():
                time.sleep(delay)

    def _stream(self) -> None:
        path = "/ws?device=web&client_source=rwa-list-page"
        channel = "main-site@rwa_price@{}"
        with sc._MinimalWSSClient(sc._WS_PUSH_HOST, path, timeout=15) as ws:
            self.connected = True
            active: Set[int] = set()
            last_ping = last_data = time.monotonic()
            empty_since: Optional[float] = None
            while True:
                wanted = self._wanted()
                now = time.monotonic()
                if not wanted:  # linger briefly so page changes do not reconnect
                    empty_since = empty_since or now
                    if now - empty_since > 15:
                        return
                else:
                    empty_since = None
                    for method, ids in (("R_UNSUBSCRIPTION", active - wanted), ("RSUBSCRIPTION", wanted - active)):
                        todo = sorted(ids)
                        for n in range(0, len(todo), self.BATCH):
                            ws.send_json({"method": method, "params": [channel, ",".join(map(str, todo[n:n + self.BATCH]))]})
                    active = wanted
                if now - last_ping > 25:
                    ws.send_json({"method": "PING", "id": "0"})
                    last_ping = now
                if now - last_data > 90:
                    raise ConnectionError("no data for 90 seconds")
                # Wait briefly for bytes, then read whole frames with a long timeout.
                # A short timeout inside a frame would lose its header and break the stream.
                if not ws._buf:
                    ws._sock.settimeout(0.5)
                    try:
                        chunk = ws._sock.recv(65536)
                    except socket.timeout:
                        continue
                    if not chunk:
                        raise ConnectionError("closed by upstream")
                    ws._buf.extend(chunk)
                    ws._sock.settimeout(15)
                raw = ws.recv_text()
                if raw is None:
                    raise ConnectionError("closed by upstream")
                last_data = time.monotonic()
                msg = json.loads(raw)
                if isinstance(msg.get("d"), dict) and "rwa_price" in str(msg.get("c", "")):
                    self._publish(msg["d"])


HUB = LiveHub()
