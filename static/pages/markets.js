import {$, $$, esc, api, board, live, table, company, starBtn, statusIcon, STATUS, price, short, chg, dash, spark, logo, watch, download} from '../lib.js';

const TABS = [['top', '/stocks', 'All stocks'], ['watchlist', '/watchlist', 'Watchlist'], ['gainers', '/gainers', 'Gainers'], ['losers', '/losers', 'Losers'], ['active', '/active', 'Most active']];
const COLORS = ['#7a2f63', '#1d8f80', '#c98a12', '#c2552e', '#5b6f9c', '#a89a85'];
const CAPS = {mega: [2e11, 1/0], large: [1e10, 2e11], mid: [2e9, 1e10], small: [3e8, 2e9], micro: [0, 3e8]};

function donut(items) {
  let at = 0; const R = 40, C = 2 * Math.PI * R;
  return `<div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)" fill="none" stroke-width="22">${items.map((x, i) => { const len = x.pct / 100 * C, s = `<circle cx="60" cy="60" r="${R}" stroke="${COLORS[i]}" stroke-dasharray="${Math.max(0.5, len - 1.5)} ${C}" stroke-dashoffset="${-at}"/>`; at += len; return s; }).join('')}</g></svg><ul class="legend">${items.map((x, i) => `<li><i style="background:${COLORS[i]}"></i><span title="${esc(x.name)}">${esc(x.name.replace(/ \(BEP20\)/, ''))}</span><b>${x.pct.toFixed(2)}%</b></li>`).join('')}</ul></div>`;
}
const movers = l => l.map(r => `<a href="/stocks/${encodeURIComponent(r.slug)}">${logo('rwa', r.id, r.sym)}<span>${esc(r.sym)}</span>${chg(r.chg)}</a>`).join('');
function cards(s) {
  const n = s.up + s.down + s.flat || 1;
  return `<div class="cards"><section class="card"><h2>Tokenized Stock Market</h2><div class="kv"><div>Market Cap<b>${short(s.tokenMcap)}</b>${chg(s.tokenMcapChg)}</div><div>Volume 24h<b>${short(s.tokenVol)}</b>${chg(s.tokenVolChg)}</div></div>
  <div class="mute">All stocks today</div><div class="breadth"><i style="flex:${s.up / n}"></i><i style="flex:${s.flat / n}"></i><i style="flex:${s.down / n}"></i></div><div class="spread"><span class="up">${s.up.toLocaleString('en-US')} up</span><span class="mute">${s.flat} flat</span><span class="down">${s.down.toLocaleString('en-US')} down</span></div></section>
  <section class="card"><h2>Top Issuers</h2>${donut(s.issuers)}</section><section class="card"><h2>Top Networks</h2>${donut(s.chains)}</section>
  <section class="card movers"><h2 title="Companies worth over $2B with at least $5M traded">Biggest Moves Today</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 22px"><div>${movers(s.gainers)}</div><div>${movers(s.losers)}</div></div></section></div>`;
}

