# StockBoard

Stock prices in one place, with no login. It has its own name, design and wording. Figures come from CoinMarketCap, which is not affiliated with it.

## Start it
- **Only on this computer:** double-click `start.bat`, then open http://127.0.0.1:8780
- **For the team:** double-click `start-team.bat`. The window prints the address to share. If Windows asks about the firewall, allow **Private networks** only.

Keep the window open. Closing it stops the site. Do not forward this port to the internet.

## Start it from a fresh copy
Needs Python 3.12.

```
pip install -r requirements.txt
python server.py
```

`start.bat` expects the Python environment on the original computer. `render.yaml` holds the Render hosting settings.

## Pages
- **Stocks:** Today, All stocks, Gainers, Losers, Most active, Heatmap, and a page for every stock
- **Stock tokens:** Tokenized stocks, On-chain stocks
- **Yours:** Watchlist, Portfolio, Price alerts, Compare, Converter. These are saved in each person's browser.

## How it works
- `market.py` gets stock data through `stocks_client.py` and shares one live price connection.
- `server.py` serves `static/` and the `/api/...` routes. `/api/health` shows whether data is fresh.
- `data/` holds the last saved lists so a restart is instant. It is safe to delete.

## Limits
- The data comes from web endpoints that are not an official API and can change. Check CoinMarketCap's terms before any public or commercial use.
- Price alerts only work while a StockBoard tab is open.
