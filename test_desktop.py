"""Offline regression checks for the desktop-only board and chart options.

Run with python -m unittest test_desktop from the project directory.
"""

import unittest
from unittest.mock import Mock, patch

import market
import server
import tv_client


class DesktopDataTests(unittest.TestCase):
    def request(self, resource, **query):
        handler = Mock()
        handler._json.side_effect = lambda payload: payload
        return server.Handler._api(handler, [resource], query)

    def test_desktop_fields_are_opt_in(self):
        board = market.BoardStore()
        board.rows = [{"tv": "NASDAQ:AAPL", "price": 100, "shares": 120, "pe": 15}]
        with patch.object(market, "BOARD", board):
            before = self.request("board")
            desktop = self.request("board", view="desktop")
            after = self.request("board")
            self.assertEqual(before, after)
            self.assertEqual(after, self.request("board", view="mobile"))
        standard = before["rows"][0]
        expanded = desktop["rows"][0]
        self.assertEqual(set(standard), set(market.SLIM_KEYS))
        self.assertEqual(standard, {k: expanded[k] for k in standard})
        self.assertEqual(set(expanded) - set(standard), {
            "shares", "sharesVol", "pe", "eps", "divYield", "beta",
            "high52w", "low52w", "high", "low", "ath", "atl",
        })
        self.assertEqual(expanded["shares"], 120)
        self.assertEqual(expanded["pe"], 15)

    def test_weekly_sparklines_never_replace_the_default_cache(self):
        symbol = "NYSE:TEST"
        original = market.SparkStore()
        weekly = market.SparkStore(week=True)
        with patch.object(market, "SPARKS", original), \
             patch.object(market, "DESKTOP_SPARKS", weekly), \
             patch.object(tv_client, "fetch_sparklines") as fetch, \
             patch.object(market.threading, "Thread") as writer:
            fetch.side_effect = [{symbol: [1, 2]}, {symbol: [4, 5, 6]}]
            default = self.request("sparklines", s=symbol)
            self.assertEqual(default["items"][symbol], [1, 2])
            writer.assert_called_once()
            writer.reset_mock()
            for _ in range(2):
                result = self.request("sparklines", view="desktop", s=symbol)
                self.assertEqual(result["items"][symbol], [4, 5, 6])
                self.assertEqual(default, self.request("sparklines", s=symbol))
            writer.assert_not_called()
            self.assertEqual(fetch.call_count, 2)
            fetch.assert_called_with([symbol], week=True)

    def test_hourly_history_uses_elapsed_days_for_the_desktop(self):
        symbol = "TSE:7203"
        # A weekend and nights leave gaps between hourly exchange bars.
        hours = (0, 1, 29, 72, 99, 120, 168, 169)
        bars = [{"v": [hour * 3600, 0, 0, 0, hour + 10]} for hour in hours]
        with patch.object(tv_client, "TVWebSocket") as socket:
            ws = socket.return_value.__enter__.return_value

            def packets(**kwargs):
                series = ws.send_tv.call_args.args[1][0]
                return [{"m": "timescale_update", "p": [series, {"s1": {"s": bars}}]}]

            ws.recv_packets.side_effect = packets
            default = tv_client.fetch_sparklines([symbol])
            self.assertEqual(ws.send_tv.call_args.args[1][5], 28)
            self.assertEqual(default[symbol], [h + 10 for h in hours])
            # The provider may leave the most recent bar incomplete.
            bars.extend([{"v": []}, {"v": [288 * 3600, 0, 0, 0, None]}])
            weekly = tv_client.fetch_sparklines([symbol], week=True)
            self.assertEqual(ws.send_tv.call_args.args[1][5], 168)
            self.assertEqual(weekly[symbol], [h + 10 for h in hours if h > 1])


if __name__ == "__main__":
    unittest.main()
