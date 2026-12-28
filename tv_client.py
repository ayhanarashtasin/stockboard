"""TradingView real-stocks client (pure Python stdlib — zero external dependencies).

Scope: Real equities from real global & US stock exchanges (NASDAQ, NYSE, AMEX,
LSE, TSE, HKEX, TSX, XETR, EURONEXT, NSE, TWSE, KRX, SIX, ASX, etc.).
Strictly excludes crypto exchanges, tokenized stocks, and on-chain tokens.

Extended-hours (pre-market & after-hours) pricing and charts are enabled by default
so every quote and intraday chart reflects the latest live price.
"""

from __future__ import annotations

import base64
import datetime
import json
import os
import re
import socket
import ssl
import struct
import time
import urllib.parse
import urllib.request
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
TV_ORIGIN = "https://www.tradingview.com"
SCAN_GLOBAL = "https://scanner.tradingview.com/global/scan"
SCAN_AMERICA = "https://scanner.tradingview.com/america/scan"
SCAN_FOREX = "https://scanner.tradingview.com/forex/scan"
NEWS_API = "https://news-mediator.tradingview.com/news-flow/v2/news"
WS_HOST = "data.tradingview.com"
WS_PATH = "/socket.io/websocket?from=chart%2F"

# Strictly real stock exchanges — guard against OTC or any crypto venue ever leaking in.
BLOCKED_EXCHANGES = frozenset({
    "OTC", "OTCMKTS", "PINX", "GREY", "BINANCE", "COINBASE", "BYBIT", "OKX",
    "KRAKEN", "KUCOIN", "BITGET", "GATEIO", "MEXC", "HTX", "BITSTAMP", "GEMINI",
    "CRYPTO", "CRYPTOCAP", "UNISWAP", "PANCAKESWAP", "RAYDIUM", "ORCA",
    "HYPERLIQUID", "DERIBIT", "UPBIT", "BITHUMB", "POLONIEX", "BITFINEX",
})

US_EXCHANGES = ("NASDAQ", "NYSE", "AMEX")

EXCHANGE_LABELS: Dict[str, Tuple[str, str]] = {
    "NASDAQ": ("NASDAQ", "United States"),
    "NYSE": ("NYSE", "United States"),
    "AMEX": ("NYSE American", "United States"),
    "LSE": ("London Stock Exchange", "United Kingdom"),
    "LSIN": ("London International", "United Kingdom"),
    "TSE": ("Tokyo Stock Exchange", "Japan"),
    "HKEX": ("Hong Kong Exchange", "Hong Kong"),
    "TSX": ("Toronto Stock Exchange", "Canada"),
    "TSXV": ("TSX Venture", "Canada"),
    "XETR": ("XETRA", "Germany"),
    "FWB": ("Frankfurt", "Germany"),
    "EURONEXT": ("Euronext", "Europe"),
    "SIX": ("SIX Swiss", "Switzerland"),
    "ASX": ("ASX", "Australia"),
    "NSE": ("NSE India", "India"),
    "BSE": ("BSE India", "India"),
    "TWSE": ("Taiwan Stock Exchange", "Taiwan"),
    "KRX": ("Korea Exchange", "South Korea"),
    "SSE": ("Shanghai Stock Exchange", "China"),
    "SZSE": ("Shenzhen Stock Exchange", "China"),
    "TADAWUL": ("Saudi Exchange", "Saudi Arabia"),
    "OMXSTO": ("Nasdaq Stockholm", "Sweden"),
    "OMXCOP": ("Nasdaq Copenhagen", "Denmark"),
    "OMXHEX": ("Nasdaq Helsinki", "Finland"),
    "OSL": ("Oslo Børs", "Norway"),
    "MIL": ("Borsa Italiana", "Italy"),
    "BME": ("Bolsa de Madrid", "Spain"),
    "SGX": ("Singapore Exchange", "Singapore"),
    "BMFBOVESPA": ("B3 Brazil", "Brazil"),
    "JSE": ("Johannesburg", "South Africa"),
    "BMV": ("Bolsa Mexicana", "Mexico"),
    "SET": ("Thailand Exchange", "Thailand"),
    "IDX": ("Indonesia Exchange", "Indonesia"),
    "MYX": ("Bursa Malaysia", "Malaysia"),
    "TASE": ("Tel Aviv", "Israel"),
    "GPW": ("Warsaw", "Poland"),
    "ADX": ("Abu Dhabi", "UAE"),
    "DFM": ("Dubai", "UAE"),
    "NZX": ("New Zealand", "New Zealand"),
}

