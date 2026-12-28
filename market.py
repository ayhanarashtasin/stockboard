"""Market data layer for StockBoard (100% TradingView real stocks).

Manages:
  - Global + US real-stock snapshot (cached on disk for instant restarts)
  - FX rates, major stock indices, and TradingView live news
  - Extended-hours chart & batch sparkline cache
  - Shared TradingView WebSocket hub pushing live regular + pre/post-market ticks
"""

from __future__ import annotations

import gzip
import json
import pathlib
import queue
import threading
import time
from collections import OrderedDict
from typing import Any, Callable, Dict, List, Optional, Sequence, Set, Tuple

import tv_client as tv

ROOT = pathlib.Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
# Shipped with the app: used when TradingView refuses the stock-list request (it does on Render).
# Renew it with: python update_seed.py
SEED_FILE = ROOT / "seed" / "board.json.gz"

BOARD_REFRESH_SEC = 180
FX_REFRESH_SEC = 1800
SPARK_TTL_SEC = 1800
STALE_SEC = 1800

SLIM_KEYS = (
    "tv", "rank", "sym", "name", "ex", "exName", "country", "cur", "logo", "sector",
    "price", "chg", "chgAbs", "regPrice", "regChg", "extPrice", "extChg", "status",
    "chg1h", "chg7d", "chg30d", "chg90d", "chg1y", "chgYtd", "mcap", "vol", "isUs",
)


def log(msg: str) -> None:
    print(time.strftime("%H:%M:%S"), msg, flush=True)


# --------------------------------------------------------------------------- TTL Cache
class Cache:
    """Thread-safe TTL cache with per-key deduplication and stale fallback."""

    def __init__(self, max_items: int = 1200) -> None:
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
                    with self._lock:
                        self._items[key] = (time.monotonic() + 20, hit[1])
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


