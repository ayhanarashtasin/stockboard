"""Renew the stock list shipped with the app (seed/board.json.gz).

TradingView refuses this request from Render, so run it on your own PC, then commit and push:
  python update_seed.py
"""

import gzip
import json

import market as mk


def main() -> None:
    mk.BOARD.refresh()
    b = mk.BOARD
    data = json.dumps({"rows": b.rows, "updated": b.updated, "fx": b.fx}, separators=(",", ":")).encode("utf-8")
    mk.SEED_FILE.parent.mkdir(exist_ok=True)
    mk.SEED_FILE.write_bytes(gzip.compress(data, 9, mtime=0))
    print(f"Saved {len(b.rows)} stocks, {mk.SEED_FILE.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
