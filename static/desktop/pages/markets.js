import {$, $$, esc, api, board, addRows, live, table, company, starBtn, statusIcon, STATUS, extTag, price, short, chg, dash, sparkSvg, loadSparklines, logo, watch, download} from '../lib.js';

const TABS = [['top', '/stocks', 'All stocks'], ['watchlist', '/watchlist', 'Watchlist'], ['gainers', '/gainers', 'Gainers'], ['losers', '/losers', 'Losers'], ['active', '/active', 'Most active']];
const COLORS = ['#7a2f63', '#1d8f80', '#c98a12', '#c2552e', '#5b6f9c', '#a89a85'];
const CAPS = {mega: [2e11, 1/0], large: [1e10, 2e11], mid: [2e9, 1e10], small: [3e8, 2e9], micro: [0, 3e8]};

function shareList(items, total) {
  if (!total) return [];
  const top = items.slice(0, 5).map(x => ({name: x.name, pct: 100 * x.mcap / total}));
  const rest = items.slice(5).reduce((s, x) => s + x.mcap, 0);
  if (rest > 0) top.push({name: 'Others', pct: 100 * rest / total});
  return top;
}

function donut(items) {
  let at = 0; const R = 40, C = 2 * Math.PI * R;
  return `<div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)" fill="none" stroke-width="22">${items.map((x, i) => { const len = x.pct / 100 * C, s = `<circle cx="60" cy="60" r="${R}" stroke="${COLORS[i]}" stroke-dasharray="${Math.max(0.5, len - 1.5)} ${C}" stroke-dashoffset="${-at}"/>`; at += len; return s; }).join('')}</g></svg><ul class="legend">${items.map((x, i) => `<li><i style="background:${COLORS[i]}"></i><span title="${esc(x.name)}">${esc(x.name)}</span><b>${x.pct.toFixed(1)}%</b></li>`).join('')}</ul></div>`;
}

const movers = l => l.slice(0, 5).map(r => `<a href="/stocks/${encodeURIComponent(r.tv)}">${logo(r.logo, r.sym)}<span>${esc(r.sym)}</span>${chg(r.chg)}</a>`).join('');

function cards(s) {
  const n = s.up + s.down + s.flat || 1;
  const exShares = shareList((s.exchanges || []).map(e => ({name: e.ex, mcap: e.mcap})), s.totalMcap);
  const secShares = shareList(s.sectors || [], s.totalMcap);
  return `<div class="cards">
  <section class="card"><h2>Global Stock Market</h2><div class="kv"><div>Market Cap<b>${short(s.totalMcap)}</b>${chg(s.totalMcapChg)}</div><div>Volume 24h<b>${short(s.totalVol)}</b></div></div>
  <div class="mute">All stocks today</div><div class="breadth"><i style="flex:${s.up / n}"></i><i style="flex:${s.flat / n}"></i><i style="flex:${s.down / n}"></i></div><div class="spread"><span class="up">${s.up.toLocaleString('en-US')} up</span><span class="mute">${s.flat} flat</span><span class="down">${s.down.toLocaleString('en-US')} down</span></div></section>
  <section class="card"><h2>Top Exchanges</h2>${donut(exShares)}</section>
  <section class="card"><h2>Top Sectors</h2>${donut(secShares)}</section>
  <section class="card movers"><h2 title="Companies worth over $1B with at least $2M traded">Biggest Moves Today</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 22px"><div>${movers(s.gainers || [])}</div><div>${movers(s.losers || [])}</div></div></section></div>`;
}