SCAN_COLUMNS: List[str] = [
    "name", "description", "logoid", "exchange", "currency",
    "type", "subtype", "sector", "industry", "country",
    "close", "open", "high", "low", "change", "change_abs",
    "change|60", "Perf.W", "Perf.1M", "Perf.3M", "Perf.Y", "Perf.YTD",
    "market_cap_basic", "volume", "Value.Traded",
    "price_earnings_ttm", "earnings_per_share_basic_ttm", "dividends_yield_current",
    "price_52_week_high", "price_52_week_low", "High.All", "Low.All",
    "total_shares_outstanding_fundamental", "beta_1_year", "number_of_employees",
    "total_revenue_ttm", "net_income_ttm",
    "premarket_close", "premarket_change", "premarket_change_abs", "premarket_volume",
    "postmarket_close", "postmarket_change", "postmarket_change_abs", "postmarket_volume",
    "update_mode",
]

QUOTE_FIELDS: List[str] = [
    "lp", "lp_time", "ch", "chp",
    "rtc", "rtc_time", "rch", "rchp",
    "current_session", "prev_close_price",
    "open_price", "high_price", "low_price",
    "volume", "currency_code", "exchange",
    "short_name", "description", "logoid", "update_mode",
]

FX_PAIRS = (
    "EUR", "GBP", "JPY", "HKD", "CAD", "AUD", "CHF", "SAR", "TWD", "KRW",
    "INR", "CNY", "SEK", "DKK", "NOK", "BRL", "ZAR", "SGD", "PLN", "MXN",
    "MYR", "IDR", "THB", "AED", "ILS", "NZD", "TRY", "CLP", "COP", "CZK",
    "HUF", "PHP", "QAR", "KWD", "ARS", "BDT", "BHD", "EGP", "ISK", "KES",
    "LKR", "MAD", "NGN", "OMR", "PEN", "PKR", "RON", "RSD", "RUB", "TND",
    "VND",
)

INDICES: List[Tuple[str, str, str]] = [
    ("SP:SPX", "S&P 500", "SPX"),
    ("NASDAQ:NDX", "NASDAQ 100", "NDX"),
    ("DJ:DJI", "Dow Jones", "DJI"),
    ("TVC:VIX", "VIX", "VIX"),
    ("FTSE:UKX", "FTSE 100", "UKX"),
    ("XETR:DAX", "DAX", "DAX"),
    ("TSE:NI225", "Nikkei 225", "NI225"),
    ("HSI:HSI", "Hang Seng", "HSI"),
]

RANGE_CONFIG: Dict[str, Tuple[str, int]] = {
    "1D": ("5", 200),
    "7D": ("30", 180),
    "1M": ("60", 260),
    "3M": ("240", 200),
    "1Y": ("1D", 265),
    "All": ("1W", 520),
}

CANDLE_CONFIG: Dict[str, Tuple[str, int]] = {
    "5m": ("5", 200),
    "15m": ("15", 200),
    "1h": ("60", 240),
    "4h": ("240", 200),
    "1d": ("1D", 320),
    "1w": ("1W", 300),
}


# --------------------------------------------------------------------------- HTTP
def _http_json(url: str, payload: Optional[dict] = None, timeout: float = 20.0) -> Any:
    headers = {"User-Agent": UA, "Origin": TV_ORIGIN, "Referer": TV_ORIGIN + "/"}
    data = None
    if payload is not None:
        data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


# --------------------------------------------------------------------------- Extended-hours pricing logic
def _us_market_phase(now_utc: Optional[datetime.datetime] = None) -> str:
    """Rough US Eastern session clock used as tie-breaker for scanner snapshots."""
    dt = now_utc or datetime.datetime.now(datetime.timezone.utc)
    # Approximate US DST (2nd Sun Mar -> 1st Sun Nov) without requiring tzdata on Windows.
    y = dt.year
    mar1 = datetime.datetime(y, 3, 1, tzinfo=datetime.timezone.utc)
    dst_start = mar1 + datetime.timedelta(days=(6 - mar1.weekday()) % 7 + 7, hours=7)
    nov1 = datetime.datetime(y, 11, 1, tzinfo=datetime.timezone.utc)
    dst_end = nov1 + datetime.timedelta(days=(6 - nov1.weekday()) % 7, hours=6)
    et = dt - datetime.timedelta(hours=4 if dst_start <= dt < dst_end else 5)
    if et.weekday() >= 5:
        return "closed"
    hm = et.hour * 60 + et.minute
    if 240 <= hm < 570:
        return "pre_market"
    if 570 <= hm < 960:
        return "open"
    if 960 <= hm < 1200:
        return "post_market"
    return "closed"