export default async function (main, {tab}, signal) {
  document.title = `${tab === 'top' ? 'Stock Prices and Market Cap' : TABS.find(t => t[0] === tab)[2]} | StockBoard`;
  let [b, s] = await Promise.all([board(), tab === 'top' ? api('summary', signal) : null]); if (signal.aborted) return;
  const exchanges = [...new Set(b.rows.map(r => r.ex).filter(Boolean))].sort();
  const movers = tab === 'gainers' || tab === 'losers';
  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>Stocks</h1></div><nav class="tabs" aria-label="Stock lists">${TABS.map(([k, h, l]) => `<a href="${h}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav><div id="cards">${s ? cards(s) : ''}</div>
  <form class="filters"><input class="f" type="search" name="q" placeholder="Filter by name or ticker" aria-label="Filter by name or ticker">
  <select class="f" name="ex" aria-label="Exchange"><option value="">All exchanges</option>${exchanges.map(x => `<option>${esc(x)}</option>`).join('')}<option value="-">Not listed in the data</option></select>
  <select class="f" name="cap" aria-label="Company size"><option value="">Any size</option><option value="mega">Over $200B</option><option value="large">$10B to $200B</option><option value="mid">$2B to $10B</option><option value="small">$300M to $2B</option><option value="micro">Under $300M</option></select>
  <select class="f" name="mv" aria-label="Change today"><option value="">Any change</option><option value="u5">Up over 5%</option><option value="u">Up</option><option value="d">Down</option><option value="d5">Down over 5%</option></select>
  <label class="check"><input type="checkbox" name="tok"> Has tokens</label>${movers ? '<label class="check" title="Hides companies under $300M or with less than $1M traded"><input type="checkbox" name="liq" checked> Hide thinly traded</label>' : ''}
  <button type="reset" class="btn">Clear</button><button type="button" class="btn end" id="csv">${`<svg class="i"><use href="/icons.svg#down"/></svg>`}Download CSV</button></form><div id="list"></div></div>`;
  const form = $('form', main);
  form.onsubmit = e => e.preventDefault();
  const filtered = () => {
    const f = Object.fromEntries(new FormData(form)), t = (f.q || '').trim().toLowerCase(), w = tab === 'watchlist' ? new Set(watch.get()) : null, cap = CAPS[f.cap];
    return b.rows.filter(r => (!w || w.has(r.slug)) && (!t || r.name?.toLowerCase().includes(t) || r.sym?.toLowerCase().includes(t)) && (!f.ex || (f.ex === '-' ? !r.ex : r.ex === f.ex))
      && (!cap || (r.mcap != null && r.mcap >= cap[0] && r.mcap < cap[1])) && (!f.mv || (r.chg != null && {u: r.chg > 0, d: r.chg < 0, u5: r.chg > 5, d5: r.chg < -5}[f.mv])) && (!f.tok || r.tokens > 0)
      && (!f.liq || ((r.mcap || 0) >= 3e8 && (r.vol || 0) >= 1e6)) && (tab !== 'gainers' || r.chg > 0) && (tab !== 'losers' || r.chg < 0));
  };
  const vol = (usd, p) => usd == null ? dash : `${short(usd)}${p ? `<br><span class="mute" style="font-size:12px">${short(usd / p, '')}</span>` : ''}`;
  const cols = [
    {label: '<span class="sr">Watch</span>', html: starBtn},
    {key: 'rank', label: '#', val: r => r.rank, html: r => `<span class="mute">${r.rank ?? '--'}</span>`},
    {key: 'name', label: 'Name', pin: true, val: r => r.name, html: r => company(r)},
    {key: 'price', label: 'Price / Avg. Token Price', num: true, tip: 'Stock price, then the average price of its tokens', val: r => r.price, html: r => `<span class="pricebox" title="${esc(STATUS[r.status] || '')}">${statusIcon(r.status)}<b data-p="${r.iid}" data-v="${r.price ?? ''}">${price(r.price)}</b>${r.tprice ? `<s>/</s><b>${price(r.tprice)}</b>` : ''}</span>`},
    {key: 'chg', label: 'Change %', num: true, tip: 'Change since the last close', val: r => r.chg, html: r => chg(r.chg, `data-c="${r.iid}"`)},
    {key: 'chg7d', label: '7d %', num: true, val: r => r.chg7d, html: r => chg(r.chg7d)},
    {key: 'mcap', label: 'Market Cap', num: true, val: r => r.mcap, html: r => `<span data-m="${r.iid}">${short(r.mcap)}</span>`},
    {key: 'vol', label: 'Volume', num: true, tip: 'Value traded in 24 hours, with shares below', val: r => r.vol, html: r => vol(r.vol, r.price)},
    {key: 'tmcap', label: 'Token MCap', num: true, val: r => r.tmcap, html: r => r.tmcap == null ? dash : short(r.tmcap)},
    {key: 'tvol', label: 'Token Vol', num: true, val: r => r.tvol, html: r => vol(r.tvol, r.tprice)},
    {label: 'Last 7 Days', num: true, html: spark},
  ];
  const start = {top: ['rank', false], watchlist: ['rank', false], gainers: ['chg', true], losers: ['chg', false], active: ['vol', true]}[tab];
  const t = table($('#list', main), {cols, rows: filtered(), caption: 'Stocks', sort: start[0], desc: start[1], onPage: p => live(p.map(r => r.iid)),
    empty: tab === 'watchlist' && !watch.get().length ? 'Your watchlist is empty. Select the star beside any stock to add it. It is saved in this browser.' : 'No stock matches these filters.'});
  form.oninput = () => t.set(filtered()); form.onreset = () => setTimeout(() => t.set(filtered()));
  $('#csv', main).onclick = () => download(`stocks-${new Date().toISOString().slice(0, 10)}.csv`, ['Rank', 'Name', 'Ticker', 'Exchange', 'Price', 'Change %', '7d %', 'Market cap', 'Volume 24h', 'Token price', 'Token market cap', 'Token volume 24h'], t.rows.map(r => [r.rank, r.name, r.sym, r.ex, r.price, r.chg, r.chg7d, r.mcap, r.vol, r.tprice, r.tmcap, r.tvol]));
  document.addEventListener('watchlist', () => tab === 'watchlist' && t.set(filtered(), true), {signal});
  const again = async () => { if (document.hidden) return; try { b = await board(true); if (signal.aborted) return; if (tab === 'top') { const c = cards(await api('summary', signal)); $('#cards', main).innerHTML = c; } t.set(filtered(), true); } catch {} };
  const timer = setInterval(again, b.complete ? 120000 : 4000); signal.addEventListener('abort', () => clearInterval(timer));
}
