import {
  $,
  api,
  board,
  esc,
  icon,
  logo,
  short,
  chg,
  indexPrice,
  stockUrl,
  watchlists,
  safeUrl,
  ago,
  live,
  loadSparklines,
  sparkSvg,
  seg,
  onSeg,
  table,
  download,
  failed,
} from '../lib.js';
import { overview, summary, groupStocks, stockLabel, stockNews } from './data.js';
import { marketNav, bindNav, exchangeMark, names, snapshotNote } from './ui.js';
import { count, stockPrice, stockChange, gauge, highlightsRows } from './highlights.js';

const link = (href, label) =>
  `<a class="card-heading" href="${href}">${esc(label)} ${icon('chev-right')}</a>`;
const dirUrl = (key, name) => `/?${key}=${encodeURIComponent(name)}`;
const daySplit = (
  g
) => `<div class="adv-decl" title="${g.up} advancing and ${g.down} declining"><span class="up">${count(g.up)}</span>
  <i style="--share:${(100 * g.up) / Math.max(1, g.up + g.down)}%"></i><span class="down">${count(g.down)}</span></div>`;

function directory(main, b, tab) {
  const sectors = tab === 'sectors',
    key = sectors ? 'sector' : 'exchange',
    label = sectors ? 'Sector' : 'Exchange';
  const groups = groupStocks(b.rows, sectors ? 'sector' : 'ex');
  const topGroup = groups[0];
  const positive = groups.filter((g) => g.chg > 0).length;
  main.innerHTML = `<div class="market directory">${marketNav(tab)}
    <header class="pagehead"><h1>${sectors ? 'Stock Sectors' : 'Stock Exchanges'} by Market Cap</h1>
    <p>${count(b.rows.length)} stocks across ${groups.length} ${names[tab].toLowerCase()}. Daily changes are weighted by market cap. ${snapshotNote(b)}</p></header>
    <div class="directory-cards">
      <a href="/" class="panel"><span>Total Market Cap</span><b>${short(groups.reduce((a, g) => a + g.mcap, 0))}</b></a>
      <a href="/active" class="panel"><span>Daily Volume</span><b>${short(groups.reduce((a, g) => a + g.vol, 0))}</b></a>
      ${topGroup ? `<a href="${dirUrl(key, topGroup.name)}" class="panel"><span>Largest ${label}</span><b>${esc(topGroup.name)}</b></a>` : ''}
      <a href="/gainers" class="panel"><span>Advancing ${names[tab]}</span><b><span class="up">${positive}</span> / ${groups.length}</b></a>
    </div>
    <div class="filters"><label class="directory-filter">${icon('search')}<input id="dir-q" aria-label="Search ${names[tab]}" placeholder="Search ${names[tab].toLowerCase()}"></label>
    <a class="btn end" href="/heatmap">${icon('heatmap')}Heatmap</a><button id="dir-down" class="btn">${icon('down')}Download CSV</button></div>
    <div id="group-table"></div></div>`;
  const grid = table($('#group-table', main), {
    rows: groups,
    caption: names[tab],
    sort: 'mcap',
    desc: true,
    empty: 'No matching ' + names[tab].toLowerCase() + '.',
    cols: [
      { label: '#', html: (_, i) => `<span class="mute">${i + 1}</span>` },
      {
        label,
        key: 'name',
        pin: true,
        val: (g) => g.name,
        html: (g) => `<a class="group-name" href="${dirUrl(key, g.name)}">
      ${sectors ? icon('tools') : exchangeMark(g.name)}${esc(g.name)}${icon('chev-right')}</a>`,
      },
      { label: '1d %', key: 'chg', num: true, val: (g) => g.chg, html: (g) => chg(g.chg) },
      { label: 'Market Cap', key: 'mcap', num: true, val: (g) => g.mcap, html: (g) => short(g.mcap) },
      { label: 'Volume (1d)', key: 'vol', num: true, val: (g) => g.vol, html: (g) => short(g.vol) },
      { label: 'Stocks', key: 'n', num: true, val: (g) => g.rows.length, html: (g) => count(g.rows.length) },
      {
        label: 'Advancing / Declining',
        key: 'up',
        num: true,
        val: (g) => g.up / Math.max(1, g.up + g.down),
        html: daySplit,
      },
      {
        label: 'Largest Stocks',
        num: true,
        html: (g) =>
          `<div class="top-companies">${g.rows
            .slice(0, 5)
            .map(
              (r) =>
                `<a href="${stockUrl(r)}" title="${esc(r.name)}" aria-label="${esc(r.name)}">${logo(r.logo, r.sym)}</a>`
            )
            .join('')}</div>`,
      },
    ],
  });
  $('#dir-q', main).oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    grid.set(
      groups.filter(
        (g) => g.name.toLowerCase().includes(q) || (!sectors && g.rows[0]?.exName?.toLowerCase().includes(q))
      )
    );
    $('#dir-down', main).disabled = !grid.rows.length;
  };
  $('#dir-down', main).onclick = () =>
    download(
      names[tab] + '.csv',
      [label, '1d %', 'Market Cap (USD)', 'Volume (USD)', 'Stocks', 'Advancing', 'Declining'],
      grid.rows.map((g) => [g.name, g.chg, g.mcap, g.vol, g.rows.length, g.up, g.down])
    );
}