def _num(v: Any) -> Optional[float]:
    if v is None or isinstance(v, bool):
        return None
    try:
        f = float(v)
        return f if f == f and abs(f) != float("inf") else None
    except (TypeError, ValueError):
        return None


def _valid_ext(ext_p: Optional[float], ext_c: Optional[float], ext_v: Optional[float], reg_p: Optional[float]) -> bool:
    if ext_p is None or ext_p <= 0:
        return False
    # Some non-US exchanges echo close with 0 change/no volume when extended hours don't trade.
    if reg_p is not None and abs(ext_p - reg_p) < 1e-9 and (ext_v is None or ext_v <= 0) and (ext_c is None or abs(ext_c) < 1e-9):
        return False
    return True


def parse_scanner_row(tv_sym: str, values: List[Any], us_phase: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Normalize a TradingView scanner row into StockBoard's canonical stock shape.

    Always sets `price` and `chg` to the latest live price (pre-market / after-hours
    enabled by default whenever an extended-hours price is available).
    """
    d = dict(zip(SCAN_COLUMNS, values))
    ex = str(d.get("exchange") or tv_sym.split(":", 1)[0]).upper()
    if ex in BLOCKED_EXCHANGES or str(d.get("type") or "").lower() != "stock":
        return None
    sym = str(d.get("name") or tv_sym.split(":", 1)[-1])
    reg_p = _num(d.get("close"))
    reg_c = _num(d.get("change"))
    reg_ca = _num(d.get("change_abs"))
    if reg_p is None or reg_p <= 0:
        return None

    pre_p, pre_c, pre_ca, pre_v = (
        _num(d.get("premarket_close")),
        _num(d.get("premarket_change")),
        _num(d.get("premarket_change_abs")),
        _num(d.get("premarket_volume")),
    )
    post_p, post_c, post_ca, post_v = (
        _num(d.get("postmarket_close")),
        _num(d.get("postmarket_change")),
        _num(d.get("postmarket_change_abs")),
        _num(d.get("postmarket_volume")),
    )

    has_pre = _valid_ext(pre_p, pre_c, pre_v, reg_p)
    has_post = _valid_ext(post_p, post_c, post_v, reg_p)
    phase = us_phase or _us_market_phase()
    is_us = ex in US_EXCHANGES

    # Always pick the latest live price across regular, pre-market, and after-hours.
    price, chg, chg_abs = reg_p, reg_c, reg_ca
    ext_price, ext_chg, ext_chg_abs = None, None, None
    status = "closed"

    if is_us:
        if phase == "open":
            status = "open"
        elif phase == "pre_market" and has_pre:
            status = "pre_market"
            price, chg, chg_abs = pre_p, pre_c, pre_ca
            ext_price, ext_chg, ext_chg_abs = pre_p, pre_c, pre_ca
        elif phase == "post_market" and has_post:
            status = "post_market"
            price, ext_price, ext_chg, ext_chg_abs = post_p, post_p, post_c, post_ca
            # Compute total move from prior session close when possible, else post-market move.
            if reg_p and reg_c is not None and reg_c > -100:
                prev_close = reg_p / (1.0 + reg_c / 100.0)
                chg = (post_p / prev_close - 1.0) * 100.0
                chg_abs = post_p - prev_close
            else:
                chg, chg_abs = post_c, post_ca
        elif has_post:
            # After-hours ended (overnight/weekend): still show latest after-hours price!
            status = "post_market"
            price, ext_price, ext_chg, ext_chg_abs = post_p, post_p, post_c, post_ca
            if reg_p and reg_c is not None and reg_c > -100:
                prev_close = reg_p / (1.0 + reg_c / 100.0)
                chg = (post_p / prev_close - 1.0) * 100.0
                chg_abs = post_p - prev_close
            else:
                chg, chg_abs = post_c, post_ca
        elif has_pre:
            status = "pre_market"
            price, chg, chg_abs = pre_p, pre_c, pre_ca
            ext_price, ext_chg, ext_chg_abs = pre_p, pre_c, pre_ca
    else:
        if has_post:
            status = "post_market"
            price, ext_price, ext_chg, ext_chg_abs = post_p, post_p, post_c, post_ca
            if post_c is not None:
                chg = post_c
        elif has_pre:
            status = "pre_market"
            price, chg, chg_abs = pre_p, pre_c, pre_ca
            ext_price, ext_chg, ext_chg_abs = pre_p, pre_c, pre_ca
        elif str(d.get("update_mode") or "").startswith("streaming"):
            status = "open"

    div_raw = _num(d.get("dividends_yield_current"))
    return {
        "tv": f"{ex}:{sym}",
        "slug": f"{ex}:{sym}",
        "sym": sym,
        "name": str(d.get("description") or sym),
        "ex": ex,
        "exName": EXCHANGE_LABELS.get(ex, (ex, d.get("country") or ""))[0],
        "country": d.get("country") or EXCHANGE_LABELS.get(ex, (ex, ""))[1],
        "cur": str(d.get("currency") or "USD"),
        "logo": d.get("logoid") or "",
        "sector": d.get("sector") or "",
        "industry": d.get("industry") or "",
        "price": price,
        "chg": chg,
        "chgAbs": chg_abs,
        "regPrice": reg_p,
        "regChg": reg_c,
        "extPrice": ext_price,
        "extChg": ext_chg,
        "extChgAbs": ext_chg_abs,
        "status": status,
        "chg1h": _num(d.get("change|60")),
        "chg7d": _num(d.get("Perf.W")),
        "chg30d": _num(d.get("Perf.1M")),
        "chg90d": _num(d.get("Perf.3M")),
        "chg1y": _num(d.get("Perf.Y")),
        "chgYtd": _num(d.get("Perf.YTD")),
        "mcap": _num(d.get("market_cap_basic")),  # USD normalized by TradingView global/scan
        "vol": _num(d.get("Value.Traded")),       # USD normalized
        "sharesVol": _num(d.get("volume")),
        "open": _num(d.get("open")),
        "high": _num(d.get("high")),
        "low": _num(d.get("low")),
        "high52w": _num(d.get("price_52_week_high")),
        "low52w": _num(d.get("price_52_week_low")),
        "ath": _num(d.get("High.All")),
        "atl": _num(d.get("Low.All")),
        "pe": _num(d.get("price_earnings_ttm")),
        "eps": _num(d.get("earnings_per_share_basic_ttm")),
        "divYield": div_raw,  # TradingView already returns percentage (e.g., 0.48 = 0.48%)
        "shares": _num(d.get("total_shares_outstanding_fundamental")),
        "beta": _num(d.get("beta_1_year")),
        "employees": _num(d.get("number_of_employees")),
        "revenue": _num(d.get("total_revenue_ttm")),
        "netIncome": _num(d.get("net_income_ttm")),
        "isUs": is_us,
    }


def _scan_page(url: str, filters: List[dict], start: int, end: int) -> Tuple[int, List[dict]]:
    j = _http_json(url, {
        "columns": SCAN_COLUMNS,
        "filter": filters,
        "options": {"lang": "en"},
        "range": [start, end],
        "sort": {"sortBy": "market_cap_basic", "sortOrder": "desc"},
    })
    return int(j.get("totalCount") or 0), j.get("data") or []


def fetch_board(us_limit: int = 3000, global_limit: int = 2500) -> List[Dict[str, Any]]:
    """Fetch all major real US stocks (NASDAQ/NYSE/AMEX) + top global stocks."""
    phase = _us_market_phase()
    by_tv: Dict[str, Dict[str, Any]] = {}

    # 1. Global top real stocks (includes US mega/large caps + LSE, TSE, HKEX, TSX, XETR, etc.)
    global_filters = [
        {"left": "type", "operation": "equal", "right": "stock"},
        {"left": "is_primary", "operation": "equal", "right": True},
        {"left": "market_cap_basic", "operation": "nempty"},
        {"left": "close", "operation": "greater", "right": 0},
    ]
    step = 1000
    for start in range(0, global_limit, step):
        _, items = _scan_page(SCAN_GLOBAL, global_filters, start, min(start + step, global_limit))
        if not items:
            break
        for it in items:
            row = parse_scanner_row(it["s"], it["d"], phase)
            if row:
                by_tv[row["tv"]] = row
        if len(items) < step:
            break

    # 2. Broad US equities coverage on real US exchanges (NASDAQ, NYSE, AMEX)
    us_filters = [
        {"left": "type", "operation": "equal", "right": "stock"},
        {"left": "is_primary", "operation": "equal", "right": True},
        {"left": "exchange", "operation": "in_range", "right": list(US_EXCHANGES)},
        {"left": "market_cap_basic", "operation": "nempty"},
        {"left": "close", "operation": "greater", "right": 0},
    ]
    for start in range(0, us_limit, step):
        _, items = _scan_page(SCAN_AMERICA, us_filters, start, min(start + step, us_limit))
        if not items:
            break
        for it in items:
            row = parse_scanner_row(it["s"], it["d"], phase)
            if row:
                by_tv[row["tv"]] = row
        if len(items) < step:
            break

    ordered = sorted(by_tv.values(), key=lambda r: -(r["mcap"] or 0.0))
    for i, r in enumerate(ordered, 1):
        r["rank"] = i
    return ordered


def fetch_symbol_detail(tv_sym: str) -> Optional[Dict[str, Any]]:
    """Fetch fresh fundamentals + quote for a single TradingView stock symbol."""
    j = _http_json(SCAN_GLOBAL, {
        "columns": SCAN_COLUMNS,
        "symbols": {"tickers": [tv_sym]},
    })
    items = j.get("data") or []
    if not items:
        return None
    return parse_scanner_row(items[0]["s"], items[0]["d"])


def search_remote(query: str, limit: int = 20) -> List[Dict[str, Any]]:
    """Fallback live search across all ~47k global real stocks on TradingView."""
    q = query.strip()
    if not q:
        return []
    j = _http_json(SCAN_GLOBAL, {
        "columns": SCAN_COLUMNS,
        "filter": [
            {"left": "type", "operation": "equal", "right": "stock"},
            {"left": "is_primary", "operation": "equal", "right": True},
            {"left": "name,description", "operation": "match", "right": q},
        ],
        "options": {"lang": "en"},
        "range": [0, limit],
        "sort": {"sortBy": "market_cap_basic", "sortOrder": "desc"},
    })
    out: List[Dict[str, Any]] = []
    phase = _us_market_phase()
    for it in j.get("data") or []:
        row = parse_scanner_row(it["s"], it["d"], phase)
        if row:
            out.append(row)
    return out


def fetch_fx_rates() -> Dict[str, float]:
    """Return multiplier to convert 1 unit of currency -> USD."""
    tickers = [f"FX_IDC:{c}USD" for c in FX_PAIRS]
    j = _http_json(SCAN_FOREX, {"columns": ["name", "close"], "symbols": {"tickers": tickers}})
    rates: Dict[str, float] = {"USD": 1.0}
    for it in j.get("data") or []:
        code = it["s"].split(":", 1)[-1].replace("USD", "")
        val = _num(it["d"][1])
        if val and val > 0:
            rates[code] = val
    if "GBP" in rates:
        rates["GBX"] = rates["GBP"] / 100.0
    if "ZAR" in rates:
        rates["ZAC"] = rates["ZAR"] / 100.0
    if "ILS" in rates:
        rates["ILA"] = rates["ILS"] / 100.0
    if "KWD" in rates:
        rates["KWF"] = rates["KWD"] / 1000.0
    return rates


def fetch_indices() -> List[Dict[str, Any]]:
    """Fetch major global stock indices from TradingView."""
    tickers = [t for t, _, _ in INDICES]
    meta = {t: (label, short) for t, label, short in INDICES}
    j = _http_json(SCAN_GLOBAL, {
        "columns": ["name", "description", "close", "change", "change_abs", "high", "low"],
        "symbols": {"tickers": tickers},
    })
    by_t: Dict[str, Dict[str, Any]] = {}
    for it in j.get("data") or []:
        t = it["s"]
        d = it["d"]
        label, short = meta.get(t, (d[1] or d[0], d[0]))
        by_t[t] = {
            "tv": t, "name": label, "sym": short,
            "price": _num(d[2]), "chg": _num(d[3]), "chgAbs": _num(d[4]),
            "high": _num(d[5]), "low": _num(d[6]),
        }
    return [by_t[t] for t in tickers if t in by_t]


def fetch_news(tv_sym: Optional[str] = None, limit: int = 20) -> List[Dict[str, Any]]:
    """Fetch live real-stock headlines from TradingView's news mediator."""
    params = [("filter", "lang:en"), ("client", "screener"), ("streaming", "false")]
    if tv_sym:
        params.append(("filter", f"symbol:{tv_sym}"))
    else:
        params.append(("filter", "market:stock"))
    url = NEWS_API + "?" + urllib.parse.urlencode(params)
    j = _http_json(url, timeout=12.0)
    out: List[Dict[str, Any]] = []
    for it in (j.get("items") or [])[:limit]:
        story = it.get("storyPath") or ""
        link = it.get("link") or (TV_ORIGIN + story if story.startswith("/") else "")
        out.append({
            "id": it.get("id"),
            "title": it.get("title") or "",
            "source": (it.get("provider") or {}).get("name") or it.get("source") or "TradingView",
            "time": int(it.get("published") or 0),
            "url": link,
            "symbols": [s.get("symbol") for s in (it.get("relatedSymbols") or [])[:4] if s.get("symbol")],
        })
    return out


# --------------------------------------------------------------------------- Minimal RFC 6455 TLS WebSocket
class TVWebSocket:
    """Zero-dependency TLS WebSocket speaking TradingView's ~m~<len>~m~ framing."""

    def __init__(self, timeout: float = 15.0) -> None:
        self.timeout = timeout
        self._sock: Optional[ssl.SSLSocket] = None
        self._buf = bytearray()

    def connect(self) -> "TVWebSocket":
        raw = socket.create_connection((WS_HOST, 443), timeout=self.timeout)
        ctx = ssl.create_default_context()
        self._sock = ctx.wrap_socket(raw, server_hostname=WS_HOST)
        self._sock.settimeout(self.timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {WS_PATH} HTTP/1.1\r\n"
            f"Host: {WS_HOST}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n"
            f"Origin: {TV_ORIGIN}\r\n"
            f"User-Agent: {UA}\r\n\r\n"
        )
        self._sock.sendall(req.encode("ascii"))
        head_buf = b""
        while b"\r\n\r\n" not in head_buf:
            chunk = self._sock.recv(4096)
            if not chunk:
                raise ConnectionError("TradingView WS closed during handshake")
            head_buf += chunk
        head, rest = head_buf.split(b"\r\n\r\n", 1)
        if b"101" not in head.split(b"\r\n", 1)[0]:
            raise ConnectionError(f"TradingView WS rejected: {head[:120]!r}")
        self._buf = bytearray(rest)
        return self

    def close(self) -> None:
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None

    def __enter__(self) -> "TVWebSocket":
        return self.connect()

    def __exit__(self, *_: Any) -> None:
        self.close()

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        assert self._sock is not None
        mask = os.urandom(4)
        hdr = bytearray([0x80 | opcode])
        n = len(payload)
        if n < 126:
            hdr.append(0x80 | n)
        elif n < 65536:
            hdr.append(0x80 | 126)
            hdr.extend(struct.pack("!H", n))
        else:
            hdr.append(0x80 | 127)
            hdr.extend(struct.pack("!Q", n))
        hdr.extend(mask)
        hdr.extend(bytes(b ^ mask[i & 3] for i, b in enumerate(payload)))
        self._sock.sendall(hdr)

    def send_text(self, text: str) -> None:
        self._send_frame(0x1, text.encode("utf-8"))

    def send_tv(self, method: str, params: list) -> None:
        s = json.dumps({"m": method, "p": params}, separators=(",", ":"))
        self.send_text(f"~m~{len(s)}~m~{s}")

    def _need(self, k: int) -> bytes:
        assert self._sock is not None
        while len(self._buf) < k:
            chunk = self._sock.recv(65536)
            if not chunk:
                raise ConnectionError("TradingView WS closed")
            self._buf.extend(chunk)
        out = bytes(self._buf[:k])
        del self._buf[:k]
        return out

    def recv_packets(self, wait_timeout: Optional[float] = None) -> List[Dict[str, Any]]:
        """Read one WebSocket message and unpack all TradingView JSON packets inside it."""
        assert self._sock is not None
        if not self._buf and wait_timeout is not None:
            self._sock.settimeout(wait_timeout)
            try:
                chunk = self._sock.recv(65536)
            except socket.timeout:
                return []
            if not chunk:
                raise ConnectionError("TradingView WS closed")
            self._buf.extend(chunk)
            self._sock.settimeout(self.timeout)

        # Reassemble fragmented frames if needed.
        msg_chunks: List[bytes] = []
        while True:
            b1, b2 = self._need(2)
            fin = bool(b1 & 0x80)
            op = b1 & 0x0F
            masked = bool(b2 & 0x80)
            ln = b2 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", self._need(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", self._need(8))[0]
            mkey = self._need(4) if masked else None
            payload = self._need(ln)
            if mkey:
                payload = bytes(b ^ mkey[i & 3] for i, b in enumerate(payload))
            if op == 0x8:
                raise ConnectionError("TradingView WS closed by peer")
            if op == 0x9:  # ping -> pong
                self._send_frame(0xA, payload)
                continue
            if op == 0xA:  # pong
                continue
            msg_chunks.append(payload)
            if fin:
                break

        raw = b"".join(msg_chunks).decode("utf-8", "replace")
        packets: List[Dict[str, Any]] = []
        pos = 0
        while pos < len(raw):
            mm = re.match(r"~m~(\d+)~m~", raw[pos:])
            if not mm:
                break
            n = int(mm.group(1))
            pos += mm.end()
            pkt = raw[pos : pos + n]
            pos += n
            if pkt.startswith("~h~"):
                self.send_text(f"~m~{len(pkt)}~m~{pkt}")
                continue
            try:
                j = json.loads(pkt)
                if isinstance(j, dict):
                    packets.append(j)
            except ValueError:
                pass
        return packets