# --------------------------------------------------------------------------- Board Snapshot
class BoardStore:
    """Holds all tracked global & US real stocks with live WS overlay."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.rows: List[Dict[str, Any]] = []
        self.by_tv: Dict[str, Dict[str, Any]] = {}
        self.by_sym: Dict[str, Dict[str, Any]] = {}
        self.fx: Dict[str, float] = {"USD": 1.0}
        self.updated: float = 0.0
        self.complete = False
        self.error: Optional[str] = None
        self._file = DATA_DIR / "tv_board.json"
        self._fx_updated: float = 0.0

    def restore(self) -> None:
        """Load the newest saved list: this machine's own cache or the one shipped with the app."""
        best: Dict[str, Any] = {}
        for path in (self._file, SEED_FILE):
            try:
                raw = path.read_bytes()
                saved = json.loads(gzip.decompress(raw) if path.suffix == ".gz" else raw)
                if saved["rows"][0]["tv"] and float(saved["updated"]) > best.get("updated", 0.0):
                    best = saved
            except (OSError, EOFError, ValueError, KeyError, IndexError, TypeError):
                continue
        if not best:
            log("no saved stock list found")
            return
        rows = best["rows"]
        if time.time() - best["updated"] > STALE_SEC:
            # The saved session state is out of date; live ticks set the real one.
            for r in rows:
                if r.get("status") in ("open", "pre_market"):
                    r["status"] = "closed"
        self._apply_rows(rows, float(best["updated"]), best.get("fx") or {"USD": 1.0})
        self.complete = True
        log(f"board restored: {len(rows)} real stocks, saved {time.strftime('%Y-%m-%d %H:%M', time.gmtime(best['updated']))} UTC")

    def stale(self) -> bool:
        return time.time() - self.updated > STALE_SEC

    def _apply_rows(self, rows: List[Dict[str, Any]], updated: float, fx: Optional[Dict[str, float]] = None) -> None:
        by_tv: Dict[str, Dict[str, Any]] = {}
        by_sym: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            by_tv[r["tv"]] = r
            # Prefer highest market-cap (lowest rank) when resolving a bare ticker like AAPL.
            sym_u = r["sym"].upper()
            if sym_u not in by_sym:
                by_sym[sym_u] = r
        with self._lock:
            self.rows = rows
            self.by_tv = by_tv
            self.by_sym = by_sym
            self.updated = updated
            if fx:
                self.fx = fx

    def slim_rows(self, *, desktop: bool = False) -> List[Dict[str, Any]]:
        with self._lock:
            rows = list(self.rows)
        keys = SLIM_KEYS
        if desktop:
            # Supply the screener once instead of requesting thousands of individual details.
            keys += ("shares", "sharesVol", "pe", "eps", "divYield", "beta",
                     "high52w", "low52w", "high", "low", "ath", "atl")
        return [{k: r.get(k) for k in keys} for r in rows]

    def resolve(self, ident: str) -> str:
        """Resolve `NASDAQ:AAPL`, `AAPL`, or lowercase variant to canonical `EXCHANGE:SYMBOL`."""
        raw = ident.strip().upper()
        if not raw:
            raise ValueError("Missing stock symbol")
        with self._lock:
            if raw in self.by_tv:
                return raw
            if ":" in raw:
                ex = raw.split(":", 1)[0]
                if ex in tv.BLOCKED_EXCHANGES:
                    raise ValueError("Crypto and OTC venues are not supported.")
                return raw
            hit = self.by_sym.get(raw)
            if hit:
                return hit["tv"]
        # Fallback: ask TradingView directly for the primary listing of this ticker.
        matches = tv.search_remote(raw, limit=8)
        for m in matches:
            if m["sym"].upper() == raw:
                return m["tv"]
        if matches:
            return matches[0]["tv"]
        raise ValueError(f"Stock not found: {ident}")

    def apply_live_tick(self, tv_sym: str, tick: Dict[str, Any]) -> None:
        with self._lock:
            r = self.by_tv.get(tv_sym)
            if not r:
                return
            if tick.get("p") is not None:
                r["price"] = tick["p"]
            if tick.get("c") is not None:
                r["chg"] = tick["c"]
            if tick.get("ca") is not None:
                r["chgAbs"] = tick["ca"]
            if tick.get("rp") is not None:
                r["regPrice"] = tick["rp"]
            if tick.get("rc") is not None:
                r["regChg"] = tick["rc"]
            r["extPrice"] = tick.get("ep")
            r["extChg"] = tick.get("ec")
            if tick.get("st"):
                r["status"] = tick["st"]
            if tick.get("h") is not None:
                r["high"] = tick["h"]
            if tick.get("l") is not None:
                r["low"] = tick["l"]
            if tick.get("o") is not None:
                r["open"] = tick["o"]

    def refresh(self) -> None:
        rows = tv.fetch_board()
        if not rows:
            raise RuntimeError("TradingView returned no stock rows")
        if self.complete and len(rows) < 0.7 * len(self.rows):
            raise RuntimeError(f"only {len(rows)} of ~{len(self.rows)} stocks came back")
        fx = self.fx
        if time.time() - self._fx_updated > FX_REFRESH_SEC or len(fx) <= 1:
            try:
                fx = tv.fetch_fx_rates()
                self._fx_updated = time.time()
            except Exception as exc:
                log(f"fx refresh failed ({exc})")
        # Overlay latest live WebSocket ticks so scanner delay never overwrites newer real-time ticks.
        for r in rows:
            live_t = HUB.latest(r["tv"])
            if live_t:
                r["price"] = live_t.get("p", r["price"])
                if live_t.get("c") is not None:
                    r["chg"] = live_t["c"]
                if live_t.get("rp") is not None:
                    r["regPrice"] = live_t["rp"]
                if live_t.get("rc") is not None:
                    r["regChg"] = live_t["rc"]
                r["extPrice"] = live_t.get("ep")
                r["extChg"] = live_t.get("ec")
                if live_t.get("st"):
                    r["status"] = live_t["st"]

        now = time.time()
        self._apply_rows(rows, now, fx)
        self.complete = True
        self.error = None
        DATA_DIR.mkdir(exist_ok=True)
        tmp = self._file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"rows": rows, "updated": now, "fx": fx}, separators=(",", ":")), "utf-8")
        tmp.replace(self._file)

    def run_forever(self) -> None:
        fails = 0
        while True:
            try:
                self.refresh()
                fails = 0
                log(f"board refreshed: {len(self.rows)} real stocks")
                # Keep top 80 US & global stocks continuously warm with true live WS quotes.
                HUB.set_pinned(pinned_symbols())
            except Exception as exc:
                fails += 1
                self.error = str(exc)
                log(f"board refresh failed ({exc})")
            time.sleep(BOARD_REFRESH_SEC if not fails else min(15 * 2**fails, 600))