const chartTabs = [
  ['overview', 'Overview'],
  ['indices', 'World Indices'],
  ['sectors', 'Sectors'],
  ['exchanges', 'Exchanges'],
  ['heatmap', 'Heatmap'],
  ['compare', 'Compare'],
];
const chartNav = (tab) => {
  const groups = [
    [
      'glance',
      'Markets',
      [
        ['overview', 'Market Overview'],
        ['indices', 'World Indices'],
        ['sectors', 'Stock Sectors'],
        ['exchanges', 'Stock Exchanges'],
        ['heatmap', 'Stock Heatmap'],
      ],
    ],
    [
      'line',
      'Indicators',
      [
        ['gainers', 'Top Gainers'],
        ['losers', 'Top Losers'],
        ['active', 'Most Active'],
        ['highs', '52-Week Highs'],
        ['lows', '52-Week Lows'],
        ['dividends', 'Dividend Yield'],
      ],
    ],
    [
      'tools',
      'Research',
      [
        ['compare', 'Compare Stocks'],
        ['watchlist', 'Watchlist'],
        ['news', 'Top News'],
      ],
    ],
  ];
  const a = ([k, v]) => `<a href="/${k}" ${tab === k ? 'aria-current="page"' : ''}>${v}</a>`;
  return `<nav class="dash-menu" aria-label="Stock dashboards">${groups.map(([ic, t, x]) => `<h3>${icon(ic)}${t}</h3><div>${x.map(a).join('')}</div>`).join('')}</nav>
    <div class="dash-content"><nav class="market-nav" aria-label="Market charts"><div class="tab-track">${chartTabs.map(a).join('')}</div></nav>`;
};

function levels(s) {
  return `<a class="panel gauge-panel" href="/gainers" title="Advancing stocks as a percentage of all moving stocks">
      <h2>Market Breadth ${icon('info')}</h2>${gauge(s.breadth)}</a>
    <div class="panel breadth-panel"><h2>Advancing Stocks</h2><strong>${count(s.up)} <small>/ ${count(s.stocks)}</small></strong>
    <div><a href="/gainers">Advancing</a><a href="/losers">Declining</a></div>${daySplit(s)}</div>
    <a class="panel market-totals" href="/"><h2>Stock Market Cap</h2>
      <div><strong>${short(s.totalMcap)}</strong> ${chg(s.totalMcapChg)}</div><p>Daily volume <b>${short(s.totalVol)}</b></p></a>`;
}

