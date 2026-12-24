"""
CoinMarketCap Stocks-Only API & WebSocket Client
================================================
Reverse-engineered from coinmarketcap.com via REA (runtime browser scenarios +
static Next.js/Turbopack bundle analysis, December 2026).

Scope: STOCKS ONLY (assetType == 1).
  - Strictly excludes cryptocurrencies / coins (BTC, ETH, meme coins, RWA protocol coins)
  - Strictly excludes commodities (assetType == 2: Gold, Silver, Palladium, Crude Oil)
  - Strictly excludes currencies (3), government securities (4), ETFs (5: SPY, QQQ, ...),
    and real estate (6).

Dependencies: `requests` + Python standard library only (includes a minimal
RFC 6455 TLS WebSocket client for live stock price streaming).

Usage:
  python stocks_client.py
"""

from __future__ import annotations

import base64
import json
import os
import pathlib
import re
import socket
import ssl
import struct
import threading
import time
import uuid
from typing import Any, Dict, Generator, Iterable, List, Optional, Sequence, Tuple, Union

import requests

# ---------------------------------------------------------------------------
# Constants (verified from CoinMarketCap production JS bundles & live API)
# ---------------------------------------------------------------------------
ASSET_TYPE_STOCK = 1
ASSET_TYPE_COMMODITY = 2
ASSET_TYPE_CURRENCY = 3
ASSET_TYPE_GOVT_SECURITY = 4
ASSET_TYPE_ETF = 5
ASSET_TYPE_REAL_ESTATE = 6

ASSET_TYPE_NAMES: Dict[int, str] = {
    0: "ALL_TYPES",
    ASSET_TYPE_STOCK: "STOCK",
    ASSET_TYPE_COMMODITY: "COMMODITY",
    ASSET_TYPE_CURRENCY: "CURRENCY",
    ASSET_TYPE_GOVT_SECURITY: "GOVT_SECURITY",
    ASSET_TYPE_ETF: "ETF",
    ASSET_TYPE_REAL_ESTATE: "REAL_ESTATE",
}

# Collateral / backing type for /data-api/v3/rwa/asset/list (crType)
CR_TYPE_ALL = 0
CR_TYPE_FULLY_BACKED = 1
CR_TYPE_SYNTHETIC = 2

# Default chart range -> interval mapping from CMC frontend (0z0bnympxlkpq.js)
CHART_RANGE_INTERVALS: Dict[str, str] = {
    "1D": "5m",
    "7D": "15m",
    "1M": "1h",
    "1Y": "1d",
    "All": "7d",
}

# Valid intervals for /data-api/v3/rwa/ohlcv/asset/historical (module 37866)
OHLCV_INTERVALS = ("15m", "1h", "3h", "4h", "1d", "7d", "30d")

# Default Stonks DEX networks: BSC=14, Robinhood=300, Solana=16
DEX_STOCK_PLATFORM_IDS = (14, 300, 16)

# Known bStocks issuer ID
BSTOCKS_ISSUER_ID = "6a2aed5097c45356b1a5f710"

_API = "https://api.coinmarketcap.com"
_DAPI = "https://dapi.coinmarketcap.com"
_S3 = "https://s3.coinmarketcap.com"
_WS_PUSH_HOST = "push.coinmarketcap.com"
_WS_DWS_HOST = "dws.coinmarketcap.com"

_DEFAULT_ALL_TOKENS_AUX = (
    "ath,atl,high24h,low24h,num_market_pairs,cmc_rank,date_added,"
    "max_supply,circulating_supply,total_supply,volume_7d,volume_30d,"
    "self_reported_circulating_supply,self_reported_market_cap"
)

