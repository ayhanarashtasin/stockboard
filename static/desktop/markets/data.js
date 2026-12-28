import { api, toUsd } from '../core.js';

let latest, requested;
export async function summary() {
  if (latest && Date.now() - latest.at < 45000) return latest;
  requested ??= api('summary', AbortSignal.timeout(16000))
    .then((s) => {
      latest = { ...s, news: stockNews(s.news), at: Date.now() };
      return latest;
    })
    .finally(() => {
      requested = null;
    });
  return requested;
}

export const usd = (r) => toUsd(r.price, r.cur);
export const ratio = (r) => (r.mcap > 0 && r.vol != null ? (r.vol / r.mcap) * 100 : null);
export const position = (r) =>
  r.high52w > r.low52w && r.price != null && r.low52w != null
    ? Math.max(0, Math.min(100, ((r.price - r.low52w) * 100) / (r.high52w - r.low52w)))
    : null;
export const distance = (r, k) => (r[k] > 0 && r.price != null ? (r.price / r[k] - 1) * 100 : null);
export const topMovers = (rows) => rows.filter((r) => r.mcap >= 1e9 && r.vol >= 2e6 && r.chg != null);
export const trendScore = (r) =>
  r.vol > 0 && r.chg != null ? Math.abs(r.chg) * Math.sqrt(r.vol / 1e6) : null;
export const extended = (r) => r.status === 'pre_market' || r.status === 'post_market';
export const stockLabel = (r) =>
  (r.name || r.sym)
    .replace(/,?\s+(class [a-z]|common stock|ordinary shares)\.?$/i, '')
    .replace(/,?\s+(incorporated|corporation|corp|inc|ltd|limited|plc|co\.,? ltd|holdings,? inc)\.?$/i, '')
    .replace(/,?\s+co\.$/i, '') || r.sym;

// Render the market overview immediately, even if news or indices are slow.
export function overview(b) {
  let totalMcap = 0,
    totalVol = 0,
    previous = 0,
    up = 0,
    down = 0,
    flat = 0;
  for (const r of b.rows) {
    totalMcap += r.mcap || 0;
    totalVol += r.vol || 0;
    previous += (r.mcap || 0) / (r.chg > -100 && r.chg != null ? 1 + r.chg / 100 : 1);
    if (r.chg > 0) up++;
    else if (r.chg < 0) down++;
    else if (r.chg === 0) flat++;
  }
  const movers = topMovers(b.rows).sort((a, b) => b.chg - a.chg);
  return {
    totalMcap,
    totalMcapChg: previous ? 100 * (totalMcap / previous - 1) : null,
    totalVol,
    up,
    down,
    flat,
    breadth: Math.round((100 * up) / Math.max(1, up + down)),
    gainers: movers.filter((r) => r.chg > 0).slice(0, 10),
    losers: movers
      .filter((r) => r.chg < 0)
      .reverse()
      .slice(0, 10),
    active: b.rows
      .filter((r) => r.vol)
      .sort((a, b) => b.vol - a.vol)
      .slice(0, 10),
    trending: movers.sort((a, b) => trendScore(b) - trendScore(a)).slice(0, 10),
    stocks: b.rows.length,
    indices: [],
    news: [],
    updated: b.updated,
  };
}

export function groupStocks(rows, key) {
  const groups = new Map();
  for (const r of rows) {
    const name = r[key] || 'Other';
    if (!groups.has(name)) groups.set(name, { name, rows: [], mcap: 0, vol: 0, up: 0, down: 0, prev: 0 });
    const g = groups.get(name);
    g.rows.push(r);
    g.mcap += r.mcap || 0;
    g.vol += r.vol || 0;
    g.prev += (r.mcap || 0) / (r.chg > -100 && r.chg != null ? 1 + r.chg / 100 : 1);
    if (r.chg > 0) g.up++;
    else if (r.chg < 0) g.down++;
  }
  return [...groups.values()]
    .map((g) => ({ ...g, chg: g.prev > 0 ? 100 * (g.mcap / g.prev - 1) : null }))
    .sort((a, b) => b.mcap - a.mcap);
}