function stockStrip(main, rows, signal) {
  const strip = $('.stock-strip', main);
  strip.innerHTML = rows
    .map(
      (r) => `<a class="panel" href="${stockUrl(r)}" title="${esc(r.name)}">
    <b>${logo(r.logo, r.sym)}<span>${esc(stockLabel(r))}</span></b>
    <span>${stockPrice(r)}${stockChange(r)}</span><span data-small="${esc(r.tv)}">${sparkSvg([], r.chg7d)}</span></a>`
    )
    .join('');
  void loadSparklines(
    rows.map((r) => r.tv),
    (tv, pts) => {
      const el = $(`[data-small="${CSS.escape(tv)}"]`, strip);
      if (el) el.innerHTML = sparkSvg(pts, rows.find((r) => r.tv === tv)?.chg7d);
    },
    signal
  );
}

function leaderboard(s) {
  return `<div class="dash-leaders">${['gainers', 'losers', 'active']
    .map(
      (k) => `<section class="panel">
    <h2>${link('/' + k, names[k])}</h2>${highlightsRows(s[k])}</section>`
    )
    .join('')}</div>`;
}

const indexHref = (tv, range) => `/indices?symbol=${encodeURIComponent(tv)}&range=${range}`;
function indexTable(host, indices, symbol, range) {
  host.innerHTML = `<h2>${link('/indices', 'World Indices')}</h2><div class="tw"><table><thead><tr>
    <th>Name</th><th class="num">Price</th><th class="num">1d %</th><th class="num">Day Low</th><th class="num">Day High</th>
    </tr></thead><tbody>${indices
      .map(
        (r) => `<tr class="${symbol === r.tv ? 'selected' : ''}"><td>
      <a href="${indexHref(r.tv, range)}">${esc(r.name)} <small>${esc(r.sym)}</small></a></td>
      <td class="num">${indexPrice(r.price)}</td><td class="num">${chg(r.chg)}</td><td class="num">${indexPrice(r.low)}</td><td class="num">${indexPrice(r.high)}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
}

