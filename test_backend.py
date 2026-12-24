"""Self-check for StockBoard TradingView real-stock backend."""

import market as mk
import tv_client as tv


def main() -> None:
    # 1. Unit-check extended-hours quote merging (pre-market, post-market, regular)
    st = {}
    t_pre = tv.merge_ws_quote(st, {
        "lp": 342.43, "lp_time": 1000, "ch": 0.89, "chp": 0.26, "prev_close_price": 341.54,
        "rtc": 344.10, "rtc_time": 2000, "rch": 1.67, "rchp": 0.49, "current_session": "pre_market",
    })
    assert t_pre and t_pre["p"] == 344.10 and t_pre["st"] == "pre_market" and t_pre["c"] == 0.49

    t_post = tv.merge_ws_quote({}, {
        "lp": 200.0, "lp_time": 1000, "ch": 4.0, "chp": 2.04, "prev_close_price": 196.0,
        "rtc": 202.0, "rtc_time": 2000, "rch": 2.0, "rchp": 1.0, "current_session": "post_market",
    })
    assert t_post and t_post["p"] == 202.0 and t_post["st"] == "post_market" and t_post["ec"] == 1.0

    t_reg = tv.merge_ws_quote({}, {
        "lp": 205.0, "lp_time": 3000, "ch": 5.0, "chp": 2.5, "prev_close_price": 200.0,
        "rtc": 201.0, "rtc_time": 2000, "rch": 1.0, "rchp": 0.5, "current_session": "market",
    })
    assert t_reg and t_reg["p"] == 205.0 and t_reg["st"] == "open"

    # 2. Live TradingView global + US board refresh
    mk.BOARD.refresh()
    rows = mk.BOARD.rows
    print("Board rows:", len(rows))
    assert len(rows) >= 2000, f"Expected >=2000 real stocks, got {len(rows)}"
    bad = [r for r in rows if r["ex"] in tv.BLOCKED_EXCHANGES]
    assert not bad, f"Blocked exchange leaked: {bad[:3]}"
    exs = sorted({r["ex"] for r in rows})
    non_us = [r for r in rows if not r["isUs"]]
    print("Real exchanges:", len(exs), exs[:18])
    print("US stocks:", len(rows) - len(non_us), "| Non-US global stocks:", len(non_us))
    assert len(non_us) >= 500, "Expected global non-US stocks"
    for r in rows[:5]:
        print(f"  #{r['rank']} {r['tv']:14} {r['cur']:3} live={r['price']} chg={r['chg']} reg={r['regPrice']} ext={r['extPrice']} st={r['status']}")

    # 3. Detail, extended-hours 1D chart, sparklines, news, summary
    d = mk.detail("NASDAQ:AAPL")["detail"]
    assert d["price"] > 0 and d["ex"] == "NASDAQ"
    ch = mk.chart("NASDAQ:AAPL", "1D")
    assert len(ch["bars"]) >= 10, f"Expected >=10 1D extended bars, got {len(ch['bars'])}"
    print("AAPL 1D extended bars:", len(ch["bars"]), "last:", ch["bars"][-1])

    sp = mk.SPARKS.get_many(["NASDAQ:AAPL", "NASDAQ:NVDA", "LSE:SHEL", "TSE:7203"])
    print("Sparklines:", {k: len(v) for k, v in sp.items()})
    assert len(sp.get("NASDAQ:AAPL", [])) >= 5

    s = mk.summary()
    assert len(s["indices"]) >= 4 and len(s["exchanges"]) >= 15
    print("Summary OK:", s["stocks"], "stocks |", len(s["indices"]), "indices |", len(s["news"]), "news |", len(s["exchanges"]), "exchanges")
    print("ALL BACKEND CHECKS PASSED!")


if __name__ == "__main__":
    main()