BOARD = BoardStore()


# --------------------------------------------------------------------------- Sparklines Cache
class SparkStore:
    """Keep desktop weekly charts separate from the existing 28-bar cache."""

    def __init__(self, *, week: bool = False) -> None:
        self._week = week
        self._lock = threading.Lock()
        self._data: Dict[str, Tuple[float, List[float]]] = {}
        self._file = DATA_DIR / "tv_sparks.json"

    def restore(self) -> None:
        try:
            saved = json.loads(self._file.read_text("utf-8"))
            now = time.time()
            with self._lock:
                for k, v in (saved.get("items") or {}).items():
                    if isinstance(v, list) and len(v) >= 2:
                        self._data[k] = (now + SPARK_TTL_SEC, v)
        except (OSError, ValueError):
            pass

    def _save(self) -> None:
        try:
            DATA_DIR.mkdir(exist_ok=True)
            with self._lock:
                # Cap persisted entries to 400 most recent stocks.
                items = {k: v[1] for k, v in list(self._data.items())[-400:] if v[1]}
            tmp = self._file.with_suffix(".tmp")
            tmp.write_text(json.dumps({"items": items}, separators=(",", ":")), "utf-8")
            tmp.replace(self._file)
        except OSError:
            pass

    def get_many(self, symbols: Sequence[str]) -> Dict[str, List[float]]:
        now = time.time()
        clean = [s for s in dict.fromkeys(symbols) if ":" in s][:40]
        result: Dict[str, List[float]] = {}
        missing: List[str] = []
        with self._lock:
            for s in clean:
                hit = self._data.get(s)
                if hit and hit[0] > now:
                    result[s] = hit[1]
                else:
                    missing.append(s)
        if missing:
            fetched = tv.fetch_sparklines(missing[:30], week=self._week)
            exp = time.time() + SPARK_TTL_SEC
            with self._lock:
                for s, pts in fetched.items():
                    self._data[s] = (exp, pts)
                    if pts:
                        result[s] = pts
                for s in missing[:30]:
                    if s not in fetched:
                        self._data[s] = (time.time() + 180, [])
            if fetched and not self._week:
                threading.Thread(target=self._save, daemon=True).start()
        return result

    def warm_top(self) -> None:
        """Background warm-up for the top 60 stocks so the initial list shows sparklines immediately."""
        while True:
            if BOARD.rows:
                top = [r["tv"] for r in BOARD.rows[:60]]
                for i in range(0, len(top), 25):
                    try:
                        self.get_many(top[i : i + 25])
                    except Exception:
                        pass
                    time.sleep(0.5)
                time.sleep(SPARK_TTL_SEC)
            else:
                time.sleep(2.0)


SPARKS = SparkStore()
DESKTOP_SPARKS = SparkStore(week=True)