# --------------------------------------------------------------------------- Charts & Sparklines (extended hours ON)
def fetch_bars(tv_sym: str, resolution: str, count: int, extended: bool = True) -> Dict[str, Any]:
    """Fetch OHLCV bars + session metadata from TradingView with extended hours on by default."""
    spec_obj: Dict[str, Any] = {"symbol": tv_sym, "adjustment": "splits"}
    if extended:
        spec_obj["session"] = "extended"
    spec = "=" + json.dumps(spec_obj, separators=(",", ":"))
    cs = f"cs_{int(time.time() * 1000) & 0xFFFFFF}_{os.getpid() & 0xFFF}"

    bars: List[list] = []
    meta: Dict[str, Any] = {}
    with TVWebSocket(timeout=12.0) as ws:
        ws.send_tv("set_auth_token", ["unauthorized_user_token"])
        ws.send_tv("chart_create_session", [cs, ""])
        ws.send_tv("resolve_symbol", [cs, "sds_sym", spec])
        ws.send_tv("create_series", [cs, "sds_1", "s1", "sds_sym", resolution, count, ""])
        deadline = time.monotonic() + 10.0
        while time.monotonic() < deadline:
            for pkt in ws.recv_packets(wait_timeout=1.5):
                m = pkt.get("m")
                if m == "symbol_resolved":
                    sr = pkt["p"][2]
                    meta = {
                        "timezone": sr.get("timezone") or "America/New_York",
                        "session": sr.get("session") or "",
                        "subsessions": sr.get("subsessions") or [],
                        "currency": sr.get("currency_code") or "USD",
                        "exchange": sr.get("listed_exchange") or sr.get("exchange") or "",
                    }
                elif m == "timescale_update":
                    series = pkt["p"][1].get("sds_1", {}).get("s") or []
                    if series:
                        bars = [
                            [int(b["v"][0]), b["v"][1], b["v"][2], b["v"][3], b["v"][4], b["v"][5]]
                            for b in series
                            if len(b.get("v") or []) >= 5 and b["v"][4] is not None
                        ]
                        return {"bars": bars, "meta": meta}
                elif m in ("symbol_error", "series_error"):
                    if extended:
                        # Some non-US symbols reject session="extended"; retry regular cleanly.
                        return fetch_bars(tv_sym, resolution, count, extended=False)
                    return {"bars": [], "meta": meta}
    return {"bars": bars, "meta": meta}


