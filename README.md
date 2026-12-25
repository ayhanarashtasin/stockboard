# StockBoard

Mobile-first real-stock market tracker modeled after the CoinMarketCap mobile app, powered 100% by TradingView real stock exchanges (NASDAQ, NYSE, AMEX, and 50+ global exchanges — zero crypto exchanges, zero tokenized or on-chain stocks).

Extended-hours (**pre-market** and **after-hours**) pricing and intraday charts are enabled by default so every quote always displays the latest live price.

## Start it
Requires Python 3.10+ (standard library only — zero pip dependencies).

```bash
python server.py
```

Or double-click `start.bat` (local `http://127.0.0.1:8780`) or `start-team.bat` (LAN access).

## Architecture
- `tv_client.py` — Pure stdlib TradingView scanner, FX, indices, news, and TLS WebSocket client (with `session: "extended"` enabled by default).
- `market.py` — Real-stock snapshot cache, batch sparkline store, and shared live WebSocket quote hub (`TVLiveHub`).
- `server.py` — HTTP + SSE server serving `static/` and `/api/...`.
- `static/` — CoinMarketCap-style mobile-first SPA (Light/Dark/System themes, Markets, Watchlists (swipe a stock row left to add or remove it), Overview, Exchanges, Stock Detail + extended-hours charts, Heatmap, Search, Portfolio, Alerts, Converter, Compare).
- `test_backend.py` — Runnable backend verification check.

## Hosting on Render
TradingView refuses the stock-list request from Render (HTTP 403), so the app ships with a saved list in `seed/board.json.gz`. Prices of the largest stocks and of any stock on screen still update live. To renew the saved list, run this on your PC, then commit and push:

```bash
python update_seed.py
```