# --------------------------------------------------------------------------- Live Price WebSocket Hub
class TVLiveHub:
    """One shared TradingView WebSocket streaming real-time + extended-hours quotes to all viewers."""

    MAX_SYMS = 260  # ponytail: single quote session cap; shard into 2 sessions if >260 concurrent symbols

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: Dict[int, Tuple[Set[str], "queue.Queue[dict]"]] = {}
        self._pinned: List[str] = []
        self._next = 1
        self._states: Dict[str, Dict[str, Any]] = {}
        self._latest: Dict[str, Dict[str, Any]] = {}
        self._thread: Optional[threading.Thread] = None
        self.connected = False

    def set_pinned(self, syms: Sequence[str]) -> None:
        with self._lock:
            self._pinned = list(syms[:100])
            self._ensure_thread()

    def _ensure_thread(self) -> None:
        if self._thread is None or not self._thread.is_alive():
            self._thread = threading.Thread(target=self._run, name="tv-live", daemon=True)
            self._thread.start()

    def latest(self, tv_sym: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            t = self._latest.get(tv_sym)
            return dict(t) if t else None

    def join(self, syms: Set[str]) -> Tuple[int, "queue.Queue[dict]"]:
        q: "queue.Queue[dict]" = queue.Queue(maxsize=1000)
        with self._lock:
            sid, self._next = self._next, self._next + 1
            for s in syms:
                if s in self._latest:
                    q.put_nowait(self._latest[s])
            self._subs[sid] = (set(syms), q)
            self._ensure_thread()
        return sid, q

    def leave(self, sid: int) -> None:
        with self._lock:
            self._subs.pop(sid, None)

    def viewers(self) -> int:
        with self._lock:
            return len(self._subs)

    def _wanted(self) -> Set[str]:
        with self._lock:
            out: Set[str] = set()
            for syms, _ in self._subs.values():
                out |= syms
            for s in self._pinned:
                if len(out) >= self.MAX_SYMS:
                    break
                out.add(s)
        if len(out) > self.MAX_SYMS:
            return set(sorted(out)[: self.MAX_SYMS])
        return out

    def _publish(self, tv_sym: str, delta: Dict[str, Any]) -> None:
        with self._lock:
            st = self._states.setdefault(tv_sym, {})
            tick = tv.merge_ws_quote(st, delta)
            if not tick:
                return
            tick["s"] = tv_sym
            self._latest[tv_sym] = tick
            targets = [q for syms, q in self._subs.values() if tv_sym in syms]
        BOARD.apply_live_tick(tv_sym, tick)
        for q in targets:
            try:
                q.put_nowait(tick)
            except queue.Full:
                pass

    def _run(self) -> None:
        delay = 2.0
        while True:
            if not self._wanted():
                time.sleep(1.0)
                continue
            started = time.monotonic()
            try:
                self._stream()
            except Exception as exc:
                log(f"tv live reconnecting ({exc})")
            self.connected = False
            delay = 2.0 if time.monotonic() - started > 60 else min(delay * 2, 45)
            time.sleep(delay)

    def _stream(self) -> None:
        qs = f"qs_live_{int(time.time()) & 0xFFFF}"
        with tv.TVWebSocket(timeout=15.0) as ws:
            ws.send_tv("set_auth_token", ["unauthorized_user_token"])
            ws.send_tv("quote_create_session", [qs])
            ws.send_tv("quote_set_fields", [qs, *tv.QUOTE_FIELDS])
            self.connected = True
            active: Set[str] = set()
            last_data = time.monotonic()
            while True:
                wanted = self._wanted()
                now = time.monotonic()
                to_rem = active - wanted
                to_add = wanted - active
                if to_rem:
                    todo = sorted(to_rem)
                    for i in range(0, len(todo), 50):
                        ws.send_tv("quote_remove_symbols", [qs, *todo[i : i + 50]])
                if to_add:
                    todo = sorted(to_add)
                    for i in range(0, len(todo), 50):
                        ws.send_tv("quote_add_symbols", [qs, *todo[i : i + 50]])
                active = wanted
                if now - last_data > 90:
                    raise ConnectionError("no packets for 90s")
                pkts = ws.recv_packets(wait_timeout=0.5)
                if not pkts:
                    continue
                last_data = time.monotonic()
                for pkt in pkts:
                    if pkt.get("m") == "qsd":
                        p = pkt.get("p") or []
                        if len(p) >= 2 and isinstance(p[1], dict):
                            sym = p[1].get("n")
                            val = p[1].get("v")
                            if sym and isinstance(val, dict):
                                self._publish(sym, val)


HUB = TVLiveHub()


# --------------------------------------------------------------------------- High-level API helpers
def pinned_symbols() -> List[str]:
    """Indices plus the 80 largest stocks: always kept live, even with no viewers."""
    return [t for t, _, _ in tv.INDICES] + [r["tv"] for r in BOARD.rows[:80]]


def indices() -> List[Dict[str, Any]]:
    """Index prices from the scanner, or from the live feed while the scanner is refusing us."""
    if not BOARD.error:
        try:
            return CACHE.get("indices", 45, tv.fetch_indices)
        except Exception as exc:
            log(f"indices: using live feed ({exc})")
    out = []
    for t, label, short in tv.INDICES:
        q = HUB.latest(t)
        if q:
            out.append({"tv": t, "name": label, "sym": short, "price": q["p"], "chg": q["c"],
                        "chgAbs": q["ca"], "high": q["h"], "low": q["l"]})
    return out


def start_background() -> None:
    BOARD.restore()
    SPARKS.restore()
    if BOARD.rows:
        HUB.set_pinned(pinned_symbols())
    threading.Thread(target=BOARD.run_forever, name="board", daemon=True).start()
    threading.Thread(target=SPARKS.warm_top, name="sparks", daemon=True).start()


def summary() -> Dict[str, Any]:
    rows = BOARD.rows
    moves = [r["chg"] for r in rows if r.get("chg") is not None]
    up = sum(1 for m in moves if m > 0)
    down = sum(1 for m in moves if m < 0)
    flat = len(moves) - up - down

    liquid = [r for r in rows if r.get("chg") is not None and (r.get("mcap") or 0) >= 1e9 and (r.get("vol") or 0) >= 2e6]
    liquid.sort(key=lambda r: r["chg"])
    active = sorted((r for r in rows if (r.get("vol") or 0) > 0), key=lambda r: -(r.get("vol") or 0))[:10]

    # Exchange aggregation (real stock exchanges only)
    ex_map: Dict[str, Dict[str, Any]] = {}
    sec_map: Dict[str, Dict[str, Any]] = {}
    total_mcap = 0.0
    total_vol = 0.0
    mcap_prev = 0.0
    for r in rows:
        mc = r.get("mcap") or 0.0
        vl = r.get("vol") or 0.0
        total_mcap += mc
        total_vol += vl
        c = r.get("chg")
        if mc > 0 and c is not None and c > -100:
            mcap_prev += mc / (1.0 + c / 100.0)
        ex = r["ex"]
        eb = ex_map.setdefault(ex, {"ex": ex, "name": r["exName"], "country": r["country"], "count": 0, "mcap": 0.0, "vol": 0.0, "isUs": r["isUs"]})
        eb["count"] += 1
        eb["mcap"] += mc
        eb["vol"] += vl
        sec = r.get("sector") or "Other"
        sb = sec_map.setdefault(sec, {"name": sec, "count": 0, "mcap": 0.0, "up": 0, "down": 0})
        sb["count"] += 1
        sb["mcap"] += mc
        if c is not None:
            if c > 0:
                sb["up"] += 1
            elif c < 0:
                sb["down"] += 1

    mcap_chg = 100.0 * (total_mcap - mcap_prev) / mcap_prev if mcap_prev > 0 else 0.0
    headlines = CACHE.get("news:market", 180, lambda: tv.fetch_news(None, limit=15))

    us_rows = [r for r in rows if r.get("isUs")]
    us_status = us_rows[0]["status"] if us_rows else tv._us_market_phase()
    breadth_score = round(100.0 * up / max(1, up + down))

    slim = lambda lst: [{k: r.get(k) for k in SLIM_KEYS} for r in lst]
    return {
        "stocks": len(rows),
        "totalMcap": total_mcap,
        "totalMcapChg": mcap_chg,
        "totalVol": total_vol,
        "up": up,
        "down": down,
        "flat": flat,
        "breadth": breadth_score,
        "usStatus": us_status,
        "indices": indices(),
        "news": headlines,
        "gainers": slim(liquid[::-1][:10]),
        "losers": slim(liquid[:10]),
        "active": slim(active),
        "exchanges": sorted(ex_map.values(), key=lambda x: -x["mcap"]),
        "sectors": sorted(sec_map.values(), key=lambda x: -x["mcap"])[:12],
        "updated": BOARD.updated,
        "complete": BOARD.complete,
    }


def detail(ident: str) -> Dict[str, Any]:
    tv_sym = BOARD.resolve(ident)
    base = BOARD.by_tv.get(tv_sym)
    fresh = None
    if not base or not BOARD.error:
        try:
            fresh = CACHE.get(f"detail:{tv_sym}", 25, lambda: tv.fetch_symbol_detail(tv_sym))
        except Exception:
            if not base:
                raise
    row = dict(base or {})
    if fresh:
        row.update(fresh)
    if base and base.get("rank"):
        row["rank"] = base["rank"]
    if not row:
        raise ValueError(f"Stock not found: {ident}")
    # Merge real-time WS quote on top so extended-hours price is always up to the second.
    live_t = HUB.latest(tv_sym)
    if live_t:
        row["price"] = live_t.get("p", row.get("price"))
        if live_t.get("c") is not None:
            row["chg"] = live_t["c"]
        if live_t.get("ca") is not None:
            row["chgAbs"] = live_t["ca"]
        if live_t.get("rp") is not None:
            row["regPrice"] = live_t["rp"]
        if live_t.get("rc") is not None:
            row["regChg"] = live_t["rc"]
        row["extPrice"] = live_t.get("ep", row.get("extPrice"))
        row["extChg"] = live_t.get("ec", row.get("extChg"))
        if live_t.get("st"):
            row["status"] = live_t["st"]
        for dst, src in (("high", "h"), ("low", "l"), ("open", "o"), ("prevClose", "pc")):
            if live_t.get(src) is not None:
                row[dst] = live_t[src]
    if "prevClose" not in row and row.get("regPrice") and row.get("regChg") is not None and row["regChg"] > -100:
        row["prevClose"] = row["regPrice"] / (1.0 + row["regChg"] / 100.0)
    return {"detail": row, "fx": BOARD.fx}


def chart(ident: str, range_: str, is_index: bool = False) -> Dict[str, Any]:
    tv_sym = ident.strip().upper() if is_index else BOARD.resolve(ident)
    if range_ not in tv.RANGE_CONFIG:
        raise ValueError("range must be one of " + ", ".join(tv.RANGE_CONFIG))
    res, count = tv.RANGE_CONFIG[range_]
    ttl = {"1D": 30, "7D": 120, "1M": 240, "3M": 600}.get(range_, 1800)
    data = CACHE.get(
        f"chart:{tv_sym}:{range_}",
        ttl,
        lambda: tv.fetch_bars(tv_sym, res, count, extended=(not is_index)),
    )
    row = None if is_index else BOARD.by_tv.get(tv_sym)
    prev_close = None
    if row and row.get("regPrice"):
        # On 1D during pre-market, baseline is yesterday's close (= regPrice); otherwise prior close.
        if row.get("status") == "pre_market":
            prev_close = row["regPrice"]
        elif row.get("regChg") is not None and row["regChg"] > -100:
            prev_close = row["regPrice"] / (1.0 + row["regChg"] / 100.0)
    return {"tv": tv_sym, "bars": data["bars"], "meta": data["meta"], "prevClose": prev_close}


def candles(ident: str, interval: str) -> Dict[str, Any]:
    tv_sym = BOARD.resolve(ident)
    if interval not in tv.CANDLE_CONFIG:
        raise ValueError("interval must be one of " + ", ".join(tv.CANDLE_CONFIG))
    res, count = tv.CANDLE_CONFIG[interval]
    ttl = 30 if interval in ("5m", "15m") else 180
    data = CACHE.get(
        f"candles:{tv_sym}:{interval}",
        ttl,
        lambda: tv.fetch_bars(tv_sym, res, count, extended=True),
    )
    return {"tv": tv_sym, "bars": data["bars"], "meta": data["meta"]}


def stock_news(ident: Optional[str] = None) -> List[Dict[str, Any]]:
    if not ident:
        return CACHE.get("news:market", 180, lambda: tv.fetch_news(None, limit=25))
    tv_sym = BOARD.resolve(ident)
    return CACHE.get(f"news:{tv_sym}", 300, lambda: tv.fetch_news(tv_sym, limit=20))


def search(query: str) -> List[Dict[str, Any]]:
    q = query.strip()
    if not q:
        return []
    ql = q.lower()
    scored: List[Tuple[int, int, Dict[str, Any]]] = []
    for r in BOARD.rows:
        s = r["sym"].lower()
        n = r["name"].lower()
        if s == ql or r["tv"].lower() == ql:
            sc = 0
        elif s.startswith(ql):
            sc = 1
        elif n.startswith(ql):
            sc = 2
        elif (" " + ql) in n:
            sc = 3
        elif ql in n or ql in s:
            sc = 4
        else:
            continue
        scored.append((sc, r.get("rank") or 10**9, r))
    scored.sort(key=lambda x: (x[0], x[1]))
    hits = [{k: r.get(k) for k in SLIM_KEYS} for _, _, r in scored[:20]]
    if len(hits) < 6:
        try:
            remote = CACHE.get(f"search:{ql}", 300, lambda: tv.search_remote(q, limit=15))
            seen = {h["tv"] for h in hits}
            for r in remote:
                if r["tv"] not in seen:
                    hits.append({k: r.get(k) for k in SLIM_KEYS})
                    seen.add(r["tv"])
        except Exception:
            pass
    return hits[:25]