async function indexPanel(main, params, signal) {
  const host = $('.index-panel', main),
    indexRows = $('#index-rows', main);
  const [s, lib] = await Promise.all([summary(), import('../chart.js')]);
  if (signal.aborted) return;
  const { periods, local, rising, rangeBars, make, volume, baseline, candle } = lib;
  if (!s.indices.length) throw new Error('There are no index quotes available right now.');
  const selected = s.indices.find((r) => r.tv === params.get('symbol')) || s.indices[0];
  let range = periods.includes(params.get('range')) ? params.get('range') : '1M',
    type = 'line',
    ch,
    req;
  host.innerHTML = `<header><select id="index-select" aria-label="Choose index">
    ${s.indices.map((r) => `<option value="${esc(r.tv)}" ${r === selected ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
    ${seg(
      'view',
      [
        ['line', icon('line') + '<span class="sr">Line</span>'],
        ['candles', icon('candle') + '<span class="sr">Candles</span>'],
      ],
      type
    )}
    ${seg(
      'period',
      periods.map((p) => [p, p]),
      range
    )}</header>
    <div class="index-stats"><div>Index Level<strong>${indexPrice(selected.price)}</strong></div>
    <div>Day Change<strong>${chg(selected.chg)}</strong></div><div>Period Return<strong id="return">–</strong></div></div>
    <div class="dash-chart"><div class="tip"></div><div id="index-cv"></div></div>`;
  $('#index-select', host).onchange = async (e) => {
    const { go } = await import('../app.js');
    if (!signal.aborted) go(indexHref(e.target.value, range));
  };
  const cv = $('#index-cv', host),
    tip = $('.tip', host);
  signal.addEventListener(
    'abort',
    () => {
      req?.abort();
      ch?.end();
    },
    { once: true }
  );
  const draw = async () => {
    req?.abort();
    req = new AbortController();
    const requestSignal = req.signal;
    indexTable(indexRows, s.indices, selected.tv, range);
    ch?.end();
    ch = null;
    $('#return', host).textContent = '–';
    cv.innerHTML = '<div class="shine"></div>';
    tip.textContent = '';
    try {
      const { bars: data } = await api(
        `index/${encodeURIComponent(selected.tv)}/chart?range=${range}`,
        requestSignal
      );
      if (requestSignal.aborted) return;
      const bars = rangeBars(data, range);
      if (bars.length < 2) throw new Error('No data available for this period.');
      const daily = range === '1Y' || range === 'All',
        at = daily ? (t) => t : local;
      const base = range === '1D' && selected.chgAbs != null ? selected.price - selected.chgAbs : bars[0][4];
      const change = base > 0 ? (bars.at(-1)[4] / base - 1) * 100 : null;
      $('#return', host).innerHTML = chg(change);
      cv.replaceChildren();
      ch = make(cv, { localization: { priceFormatter: indexPrice }, timeScale: { timeVisible: !daily } });
      volume(ch.c, rising(bars.map((b) => ({ time: at(b[0]), value: b[5] || 0 }))));
      const series =
        type === 'line'
          ? baseline(ch.c, rising(bars.map((b) => ({ time: at(b[0]), value: b[4] }))), base)
          : candle(
              ch.c,
              rising(bars.map((b) => ({ time: at(b[0]), open: b[1], high: b[2], low: b[3], close: b[4] })))
            );
      ch.c.timeScale().fitContent();
      ch.c.subscribeCrosshairMove((e) => {
        const v = e.seriesData?.get(series);
        if (!v) {
          tip.textContent = '';
          return;
        }
        const date = new Date(e.time * 1000).toLocaleString('en-US', {
          timeZone: 'UTC',
          month: 'short',
          day: 'numeric',
          ...(daily ? { year: 'numeric' } : { hour: 'numeric', minute: '2-digit' }),
        });
        tip.textContent = `${date}  ·  ${indexPrice(v.value ?? v.close)}`;
      });
    } catch (e) {
      if (!requestSignal.aborted) failed(cv, e, draw);
    }
  };
  onSeg(host, 'view', (v) => {
    type = v;
    void draw();
  });
  onSeg(host, 'period', (v) => {
    range = v;
    void draw();
  });
  await draw();
}

function charts(main, b, tab, params, signal) {
  const s = overview(b),
    rows = b.rows.slice(0, 5);
  main.innerHTML = `<div class="dashboard">${chartNav(tab)}
    <header class="pagehead"><h1>${tab === 'indices' ? 'World Indices' : 'Stock Market Overview'}</h1>
    <p>Track ${count(s.stocks)} stocks, compare major indices and follow the day’s market movers. ${snapshotNote(s)}</p></header>
    <div class="stock-strip"></div><div class="dash-grid"><div class="dash-stats">${levels(s)}</div>
      <section class="panel index-panel"><div class="shine"></div></section></div>
    ${tab === 'overview' ? leaderboard(s) : ''}
    <section class="panel" id="index-rows"></section>${tab === 'indices' ? leaderboard(s) : ''}
    </div></div>`;
  const quoteList = [...rows, ...s.gainers.slice(0, 5), ...s.losers.slice(0, 5), ...s.active.slice(0, 5)];
  live(quoteList.map((r) => r.tv));
  stockStrip(main, rows, signal);
  const refreshIndex = () =>
    indexPanel(main, params, signal).catch((e) => {
      if (!signal.aborted) failed($('.index-panel', main), e, refreshIndex);
    });
  void refreshIndex();
}
function news(main, b, params, signal) {
  const watching = params.get('list') === 'watchlist';
  const s = overview(b);
  main.innerHTML = `<div class="market news-page">${marketNav('news')}<div class="news-grid">
    <section><header class="pagehead"><h1>Stock Market News</h1><div class="news-tools">
      <a class="btn" aria-pressed="${!watching}" href="/news">Latest</a>
      <a class="btn" aria-pressed="${watching}" href="/news?list=watchlist">${icon('star')} Watchlist</a>
      <input type="search" class="f" id="story-filter" placeholder="Search headlines" aria-label="Search headlines">
      <button class="iconbtn" id="reload-news" title="Refresh news" aria-label="Refresh news">${icon('reset')}</button>
    </div></header><div id="headlines" aria-live="polite"></div></section>
    <aside><section class="panel"><h2>${link('/trending', 'Trending Stocks')}</h2>${highlightsRows(s.trending)}</section>
    <section class="panel"><h2>${link('/active', 'Most Active')}</h2>${highlightsRows(s.active)}</section></aside>
  </div></div>`;
  const feed = $('#headlines', main),
    query = $('#story-filter', main),
    refresh = $('#reload-news', main);
  let articles = [];
  const draw = () => {
    const needle = query.value.trim().toLowerCase();
    const filtered = articles.filter((a) =>
      [a.title, a.source, ...(a.symbols || [])].join(' ').toLowerCase().includes(needle)
    );
    feed.innerHTML =
      filtered
        .map((a) => {
          const tickers = (a.symbols || [])
            .map((id) => b.byTv.get(id))
            .filter(Boolean)
            .slice(0, 4);
          const url = safeUrl(a.url);
          return `<article class="story">
        <div class="story-badge">${tickers[0] ? logo(tickers[0].logo, tickers[0].sym) : icon('news')}</div><div>
        <header>${esc(a.source)} <span title="${esc(new Date(a.time * 1000).toLocaleString())}">${ago(a.time)}</span></header>
        <h2>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)} ${icon('ext')}</a>` : esc(a.title)}</h2>
        <div class="story-symbols">${tickers.map((r) => `<a href="${stockUrl(r)}">${esc(r.sym)} ${stockChange(r)}</a>`).join('')}</div>
        </div></article>`;
        })
        .join('') ||
      `<div class="msg">${needle ? 'No matching headlines.' : watching ? 'No recent stories for the stocks on this list. <a href="/watchlist">View watchlist</a>' : 'No stock headlines are available right now.'}</div>`;
    live(
      [...s.trending, ...s.active]
        .slice(0, 20)
        .map((r) => r.tv)
        .concat(filtered.flatMap((r) => r.symbols || []).filter((tv) => b.byTv.has(tv)))
    );
  };
  async function fetchNews() {
    if (refresh.disabled || signal.aborted) return;
    refresh.disabled = true;
    if (!articles.length) feed.innerHTML = '<div class="msg">Loading headlines…</div>';
    try {
      let items = [];
      if (watching) {
        // Batch individual feed requests so a large list does not flood the server.
        const selected = watchlists.active().items;
        let loaded = 0;
        for (let start = 0; start < selected.length; start += 4) {
          const results = await Promise.allSettled(
            selected
              .slice(start, start + 4)
              .map((tv) => api('stock/' + encodeURIComponent(tv) + '/news', signal))
          );
          if (signal.aborted) return;
          for (const r of results)
            if (r.status === 'fulfilled') {
              items.push(...r.value.items);
              loaded++;
            }
          articles = stockNews(items.sort((a, b) => b.time - a.time));
          if (articles.length) draw();
        }
        if (selected.length && !loaded) throw new Error('The watchlist news feed is unavailable.');
      } else items = (await api('news', signal)).items;
      if (signal.aborted) return;
      articles = stockNews(items);
      draw();
    } catch (e) {
      if (!signal.aborted) failed(feed, e, fetchNews);
    } finally {
      refresh.disabled = false;
    }
  }
  query.oninput = draw;
  refresh.onclick = fetchNews;
  void fetchNews();
  const timer = setInterval(() => {
    if (!document.hidden) void fetchNews();
  }, 180000);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
  if (watching) document.addEventListener('watchlist', fetchNews, { signal });
}

export default async function dashboard(main, { tab }, signal) {
  document.title = names[tab] + ' | StockMarketCap';
  const b = await board();
  if (signal.aborted) return;
  const params = new URLSearchParams(location.search);
  if (tab === 'overview' || tab === 'indices') charts(main, b, tab, params, signal);
  else {
    if (tab === 'news') news(main, b, params, signal);
    else directory(main, b, tab);
    bindNav(main, signal);
  }
}