export const filterMetrics = [
  ['mcap', 'Market Cap', '$'],
  ['price', 'Price', '$'],
  ['chg', 'Price Change (1d)', '%'],
  ['vol', 'Daily Volume', '$'],
  ['pe', 'P/E Ratio', '×'],
  ['divYield', 'Dividend Yield', '%'],
  ['chg7d', 'Price Change (7d)', '%'],
];
export const baseSort = {
  top: ['rank', false],
  watchlist: ['rank', false],
  recent: ['recent', false],
  gainers: ['chg', true],
  losers: ['chg', false],
  active: ['vol', true],
  trending: ['trend', true],
  dividends: ['divYield', true],
  highs: ['highDistance', true],
  lows: ['lowDistance', false],
  extended: ['extChg', true],
};
export const getters = {
  price: usd,
  ratio,
  range: position,
  highDistance: (r) => distance(r, 'high52w'),
  lowDistance: (r) => distance(r, 'low52w'),
  trend: trendScore,
};
export const metric = (r, key) => (Object.hasOwn(getters, key) ? getters[key](r) : r[key]);
const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function rankRows(rows, tab, filters, key, desc, recent = []) {
  const text = (filters.q || '').trim().toLowerCase();
  const tests = [];
  for (const [id] of filterMetrics) {
    const lo = filters[id + 'Min'],
      hi = filters[id + 'Max'];
    if (lo != null && lo !== '')
      tests.push((r) => {
        const v = metric(r, id);
        return v != null && v >= +lo;
      });
    if (hi != null && hi !== '')
      tests.push((r) => {
        const v = metric(r, id);
        return v != null && v <= +hi;
      });
  }
  const filtered = rows.filter((r) => {
    if (!r) return false;
    if (filters.exchange && r.ex !== filters.exchange) return false;
    if (filters.sector && (r.sector || 'Other') !== filters.sector) return false;
    if (filters.region && r.isUs !== (filters.region === 'us')) return false;
    if (filters.session === 'extended' ? !extended(r) : filters.session && filters.session !== r.status)
      return false;
    if (filters.liquid && !(r.mcap >= 3e8 && r.vol >= 1e6)) return false;
    if (text && ![r.name, r.tv, r.sym].some((v) => v?.toLowerCase().includes(text))) return false;
    switch (tab) {
      case 'gainers':
        if (!(r.chg > 0)) return false;
        break;
      case 'losers':
        if (!(r.chg < 0)) return false;
        break;
      case 'trending':
        if (!(r.mcap >= 1e9 && r.vol >= 2e6) || r.chg == null) return false;
        break;
      case 'dividends':
        if (!(r.divYield > 0)) return false;
        break;
      case 'extended':
        if (!extended(r)) return false;
        break;
      case 'highs':
        if (!(r.high52w > 0 && r.high >= r.high52w * 0.99999)) return false;
        break;
      case 'lows':
        if (!(r.low52w > 0 && r.low != null && r.low <= r.low52w * 1.00001)) return false;
        break;
    }
    return tests.every((test) => test(r));
  });
  const value = key === 'recent' ? (r) => recent.indexOf(r.tv) : (r) => metric(r, key);
  return filtered
    .map((r) => [r, value(r)])
    .sort(([a, x], [b, y]) => {
      if (x == null || y == null) return (x == null) - (y == null);
      return (
        (desc ? -1 : 1) * (typeof x === 'string' ? compare.compare(x, y) : x - y) ||
        (a.rank || 1e9) - (b.rank || 1e9)
      );
    })
    .map(([r]) => r);
}
// The stock feed also includes articles about an issuer's crypto positions.
export function stockNews(items) {
  const excluded =
    /\b(?:crypto(?:currency|currencies)?|bitcoins?|ethereum|blockchain|altcoins?|stablecoins?|memecoins?|btc|eth|xrp|solana|dogecoin|defi|nfts?|tokeni[zs]ed)\b/i;
  const seen = new Set();
  return (items || []).filter((item) => {
    if (!item.title || excluded.test(item.title) || seen.has(item.title)) return false;
    seen.add(item.title);
    return true;
  });
}