_NON_STOCK_TAGS = frozenset(
    {
        "tokenized-etfs",
        "tokenized-gold",
        "tokenized-silver",
        "tokenized-commodities",
        "tokenized-treasuries",
        "tokenized-real-estate",
    }
)
_ETF_OR_COMMODITY_NAME_RE = re.compile(
    r"\b(?:etf|exchange[- ]traded fund|sp500|s&p\s*500|qqq|trust|treasury|bond|gold|silver|oil fund|commodity)\b",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# .env loader (no extra dependencies)
# ---------------------------------------------------------------------------
def _load_env() -> None:
    """Load variables from .env beside this script (or parent client folder)."""
    for candidate in (
        pathlib.Path(__file__).parent / ".env",
        pathlib.Path(__file__).parent.parent / "coinmarketcap_client" / ".env",
    ):
        if not candidate.exists():
            continue
        with candidate.open(encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, val = line.partition("=")
                os.environ.setdefault(key.strip(), val.strip())
        break


_load_env()

CMC_DEVICE_ID: str = os.environ.get("CMC_DEVICE_ID") or str(uuid.uuid4())
CMC_CONVERT_ID: int = int(os.environ.get("CMC_CONVERT_ID", "2781"))


# ---------------------------------------------------------------------------
# HTTP Session & CSRF handling (thread-local so concurrent callers stay safe)
# ---------------------------------------------------------------------------
_THREAD_LOCAL = threading.local()


def _get_session() -> requests.Session:
    s: Optional[requests.Session] = getattr(_THREAD_LOCAL, "session", None)
    if s is None:
        s = requests.Session()
        s.headers.update(
            {
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/125.0.0.0 Safari/537.36"
                ),
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "en-US,en;q=0.9",
                "Cache-Control": "no-cache",
                "Origin": "https://coinmarketcap.com",
                "Referer": "https://coinmarketcap.com/",
                "platform": "web",
                "sec-ch-ua": '"Google Chrome";v="125", "Not/A)Brand";v="8"',
                "sec-ch-ua-mobile": "?0",
                "sec-ch-ua-platform": '"Windows"',
                "sec-fetch-dest": "empty",
                "sec-fetch-mode": "cors",
                "sec-fetch-site": "same-site",
            }
        )
        _THREAD_LOCAL.session = s
    return s


def _ensure_csrf() -> None:
    """Bootstrap x-csrf-token cookie+header required by POST endpoints on api.coinmarketcap.com."""
    sess = _get_session()
    if sess.cookies.get("x-csrf-token"):
        sess.headers["x-csrf-token"] = sess.cookies.get("x-csrf-token", "")
        return
    try:
        sess.post(f"{_API}/chatbot/v3/bot/list", json={"langCode": "en"}, timeout=15)
    except Exception:
        pass
    token = sess.cookies.get("x-csrf-token", "")
    if token:
        sess.headers["x-csrf-token"] = token


def _check_status(payload: Dict[str, Any], url: str) -> Dict[str, Any]:
    status = payload.get("status")
    if isinstance(status, dict):
        code = str(status.get("error_code", "0"))
        if code != "0":
            msg = status.get("error_message") or f"error_code={code}"
            raise RuntimeError(f"CoinMarketCap API error on {url}: {msg} (code={code})")
    return payload


def _get_json(url: str, params: Optional[Dict[str, Any]] = None, timeout: int = 20) -> Dict[str, Any]:
    clean_params = {k: v for k, v in (params or {}).items() if v is not None}
    resp = _get_session().get(url, params=clean_params, timeout=timeout)
    resp.raise_for_status()
    return _check_status(resp.json(), url)


def _post_json(
    url: str,
    body: Optional[Dict[str, Any]] = None,
    *,
    need_csrf: bool = False,
    timeout: int = 20,
) -> Dict[str, Any]:
    if need_csrf:
        _ensure_csrf()
    resp = _get_session().post(url, json=body or {}, timeout=timeout)
    resp.raise_for_status()
    return _check_status(resp.json(), url)


# ---------------------------------------------------------------------------
# Strict Stocks-Only Registry & Guard (assetType == 1 ONLY)
# ---------------------------------------------------------------------------
# ponytail: process-local in-memory cache of the static S3 index (7,811 rows,
# ~650 KB); fine for scripts/CLI, add TTL invalidation if used in a long-lived service.
_INDEX_LOCK = threading.Lock()
_RAW_RWA_INDEX_CACHE: Optional[List[Dict[str, Any]]] = None
_STOCK_BY_ID: Dict[str, Dict[str, Any]] = {}
_STOCK_BY_SLUG: Dict[str, Dict[str, Any]] = {}
_STOCK_BY_SYMBOL: Dict[str, List[Dict[str, Any]]] = {}
_ALL_RWA_BY_ID: Dict[str, Dict[str, Any]] = {}
_ALL_RWA_BY_SLUG: Dict[str, Dict[str, Any]] = {}


def _load_rwa_index(force_refresh: bool = False) -> List[Dict[str, Any]]:
    global _RAW_RWA_INDEX_CACHE, _STOCK_BY_ID, _STOCK_BY_SLUG, _STOCK_BY_SYMBOL, _ALL_RWA_BY_ID, _ALL_RWA_BY_SLUG
    if _RAW_RWA_INDEX_CACHE is not None and not force_refresh:
        return _RAW_RWA_INDEX_CACHE
    with _INDEX_LOCK:
        if _RAW_RWA_INDEX_CACHE is not None and not force_refresh:
            return _RAW_RWA_INDEX_CACHE
        resp = _get_session().get(f"{_S3}/generated/core/rwa/search.json", timeout=30)
        resp.raise_for_status()
        raw = resp.json()
        fields = raw["fields"]
        rows = [dict(zip(fields, vals)) for vals in raw.get("values", [])]

        stock_by_id: Dict[str, Dict[str, Any]] = {}
        stock_by_slug: Dict[str, Dict[str, Any]] = {}
        stock_by_symbol: Dict[str, List[Dict[str, Any]]] = {}
        all_by_id: Dict[str, Dict[str, Any]] = {}
        all_by_slug: Dict[str, Dict[str, Any]] = {}

        for row in rows:
            rid = str(row.get("id") or "")
            slug = str(row.get("slug") or "").lower()
            if rid:
                all_by_id[rid] = row
            if slug:
                all_by_slug[slug] = row
            if row.get("type") == ASSET_TYPE_STOCK:
                if rid:
                    stock_by_id[rid] = row
                if slug:
                    stock_by_slug[slug] = row
                sym = str(row.get("symbol") or "").upper()
                if sym:
                    stock_by_symbol.setdefault(sym, []).append(row)

        for sym_list in stock_by_symbol.values():
            sym_list.sort(key=lambda r: (r.get("rank") or 10**9))

        # Swap references atomically so concurrent readers never see a cleared index
        _STOCK_BY_ID = stock_by_id
        _STOCK_BY_SLUG = stock_by_slug
        _STOCK_BY_SYMBOL = stock_by_symbol
        _ALL_RWA_BY_ID = all_by_id
        _ALL_RWA_BY_SLUG = all_by_slug
        _RAW_RWA_INDEX_CACHE = rows
        return rows


def _assert_is_stock_type(asset_type: Any, label: str) -> None:
    if asset_type != ASSET_TYPE_STOCK:
        name = ASSET_TYPE_NAMES.get(asset_type, f"unknown({asset_type})")
        raise ValueError(
            f"Stocks-only guard rejected {label!r}: assetType={asset_type} ({name}). "
            f"Only stocks (assetType={ASSET_TYPE_STOCK}) are permitted."
        )


def resolve_stock(identifier: str, *, force_refresh: bool = False) -> Dict[str, Any]:
    """
    Resolve a stock by ticker (e.g. 'AAPL'), slug (e.g. 'apple'), or rwaId
    (e.g. '68789a83cbbf471de3366fd7') against CMC's RWA search index.

    Raises ValueError if the identifier refers to a cryptocurrency, commodity
    (e.g. Gold/Silver), ETF (e.g. SPY/QQQ), or unknown asset.
    """
    if not identifier or not isinstance(identifier, str):
        raise ValueError("Stock identifier must be a non-empty string.")
    _load_rwa_index(force_refresh=force_refresh)
    key = identifier.strip()
    low = key.lower()
    up = key.upper()

    if key in _STOCK_BY_ID:
        return _STOCK_BY_ID[key]
    if low in _STOCK_BY_SLUG:
        return _STOCK_BY_SLUG[low]
    if up in _STOCK_BY_SYMBOL:
        return _STOCK_BY_SYMBOL[up][0]

    # Check if it matched a non-stock RWA (commodity/ETF) to give an explicit error
    non_stock = _ALL_RWA_BY_ID.get(key) or _ALL_RWA_BY_SLUG.get(low)
    if non_stock is None:
        for row in _RAW_RWA_INDEX_CACHE or ():
            if str(row.get("symbol") or "").upper() == up:
                non_stock = row
                break
    if non_stock is not None:
        _assert_is_stock_type(non_stock.get("type"), identifier)

    # Fallback: some newly listed stocks exist in /rwa/rdp/lhs before search.json updates
    try:
        params = {"rwaId": key, "langCode": "en"} if re.fullmatch(r"[0-9a-f]{24}", low) else {"slug": low, "langCode": "en"}
        data = _get_json(f"{_API}/data-api/v3/rwa/rdp/lhs", params=params).get("data")
        if isinstance(data, dict) and data.get("rwaId"):
            _assert_is_stock_type(data.get("assetType"), identifier)
            return {
                "id": data["rwaId"],
                "rwaIntId": data.get("rwaIntId"),
                "name": data.get("name"),
                "symbol": data.get("symbol"),
                "slug": data.get("slug"),
                "type": data.get("assetType"),
                "rank": data.get("rank"),
                "exchangeName": data.get("primaryExchange"),
            }
    except ValueError:
        raise
    except Exception:
        pass

    raise ValueError(
        f"Stock not found: {identifier!r}. Coins, commodities, and ETFs are excluded."
    )


def _require_stock_slug_and_id(
    slug: Optional[str] = None,
    rwa_id: Optional[str] = None,
    *,
    verify_stock: bool = True,
) -> Tuple[str, str]:
    """Validate and resolve (slug, rwa_id) for a verified stock (assetType == 1)."""
    ident = rwa_id or slug
    if not ident:
        raise ValueError("Provide either slug, ticker, or rwa_id.")
    if not verify_stock and slug and rwa_id:
        return slug, rwa_id
    rec = resolve_stock(ident)
    return str(rec["slug"]), str(rec["id"])


# ---------------------------------------------------------------------------
# 1. Stock Directory & Search (Stocks Only)
# ---------------------------------------------------------------------------
def get_rwa_types() -> List[int]:
    """GET /data-api/v3/rwa/types — active RWA assetType codes (1 = Stocks)."""
    return _get_json(f"{_API}/data-api/v3/rwa/types")["data"]


def get_stocks_search_index(
    *,
    exchange: Optional[str] = None,
    query: Optional[str] = None,
    force_refresh: bool = False,
) -> List[Dict[str, Any]]:
    """
    GET https://s3.coinmarketcap.com/generated/core/rwa/search.json
    Filtered strictly to type == 1 (Stocks ONLY; excludes Gold/Silver/Oil & ETFs).
    """
    rows = [r for r in _load_rwa_index(force_refresh=force_refresh) if r.get("type") == ASSET_TYPE_STOCK]
    if exchange:
        ex_low = exchange.lower()
        rows = [r for r in rows if (r.get("exchangeName") or "").lower() == ex_low]
    if query:
        q = query.lower()
        rows = [
            r
            for r in rows
            if q in (r.get("symbol") or "").lower()
            or q in (r.get("name") or "").lower()
            or q in (r.get("slug") or "").lower()
        ]
    return rows


def get_stocks_list(
    start: int = 1,
    limit: int = 100,
    convert_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/list/group?assetType=1 — paginated stock listing.

    Server quirk: CMC slices `start..start+limit-1` by global RWA rank BEFORE
    applying `assetType=1`, so `start=1, limit=100` returns 98 stocks (omitting
    rank #1 Gold and rank #7 Silver). Use `iter_all_stocks()` for full pagination.
    """
    if start < 1 or limit < 1:
        raise ValueError("start and limit must be >= 1")
    resp = _get_json(
        f"{_API}/data-api/v3/rwa/list/group",
        params={
            "start": start,
            "limit": limit,
            "assetType": ASSET_TYPE_STOCK,
            "convertId": convert_id or CMC_CONVERT_ID,
        },
    )
    data = resp["data"]
    data["rwaList"] = [
        item for item in (data.get("rwaList") or []) if item.get("assetType") == ASSET_TYPE_STOCK
    ]
    return data


def iter_all_stocks(
    *,
    page_size: int = 100,
    max_stocks: Optional[int] = None,
    convert_id: Optional[int] = None,
    delay_sec: float = 0.25,
) -> Generator[Dict[str, Any], None, None]:
    """
    Safely paginate through all stocks on /data-api/v3/rwa/list/group?assetType=1,
    working around CMC's rank-slice quirk without stopping early on pages < page_size.
    """
    start = 1
    yielded = 0
    empty_pages = 0
    total_count: Optional[int] = None
    while True:
        page = get_stocks_list(start=start, limit=page_size, convert_id=convert_id)
        if total_count is None and page.get("totalCount") is not None:
            total_count = int(page["totalCount"])
        items = page.get("rwaList") or []
        if not items:
            empty_pages += 1
            if empty_pages >= 2 or (total_count is not None and start > total_count + 500):
                break
        else:
            empty_pages = 0
            for item in items:
                yield item
                yielded += 1
                if max_stocks is not None and yielded >= max_stocks:
                    return
        start += page_size
        if total_count is not None and yielded >= total_count:
            break
        if delay_sec > 0:
            time.sleep(delay_sec)


# ---------------------------------------------------------------------------
# 2. Stock Fundamentals, Quotes, Market Sessions, Charts & OHLCV
# ---------------------------------------------------------------------------
def get_stock_detail(
    identifier: str,
    *,
    lang_code: str = "en",
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/rdp/lhs — full stock fundamentals & tokenized summary.

    Accepts ticker ('AAPL'), slug ('apple'), or rwaId. Returns P/E, EPS, dividend
    yield, 52-week/ATH/ATL stats, employees, founded date, primary exchange/MIC,
    industry, CIK number, issuers, contracts, and tokenized stock metrics.
    Enforces assetType == 1 (rejects coins, commodities, and ETFs).
    """
    slug, rwa_id = _require_stock_slug_and_id(slug=identifier)
    data = _get_json(
        f"{_API}/data-api/v3/rwa/rdp/lhs",
        params={"slug": slug, "langCode": lang_code},
    ).get("data")
    if not isinstance(data, dict) or not data.get("rwaId"):
        data = _get_json(
            f"{_API}/data-api/v3/rwa/rdp/lhs",
            params={"rwaId": rwa_id, "langCode": lang_code},
        ).get("data")
    if not isinstance(data, dict):
        raise RuntimeError(f"No detail payload returned for stock {identifier!r}")
    _assert_is_stock_type(data.get("assetType"), identifier)
    return data


def get_stock_quotes(
    identifiers: Union[str, Sequence[str]],
    *,
    convert_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """
    GET /data-api/v3/rwa/quote/latest — batch latest stock quotes.

    Accepts one or more tickers, slugs, or rwaIds. Every resolved asset is
    validated as assetType == 1 (stocks only).
    """
    if isinstance(identifiers, str):
        identifiers = [identifiers]
    rwa_ids = [resolve_stock(x)["id"] for x in identifiers]
    if not rwa_ids:
        return []
    data = _get_json(
        f"{_API}/data-api/v3/rwa/quote/latest",
        params={"id": ",".join(rwa_ids), "convertId": convert_id or CMC_CONVERT_ID},
    )["data"]
    return [
        item for item in (data.get("rwaList") or []) if item.get("assetType") == ASSET_TYPE_STOCK
    ]


def get_stock_sessions(identifier: str) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/detail/sessions — exchange timezone, market status
    ('open', 'closed', 'pre_market', 'after_hours'), session timestamps, and
    nextSessionStart for a stock.
    """
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    return _get_json(f"{_API}/data-api/v3/rwa/detail/sessions", params={"id": rwa_id})["data"]


def get_stock_chart(
    identifier: str,
    *,
    range_: Optional[str] = "1D",
    interval: Optional[str] = None,
    time_start_ms: Optional[int] = None,
    time_end_ms: Optional[int] = None,
    convert_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/detail/chart — stock underlying + tokenized chart points.

    Either pass `range_` in {'1D', '7D', '1M', '1Y', 'All'} (auto-selects CMC's
    default interval: 5m, 15m, 1h, 1d, 7d), OR pass explicit `time_start_ms` and
    `time_end_ms` (Unix epoch milliseconds).
    Includes `earlyHours`, `afterHours`, `closeHours`, and `overnightHours` on 1D.
    """
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    params: Dict[str, Any] = {
        "id": rwa_id,
        "convertId": convert_id or CMC_CONVERT_ID,
    }
    if time_start_ms is not None and time_end_ms is not None:
        params["timeStart"] = int(time_start_ms)
        params["timeEnd"] = int(time_end_ms)
        params["interval"] = interval or "5m"
    else:
        rg = range_ or "1D"
        if rg not in CHART_RANGE_INTERVALS:
            raise ValueError(f"range_ must be one of {tuple(CHART_RANGE_INTERVALS)}, got {rg!r}")
        params["range"] = rg
        params["interval"] = interval or CHART_RANGE_INTERVALS[rg]
    return _get_json(f"{_API}/data-api/v3/rwa/detail/chart", params=params)["data"]


def get_stock_ohlcv(
    identifier: str,
    *,
    interval: str = "1d",
    time_start: Optional[int] = None,
    time_end: Optional[int] = None,
    days: int = 30,
    convert_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/ohlcv/asset/historical — underlying stock OHLCV candles.

    `interval` must be one of: '15m', '1h', '3h', '4h', '1d', '7d', '30d'.
    `time_start` / `time_end` are Unix epoch SECONDS.
    """
    if interval not in OHLCV_INTERVALS:
        raise ValueError(f"interval must be one of {OHLCV_INTERVALS}, got {interval!r}")
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    now_s = int(time.time())
    t_end = int(time_end if time_end is not None else now_s)
    t_start = int(time_start if time_start is not None else t_end - days * 86400)
    return _get_json(
        f"{_API}/data-api/v3/rwa/ohlcv/asset/historical",
        params={
            "rwaId": rwa_id,
            "convertId": convert_id or CMC_CONVERT_ID,
            "timeStart": t_start,
            "timeEnd": t_end,
            "interval": interval,
        },
    )["data"]


def get_stock_sparkline_svg(identifier: str) -> str:
    """GET https://s3.coinmarketcap.com/generated/sparklines/rwa/price/web/7d/{rwaId}.svg"""
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    resp = _get_session().get(
        f"{_S3}/generated/sparklines/rwa/price/web/7d/{rwa_id}.svg",
        timeout=15,
    )
    resp.raise_for_status()
    return resp.text


# ---------------------------------------------------------------------------
# 3. Stock Markets, Tokenized Stock Contracts, Issuers & DEX Screener
# ---------------------------------------------------------------------------
def get_stock_tradfi_markets(identifier: str) -> Dict[str, Any]:
    """GET /data-api/v3/rwa/tradfi/markets — traditional/broker markets for a stock."""
    slug, rwa_id = _require_stock_slug_and_id(slug=identifier)
    return _get_json(
        f"{_API}/data-api/v3/rwa/tradfi/markets",
        params={"rwaId": rwa_id, "slug": slug},
    )["data"]


def get_stock_tokens(
    identifier: str,
    *,
    cr_type: int = CR_TYPE_ALL,
    page: int = 1,
    page_size: int = 20,
    sort: str = "cmcRank",
    sort_dir: str = "asc",
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/asset/list — tokenized stock contracts for a specific stock.
    `cr_type`: 0 = All, 1 = Fully backed, 2 = Synthetic.
    """
    if cr_type not in (CR_TYPE_ALL, CR_TYPE_FULLY_BACKED, CR_TYPE_SYNTHETIC):
        raise ValueError("cr_type must be 0 (All), 1 (Fully backed), or 2 (Synthetic)")
    slug, _ = _require_stock_slug_and_id(slug=identifier)
    params: Dict[str, Any] = {
        "slug": slug,
        "page": page,
        "pageSize": page_size,
        "start": page,
        "limit": page_size,
        "sort": sort,
        "sortDir": sort_dir,
    }
    if cr_type != CR_TYPE_ALL:
        params["crType"] = cr_type
    return _get_json(f"{_API}/data-api/v3/rwa/asset/list", params=params)["data"]


def get_stock_tokenized_markets(
    identifier: str,
    *,
    start: int = 1,
    limit: int = 50,
    category: str = "spot",
    center_type: str = "all",
    sort: str = "cmc_rank_advanced",
    direction: str = "desc",
    spot_untracked: bool = True,
) -> Dict[str, Any]:
    """
    GET /aggr/v3.1/cryptocurrency/market-pairs/latest?rwaSlug=<stock-slug>
    CEX/DEX spot, perpetual, or futures pairs for a stock's tokenized wrappers.
    `category`: 'spot' | 'perpetual' | 'futures'
    `center_type`: 'all' | 'cex' | 'dex'
    """
    slug, _ = _require_stock_slug_and_id(slug=identifier)
    return _get_json(
        f"{_API}/aggr/v3.1/cryptocurrency/market-pairs/latest",
        params={
            "rwaSlug": slug,
            "start": start,
            "limit": limit,
            "category": category,
            "centerType": center_type,
            "sort": sort,
            "direction": direction,
            "spotUntracked": str(spot_untracked).lower(),
        },
    )["data"]


def get_stock_exchange_pair_info(identifier: str) -> Dict[str, Any]:
    """GET /data-api/v3/rwa/web/exchange-pair-info — exchanges & quote assets for a stock."""
    slug, _ = _require_stock_slug_and_id(slug=identifier)
    return _get_json(
        f"{_API}/data-api/v3/rwa/web/exchange-pair-info",
        params={"slug": slug},
    )["data"]


def get_stock_issuers() -> List[Dict[str, Any]]:
    """GET /data-api/v3/rwa/issuer/list — list of RWA / tokenized-stock issuers."""
    return _get_json(f"{_API}/data-api/v3/rwa/issuer/list")["data"].get("issuerList", [])


def get_all_tokenized_stocks(
    *,
    start: int = 1,
    limit: int = 100,
    issuer_id: Optional[str] = None,
    platform_id: Optional[Union[int, str]] = None,
    exchange_ids: Optional[str] = None,
    convert: str = "USD",
    stocks_only: bool = True,
) -> Dict[str, Any]:
    """
    GET /data-api/v3/rwa/list/allTokens?tagSlugs=tokenized-stock

    Note: CMC's `tokenized-stock` tag includes some tokenized ETFs (tagged with
    `tokenized-etfs`). When `stocks_only=True` (default), those ETFs and any
    commodity tokens are stripped so only individual equities remain.
    """
    data = _get_json(
        f"{_API}/data-api/v3/rwa/list/allTokens",
        params={
            "start": start,
            "limit": limit,
            "tagSlugs": "tokenized-stock",
            "issuerId": issuer_id,
            "platformId": platform_id,
            "exchangeIds": exchange_ids,
            "aux": _DEFAULT_ALL_TOKENS_AUX,
            "convert": convert,
        },
    )["data"]
    if stocks_only:
        filtered = []
        for item in data.get("cryptoCurrencyList") or []:
            tags = {str(t).lower() for t in (item.get("tags") or [])}
            if tags & _NON_STOCK_TAGS:
                continue
            if _ETF_OR_COMMODITY_NAME_RE.search(str(item.get("name") or "")):
                continue
            filtered.append(item)
        data["cryptoCurrencyList"] = filtered
    return data


def get_dex_stock_tokens(
    *,
    platform_ids: Sequence[int] = DEX_STOCK_PLATFORM_IDS,
    limit: int = 50,
    cursor: Optional[str] = None,
    sort: Optional[str] = None,
    sort_dir: Optional[str] = None,
    min_premium_percent: Optional[float] = None,
    max_premium_percent: Optional[float] = None,
    min_pool_locked_supply_percent: Optional[float] = None,
    max_pool_locked_supply_percent: Optional[float] = None,
    min_fdv: Optional[float] = None,
    max_fdv: Optional[float] = None,
    volume_24h: Optional[Dict[str, float]] = None,
    stocks_only: bool = True,
) -> Dict[str, Any]:
    """
    POST https://dapi.coinmarketcap.com/dex/v1/rwa/tokens — Stonks tokenized-stock DEX screener.

    Excludes Stock Meme Coins (/dex/v1/rwa/paired-memes is intentionally not exposed).
    When `stocks_only=True` (default), items linked to non-stock RWAs (e.g. SPY/QQQ/GLD/USO
    ETFs with type == 5, or Gold/Silver with type == 2) and unlinked ETF/fund wrappers are
    filtered out via the RWA search index.
    """
    body: Dict[str, Any] = {"platformIds": list(platform_ids), "limit": limit}
    if cursor:
        body["cursor"] = cursor
    if sort:
        body["sort"] = sort
    if sort_dir:
        body["sortDir"] = sort_dir
    if min_premium_percent is not None:
        body["minPremiumPercent"] = min_premium_percent
    if max_premium_percent is not None:
        body["maxPremiumPercent"] = max_premium_percent
    if min_pool_locked_supply_percent is not None:
        body["minPoolLockedSupplyPercent"] = min_pool_locked_supply_percent
    if max_pool_locked_supply_percent is not None:
        body["maxPoolLockedSupplyPercent"] = max_pool_locked_supply_percent
    if min_fdv is not None:
        body["minFdv"] = min_fdv
    if max_fdv is not None:
        body["maxFdv"] = max_fdv
    if volume_24h is not None:
        body["volume"] = volume_24h

    data = _post_json(f"{_DAPI}/dex/v1/rwa/tokens", body=body, need_csrf=False)["data"]
    if stocks_only:
        _load_rwa_index()
        filtered = []
        for item in data.get("items") or []:
            rwa_info = item.get("rwaInfo") or {}
            slug = str(rwa_info.get("slug") or "").lower()
            if slug and slug in _ALL_RWA_BY_SLUG:
                if _ALL_RWA_BY_SLUG[slug].get("type") != ASSET_TYPE_STOCK:
                    continue
            elif _ETF_OR_COMMODITY_NAME_RE.search(str(item.get("name") or "")):
                continue
            filtered.append(item)
        data["items"] = filtered
    return data


# ---------------------------------------------------------------------------
# 4. Stock Community Sentiment & Social Feed (CSRF-bootstrapped POST)
# ---------------------------------------------------------------------------
def get_stock_sentiment(
    identifier: str,
    *,
    range_: str = "24h",
    query_chart_data: bool = True,
) -> Dict[str, Any]:
    """POST /gravity/v3.1/socials/crypto/detail (using rwaId) — stock sentiment & mindshare."""
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    return _post_json(
        f"{_API}/gravity/v3.1/socials/crypto/detail",
        body={
            "rwaId": rwa_id,
            "queryChartData": query_chart_data,
            "range": range_,
            "type": "sentiment",
        },
        need_csrf=True,
    )["data"]


def get_stock_social_posts(
    identifier: str,
    *,
    language_code: str = "en",
    sub_type: str = "normal",
    device_id: Optional[str] = None,
) -> Dict[str, Any]:
    """POST /gravity/v3/gravity/time-line-v2 (using rwaId) — stock community timeline."""
    _, rwa_id = _require_stock_slug_and_id(slug=identifier)
    return _post_json(
        f"{_API}/gravity/v3/gravity/time-line-v2",
        body={
            "languageCode": language_code,
            "deviceId": device_id or CMC_DEVICE_ID,
            "type": "Browseby",
            "rwaId": rwa_id,
            "subType": sub_type,
        },
        need_csrf=True,
    )["data"]


# ---------------------------------------------------------------------------
# 5. Live Stock WebSocket Streaming (Zero Extra Dependencies — Pure Stdlib RFC 6455)
# ---------------------------------------------------------------------------
class _MinimalWSSClient:
    """Minimal RFC 6455 TLS WebSocket client using Python stdlib only."""

    def __init__(self, host: str, path: str, *, origin: str = "https://coinmarketcap.com", timeout: float = 15.0) -> None:
        self.host = host
        self.path = path
        self.origin = origin
        self.timeout = timeout
        self._sock: Optional[ssl.SSLSocket] = None
        self._buf = bytearray()

    def __enter__(self) -> "_MinimalWSSClient":
        raw = socket.create_connection((self.host, 443), timeout=self.timeout)
        ctx = ssl.create_default_context()
        self._sock = ctx.wrap_socket(raw, server_hostname=self.host)
        self._sock.settimeout(self.timeout)
        ws_key = base64.b64encode(os.urandom(16)).decode("ascii")
        handshake = (
            f"GET {self.path} HTTP/1.1\r\n"
            f"Host: {self.host}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Origin: {self.origin}\r\n"
            f"User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36\r\n"
            f"Sec-WebSocket-Key: {ws_key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self._sock.sendall(handshake.encode("ascii"))
        hdr = bytearray()
        while b"\r\n\r\n" not in hdr:
            chunk = self._sock.recv(4096)
            if not chunk:
                raise ConnectionError("WebSocket closed during handshake")
            hdr.extend(chunk)
        head, rest = bytes(hdr).split(b"\r\n\r\n", 1)
        status_line = head.split(b"\r\n", 1)[0].decode("ascii", errors="replace")
        if " 101 " not in status_line:
            raise ConnectionError(f"WebSocket handshake rejected: {status_line}")
        self._buf.extend(rest)
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    def close(self) -> None:
        if self._sock is not None:
            try:
                self._send_frame(0x8, b"")
            except Exception:
                pass
            try:
                self._sock.close()
            except Exception:
                pass
            self._sock = None

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        assert self._sock is not None
        mask = os.urandom(4)
        n = len(payload)
        frame = bytearray([0x80 | opcode])
        if n < 126:
            frame.append(0x80 | n)
        elif n < 65536:
            frame.append(0x80 | 126)
            frame.extend(struct.pack("!H", n))
        else:
            frame.append(0x80 | 127)
            frame.extend(struct.pack("!Q", n))
        frame.extend(mask)
        frame.extend(b ^ mask[i & 3] for i, b in enumerate(payload))
        self._sock.sendall(bytes(frame))

    def send_json(self, obj: Dict[str, Any]) -> None:
        self._send_frame(0x1, json.dumps(obj, separators=(",", ":")).encode("utf-8"))

    def _recv_exact(self, n: int) -> bytes:
        assert self._sock is not None
        while len(self._buf) < n:
            chunk = self._sock.recv(8192)
            if not chunk:
                raise EOFError("WebSocket stream closed")
            self._buf.extend(chunk)
        out = bytes(self._buf[:n])
        del self._buf[:n]
        return out

    def recv_text(self) -> Optional[str]:
        fragments = bytearray()
        while True:
            b1, b2 = self._recv_exact(2)
            fin = bool(b1 & 0x80)
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if masked else b""
            payload = self._recv_exact(length)
            if masked:
                payload = bytes(b ^ mask[i & 3] for i, b in enumerate(payload))
            if opcode == 0x9:  # Ping -> Pong
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x8:  # Close
                return None
            fragments.extend(payload)
            if fin:
                return fragments.decode("utf-8", errors="replace")


def resolve_stock_int_ids(identifiers: Sequence[Union[str, int]]) -> Dict[int, str]:
    """
    Resolve tickers/slugs/rwaIds (or verified stock rwaIntIds) to `{rwaIntId: symbol}`.
    Strictly rejects non-stock assets (coins, Gold/Silver, ETFs).
    """
    int_to_sym: Dict[int, str] = {}
    need_int_lookup: List[str] = []
    int_candidates: List[int] = []
    for item in identifiers:
        if isinstance(item, int):
            int_candidates.append(item)
        else:
            rec = resolve_stock(str(item))
            if rec.get("rwaIntId") is not None:
                int_to_sym[int(rec["rwaIntId"])] = str(rec["symbol"])
            else:
                need_int_lookup.append(str(rec["slug"]))

    if int_candidates:
        # Verify numeric rwaIntIds against live assetType=1 pages before subscribing
        known_ints: Dict[int, str] = {}
        for stock in iter_all_stocks(page_size=100, max_stocks=500, delay_sec=0.0):
            if stock.get("rwaIntId") is not None:
                known_ints[int(stock["rwaIntId"])] = str(stock.get("symbol") or "")
            if all(c in known_ints for c in int_candidates):
                break
        for c in int_candidates:
            if c not in known_ints:
                raise ValueError(
                    f"rwaIntId={c} was not verified as an assetType=1 stock in top 500 stocks. "
                    "Pass ticker/slug/rwaId for stocks ranked beyond 500."
                )
            int_to_sym[c] = known_ints[c]

    for slug in need_int_lookup:
        detail = get_stock_detail(slug)
        if detail.get("rwaIntId") is None:
            raise ValueError(f"Stock {slug!r} has no rwaIntId for WebSocket streaming.")
        int_to_sym[int(detail["rwaIntId"])] = str(detail["symbol"])

    return int_to_sym


def stream_stock_prices(
    stocks: Sequence[Union[str, int]],
    *,
    max_messages: Optional[int] = None,
    duration_sec: Optional[float] = None,
    client_source: str = "rwa-list-page",
    include_ack: bool = False,
) -> Generator[Dict[str, Any], None, None]:
    """
    Stream live stock price ticks from wss://push.coinmarketcap.com/ws
    channel `main-site@rwa_price@{}`.

    Strictly validates every target as a stock (assetType == 1) and batches
    subscriptions in chunks of <= 200 IDs (matching CMC's frontend client).
    Yields dicts: {rwaIntId, symbol, price, priceChangePercent, marketCap, timestampMs, raw}.
    """
    int_map = resolve_stock_int_ids(stocks)
    if not int_map:
        return
    ids = [str(i) for i in int_map]
    batches = [ids[i : i + 200] for i in range(0, len(ids), 200)]
    path = f"/ws?device=web&client_source={client_source}"
    t0 = time.time()
    last_ping = t0
    yielded = 0

    with _MinimalWSSClient(_WS_PUSH_HOST, path, timeout=5.0) as ws:
        for batch in batches:
            ws.send_json({"method": "RSUBSCRIPTION", "params": ["main-site@rwa_price@{}", ",".join(batch)]})
        try:
            while True:
                now = time.time()
                if duration_sec is not None and (now - t0) >= duration_sec:
                    break
                if now - last_ping >= 25.0:
                    ws.send_json({"method": "PING", "id": "0"})
                    last_ping = now
                try:
                    raw_text = ws.recv_text()
                except socket.timeout:
                    continue
                if raw_text is None:
                    break
                msg = json.loads(raw_text)
                if "d" in msg and "rwa_price" in str(msg.get("c", "")):
                    d = msg["d"]
                    rid = int(d["id"])
                    if rid not in int_map:
                        continue
                    yield {
                        "rwaIntId": rid,
                        "symbol": int_map[rid],
                        "price": d.get("p"),
                        "priceChangePercent": d.get("pcp"),
                        "marketCap": d.get("mc"),
                        "timestampMs": int(d["ts"]) if d.get("ts") is not None else None,
                        "raw": msg,
                    }
                    yielded += 1
                    if max_messages is not None and yielded >= max_messages:
                        break
                elif include_ack:
                    yield {"ack": msg}
        finally:
            for batch in batches:
                try:
                    ws.send_json({"method": "R_UNSUBSCRIPTION", "params": ["main-site@rwa_price@{}", ",".join(batch)]})
                except Exception:
                    pass


def stream_dex_stock_metrics(
    tokens: Sequence[Tuple[int, str]],
    *,
    channel: str = "datahub@tokenMetric@{}",
    max_messages: Optional[int] = None,
    duration_sec: Optional[float] = None,
    include_ack: bool = False,
) -> Generator[Dict[str, Any], None, None]:
    """
    Stream live DEX tokenized-stock metrics from wss://dws.coinmarketcap.com/ws.

    `tokens`: sequence of `(platform_id, token_address)` pairs (e.g. from `get_dex_stock_tokens()`).
    `channel`: `'datahub@tokenMetric@{}'` or `'quote@token_agg_event@{}'`.
    """
    if channel not in ("datahub@tokenMetric@{}", "quote@token_agg_event@{}"):
        raise ValueError("channel must be 'datahub@tokenMetric@{}' or 'quote@token_agg_event@{}'")
    joined = ",".join(f"{int(pid)}_{addr}" for pid, addr in tokens)
    if not joined:
        return
    prefix = channel.replace("{}", "")
    t0 = time.time()
    last_ping = t0
    yielded = 0

    with _MinimalWSSClient(_WS_DWS_HOST, "/ws", timeout=5.0) as ws:
        ws.send_json({"method": "RSUBSCRIPTION", "params": [channel, joined]})
        try:
            while True:
                now = time.time()
                if duration_sec is not None and (now - t0) >= duration_sec:
                    break
                if now - last_ping >= 25.0:
                    ws.send_json({"method": "PING", "id": "0"})
                    last_ping = now
                try:
                    raw_text = ws.recv_text()
                except socket.timeout:
                    continue
                if raw_text is None:
                    break
                msg = json.loads(raw_text)
                if "d" in msg and prefix in str(msg.get("c", "")):
                    yield msg
                    yielded += 1
                    if max_messages is not None and yielded >= max_messages:
                        break
                elif include_ack:
                    yield {"ack": msg}
        finally:
            try:
                ws.send_json({"method": "R_UNSUBSCRIPTION", "params": [channel, joined]})
            except Exception:
                pass


# ---------------------------------------------------------------------------
# CLI Demo
# ---------------------------------------------------------------------------
def main() -> None:
    print("=== CoinMarketCap Stocks-Only Client Demo (assetType == 1) ===")
    stocks_page = get_stocks_list(start=1, limit=10)
    print(f"Total stocks listed: {stocks_page['totalCount']}")
    for st in stocks_page["rwaList"][:5]:
        print(
            f"  #{st['rank']} {st['symbol']:6s} ({st['name']}) | "
            f"stock=${st['assetPrice']:,.2f} | mcap=${st['assetMarketCap']:,.0f} | "
            f"tokenized=${st.get('tokenizedPrice') or 0:,.2f} | status={st.get('marketStatus')}"
        )

    aapl = get_stock_detail("AAPL")
    print(
        f"\nAAPL detail: exchange={aapl.get('primaryExchange')} ({aapl.get('primaryExchangeMic')}), "
        f"P/E={aapl.get('priceToEarnings')}, EPS={aapl.get('earningsPerShare')}, "
        f"CIK={aapl.get('cikNumber')}, employees={aapl.get('employees')}"
    )

    sessions = get_stock_sessions("AAPL")
    print(f"AAPL sessions: tz={sessions.get('exchangeTimeZoneName')}, status={sessions.get('marketStatus')}")

    ohlcv = get_stock_ohlcv("AAPL", interval="1d", days=7)
    print(f"AAPL 1d OHLCV candles (7d): {len(ohlcv.get('quotes') or [])}")

    tradfi = get_stock_tradfi_markets("AAPL")
    tok_mkts = get_stock_tokenized_markets("AAPL", limit=3, category="spot")
    print(
        f"AAPL markets: tradfi={len(tradfi.get('markets') or [])}, "
        f"tokenized_spot={tok_mkts.get('numMarketPairs')}"
    )


if __name__ == "__main__":
    main()