def fetch_sparklines(
    symbols: Sequence[str], points: int = 28, *, week: bool = False
) -> Dict[str, List[float]]:
    """Batch-fetch real TradingView extended-hours sparkline closes over one WebSocket."""
    if week:
        # An hourly bar count alone spans different dates on different exchanges.
        points = 7 * 24
    clean = [s for s in dict.fromkeys(symbols) if ":" in s][:30]
    if not clean:
        return {}
    out: Dict[str, List[float]] = {}
    cs_map: Dict[str, str] = {}
    base = int(time.time() * 1000) & 0xFFFF
    try:
        with TVWebSocket(timeout=10.0) as ws:
            ws.send_tv("set_auth_token", ["unauthorized_user_token"])
            for i, sym in enumerate(clean):
                cs = f"cs_sp_{base}_{i}"
                cs_map[cs] = sym
                spec = "=" + json.dumps({"symbol": sym, "adjustment": "splits", "session": "extended"}, separators=(",", ":"))
                ws.send_tv("chart_create_session", [cs, ""])
                ws.send_tv("resolve_symbol", [cs, "sym", spec])
                ws.send_tv("create_series", [cs, "s1", "s1", "sym", "60", points, ""])
            deadline = time.monotonic() + 6.5
            while len(out) < len(clean) and time.monotonic() < deadline:
                for pkt in ws.recv_packets(wait_timeout=0.8):
                    m = pkt.get("m")
                    if m == "timescale_update":
                        cs = pkt["p"][0]
                        if cs in cs_map:
                            s = pkt["p"][1].get("s1", {}).get("s") or []
                            if week:
                                s = [b for b in s if len(b.get("v") or []) >= 5
                                     and isinstance(b["v"][0], (int, float)) and b["v"][4] is not None]
                            if week and s:
                                start = s[-1]["v"][0] - 7 * 86400
                                s = [b for b in s if b["v"][0] > start]
                            vals = [round(float(b["v"][4]), 4) for b in s if len(b.get("v") or []) >= 5 and b["v"][4] is not None]
                            if vals:
                                out[cs_map[cs]] = vals
                    elif m in ("symbol_error", "series_error"):
                        cs = pkt["p"][0]
                        if cs in cs_map:
                            out.setdefault(cs_map[cs], [])
    except Exception:
        pass
    return out