export default async function (main, {tab}, signal) {
  document.title = `${tab === 'top' ? 'Stock Prices and Market Cap' : TABS.find(t => t[0] === tab)?.[2] || 'Stocks'} | StockBoard`;
  let [b, s] = await Promise.all([board(), tab === 'top' ? api('summary', signal) : null]);
  if (tab === 'watchlist') await addRows(b, watch.get());
  if (signal.aborted) return;
  const exchanges = [...new Set(b.rows.map(r => r.ex).filter(Boolean))].sort();
  const isMovers = tab === 'gainers' || tab === 'losers';
  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>Stocks</h1></div><nav class="tabs" aria-label="Stock lists">${TABS.map(([k, h, l]) => `<a href="${h}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav><div id="cards">${s ? cards(s) : ''}</div>
  <form class="filters"><input class="f" type="search" name="q" placeholder="Filter by name or ticker" aria-label="Filter by name or ticker">
  <select class="f" name="ex" aria-label="Exchange"><option value="">All exchanges</option><option value="__US">US (NASDAQ, NYSE, AMEX)</option><option value="__GL">Global (Non-US)</option>${exchanges.map(x => `<option>${esc(x)}</option>`).join('')}</select>
  <select class="f" name="cap" aria-label="Company size"><option value="">Any size</option><option value="mega">Over $200B</option><option value="large">$10B to $200B</option><option value="mid">$2B to $10B</option><option value="small">$300M to $2B</option><option value="micro">Under $300M</option></select>
  <select class="f" name="mv" aria-label="Change today"><option value="">Any change</option><option value="u5">Up over 5%</option><option value="u">Up</option><option value="d">Down</option><option value="d5">Down over 5%</option></select>
  <label class="check" title="Show stocks with active pre-market or after-hours trades"><input type="checkbox" name="ext"> Extended hours</label>${isMovers ? '<label class="check" title="Hides companies under $300M or with less than $1M traded"><input type="checkbox" name="liq" checked> Hide thinly traded</label>' : ''}
  <button type="reset" class="btn">Clear</button><button type="button" class="btn end" id="csv"><svg class="i"><use href="/desktop/icons.svg#down"/></svg>Download CSV</button></form><div id="list"></div></div>`;

  const form = $('form', main);
  form.onsubmit = e => e.preventDefault();
  const filtered = () => {
    const f = Object.fromEntries(new FormData(form)), t = (f.q || '').trim().toLowerCase(), w = tab === 'watchlist' ? new Set(watch.get()) : null, cap = CAPS[f.cap];
    return (w ? [...b.byTv.values()] : b.rows).filter(r =>
      (!w || w.has(r.tv))
      && (!t || r.name?.toLowerCase().includes(t) || r.sym?.toLowerCase().includes(t) || r.tv?.toLowerCase().includes(t))
      && (!f.ex || (f.ex === '__US' ? r.isUs : f.ex === '__GL' ? !r.isUs : r.ex === f.ex))
      && (!cap || (r.mcap != null && r.mcap >= cap[0] && r.mcap < cap[1]))
      && (!f.mv || (r.chg != null && {u: r.chg > 0, d: r.chg < 0, u5: r.chg > 5, d5: r.chg < -5}[f.mv]))
      && (!f.ext || r.status === 'pre_market' || r.status === 'post_market')
      && (!f.liq || ((r.mcap || 0) >= 3e8 && (r.vol || 0) >= 1e6))
      && (tab !== 'gainers' || r.chg > 0)
      && (tab !== 'losers' || r.chg < 0)
    );
  };
  const vol = (usd, p) => usd == null ? dash : `${short(usd)}${p ? `<br><span class="mute" style="font-size:12px">${short(usd / p, '')}</span>` : ''}`;
  const cols = [
    {label: '<span class="sr">Watch</span>', html: starBtn},
    {key: 'rank', label: '#', val: r => r.rank, html: r => `<span class="mute">${r.rank ?? '--'}</span>`},
    {key: 'name', label: 'Name', pin: true, val: r => r.name, html: r => company(r)},
    {key: 'ex', label: 'Exchange', val: r => r.ex, html: r => `<span class="mute">${esc(r.ex)}</span>`},
    {key: 'price', label: 'Live Price', num: true, tip: 'Latest live price (pre-market & after-hours enabled by default)', val: r => r.price, html: r => `<span class="pricebox" title="${esc(STATUS[r.status] || '')}">${statusIcon(r.status)}<b data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</b>${extTag(r.status)}</span>`},
    {key: 'chg', label: 'Change %', num: true, tip: 'Live change including pre-market / after-hours', val: r => r.chg, html: r => chg(r.chg, `data-c="${esc(r.tv)}"`)},
    {key: 'chg1h', label: '1h %', num: true, val: r => r.chg1h, html: r => chg(r.chg1h)},
    {key: 'chg7d', label: '7d %', num: true, val: r => r.chg7d, html: r => chg(r.chg7d)},
    {key: 'mcap', label: 'Market Cap', num: true, val: r => r.mcap, html: r => short(r.mcap)},
    {key: 'vol', label: 'Volume 24h', num: true, tip: 'Value traded in USD, with shares below', val: r => r.vol, html: r => vol(r.vol, r.price)},
    {label: 'Last 7 Days', num: true, html: r => `<span data-spark="${esc(r.tv)}">${sparkSvg(null, r.chg7d ?? r.chg)}</span>`},
  ];
  const start = {top: ['rank', false], watchlist: ['rank', false], gainers: ['chg', true], losers: ['chg', false], active: ['vol', true]}[tab] || ['rank', false];
  const t = table($('#list', main), {
    cols, rows: filtered(), caption: 'Stocks', sort: start[0], desc: start[1],
    onPage: part => {
      const syms = part.map(r => r.tv);
      live(syms);
      loadSparklines(syms, (tvSym, pts) => {
        if (signal.aborted || !pts?.length) return;
        const slot = $(`[data-spark="${CSS.escape(tvSym)}"]`, main);
        const row = b.byTv.get(tvSym);
        if (slot && row) slot.innerHTML = sparkSvg(pts, row.chg7d ?? row.chg);
      });
    },
    empty: tab === 'watchlist' && !watch.get().length ? 'Your watchlist is empty. Select the star beside any stock to add it. It is saved in this browser.' : 'No stock matches these filters.',
  });
  form.oninput = () => t.set(filtered());
  form.onreset = () => setTimeout(() => t.set(filtered()));
  $('#csv', main).onclick = () => download(`stocks-${new Date().toISOString().slice(0, 10)}.csv`, ['Rank', 'Symbol', 'Name', 'Exchange', 'Currency', 'Live Price', 'Session', 'Change %', '1h %', '7d %', 'Market Cap (USD)', 'Volume 24h (USD)'], t.rows.map(r => [r.rank, r.sym, r.name, r.ex, r.cur, r.price, r.status, r.chg, r.chg1h, r.chg7d, r.mcap, r.vol]));
  if (tab === 'watchlist') document.addEventListener('watchlist', async () => { await addRows(b, watch.get()); if (!signal.aborted) t.set(filtered(), true); }, {signal});
  const again = async () => { if (document.hidden) return; try { const next = await board(true); if (tab === 'watchlist') await addRows(next, watch.get()); if (signal.aborted) return; b = next; if (tab === 'top') { $('#cards', main).innerHTML = cards(await api('summary', signal)); } t.set(filtered(), true); } catch {} };
  const timer = setInterval(again, b.complete ? 120000 : 4000);
  signal.addEventListener('abort', () => clearInterval(timer));
}