# --------------------------------------------------------------------------- Effective live tick merging
def merge_ws_quote(state: Dict[str, Any], delta: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Merge a TradingView WebSocket `qsd` delta into cached quote state and emit a live tick.

    Guarantees pre-market and after-hours prices (`rtc`) are always used when active
    or newer than the regular close (`lp`).
    """
    state.update(delta)
    lp = _num(state.get("lp"))
    ch = _num(state.get("ch"))
    chp = _num(state.get("chp"))
    rtc = _num(state.get("rtc"))
    rch = _num(state.get("rch"))
    rchp = _num(state.get("rchp"))
    prev_close = _num(state.get("prev_close_price"))
    lp_time = _num(state.get("lp_time")) or 0.0
    rtc_time = _num(state.get("rtc_time")) or 0.0
    sess = str(state.get("current_session") or "")

    use_ext = False
    if rtc is not None and rtc > 0:
        if sess in ("pre_market", "post_market"):
            use_ext = True
        elif rtc_time > lp_time and lp is not None and (abs(rtc - lp) > 1e-9 or (rchp is not None and abs(rchp) > 1e-9)):
            use_ext = True

    if use_ext:
        price = rtc
        status = "pre_market" if sess == "pre_market" else "post_market"
        if status == "pre_market":
            chg = rchp
            chg_abs = rch
        else:
            if prev_close and prev_close > 0:
                chg = (rtc / prev_close - 1.0) * 100.0
                chg_abs = rtc - prev_close
            else:
                chg = rchp if rchp is not None else chp
                chg_abs = rch if rch is not None else ch
        ext_p, ext_c, ext_ca = rtc, rchp, rch
    else:
        if lp is None or lp <= 0:
            return None
        price = lp
        chg = chp
        chg_abs = ch
        status = "open" if sess == "market" else "closed"
        ext_p, ext_c, ext_ca = None, None, None

    return {
        "p": price,
        "c": chg,
        "ca": chg_abs,
        "rp": lp,
        "rc": chp,
        "ep": ext_p,
        "ec": ext_c,
        "eca": ext_ca,
        "st": status,
        "h": _num(state.get("high_price")),
        "l": _num(state.get("low_price")),
        "o": _num(state.get("open_price")),
        "pc": prev_close,
        "v": _num(state.get("volume")),
    }
