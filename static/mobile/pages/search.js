import {$, $$, esc, api, board, live, logo, icon, price, chgPill, sessTag} from '../lib.js';
import {setAppBar} from '../app.js';
import {swipeRow, settled} from '../swipe.js';

const CATS = [
  ['trending', 'Trending'],
  ['gainers', 'Top Gainers'],
  ['losers', 'Top Losers'],
  ['active', 'Most Active'],
  ['global', 'Global'],
];

function rowHtml(r) {
  return swipeRow(r, `<a href="/stocks/${encodeURIComponent(r.tv)}" class="search-row">
    <div class="mkt-asset">
      ${logo(r.logo, r.sym)}
      <div class="mkt-meta">
        <div class="mkt-sym-line">
          <span class="mkt-sym">${esc(r.sym)}</span>
          ${sessTag(r.status)}
        </div>
        <div class="mkt-sub">${esc(r.ex)} · ${esc(r.name)}</div>
      </div>
    </div>
    <span class="mkt-price" data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</span>
    <span style="text-align:right">${chgPill(r.chg, 'soft', `data-c="${esc(r.tv)}" data-pill="soft"`)}</span>
  </a>`);
}

export default async function (main, _, signal) {
  document.title = 'Search Stocks | StockBoard';
  // Hide standard header on Search tab — exact CMC Search layout puts rounded search bar right at top!
  setAppBar(`
    <div class="search-input-box" style="flex:1;height:40px">
      ${icon('search')}
      <input id="sq" type="search" placeholder="Search real stocks or exchanges..." autocomplete="off" autofocus>
      <button type="button" id="sq-clr" hidden aria-label="Clear">${icon('x')}</button>
    </div>
  `);

  const b = await board();
  if (signal.aborted) return;

  let cat = 'trending';
  const input = $('#sq'), clr = $('#sq-clr');

  main.innerHTML = `<div class="container" id="s-body"></div>`;
  const body = $('#s-body', main);

  const pickCategory = () => {
    const liquid = b.rows.filter(r => (r.mcap || 0) >= 1e9 && (r.vol || 0) >= 2e6);
    if (cat === 'gainers') return [...liquid].filter(r => r.chg > 0).sort((a, c) => c.chg - a.chg).slice(0, 25);
    if (cat === 'losers') return [...liquid].filter(r => r.chg < 0).sort((a, c) => a.chg - c.chg).slice(0, 25);
    if (cat === 'active') return [...b.rows].sort((a, c) => (c.vol || 0) - (a.vol || 0)).slice(0, 25);
    if (cat === 'global') return b.rows.filter(r => !r.isUs).slice(0, 25);
    // Trending = highest traded large-cap stocks
    return [...liquid].sort((a, c) => (c.vol || 0) - (a.vol || 0)).slice(0, 25);
  };

  const renderPopular = () => {
    const rows = pickCategory();
    body.innerHTML = `
      <div style="padding:12px 16px 6px;font-size:17px;font-weight:700">Popular Stocks</div>
      <div class="pill-bar">
        ${CATS.map(([k, l]) => `<button type="button" class="pill ${k === cat ? 'active' : ''}" data-cat="${k}">${l}</button>`).join('')}
      </div>
      <div class="search-card">
        <div class="search-card-head"><span>Stock</span><span style="text-align:right">Live Price</span><span style="text-align:right">Change</span></div>
        ${rows.map(rowHtml).join('')}
      </div>
    `;
    $$('[data-cat]', body).forEach(btn => btn.onclick = () => { cat = btn.dataset.cat; renderPopular(); });
    live(rows.map(r => r.tv));
  };

  let timer = null, reqId = 0;
  const runSearch = async () => {
    const q = input.value.trim();
    clr.hidden = !q;
    if (!q) return renderPopular();

    const ql = q.toLowerCase();
    const score = r => {
      const s = r.sym.toLowerCase(), n = r.name.toLowerCase(), e = r.ex.toLowerCase();
      return s === ql || r.tv.toLowerCase() === ql ? 0
        : s.startsWith(ql) ? 1
        : n.startsWith(ql) ? 2
        : n.includes(' ' + ql) ? 3
        : n.includes(ql) || s.includes(ql) || e === ql ? 4 : 9;
    };
    const localHits = b.rows
      .map(r => [score(r), r])
      .filter(x => x[0] < 9)
      .sort((a, c) => a[0] - c[0] || (a[1].rank || 1e9) - (c[1].rank || 1e9))
      .slice(0, 25)
      .map(x => x[1]);

    const paintResults = (rows, label) => {
      body.innerHTML = rows.length ? `
        <div style="padding:10px 16px 4px;font-size:12.5px;font-weight:600" class="mute">${label}</div>
        <div class="search-card">
          <div class="search-card-head"><span>Stock</span><span style="text-align:right">Live Price</span><span style="text-align:right">Change</span></div>
          ${rows.map(rowHtml).join('')}
        </div>
      ` : `<div class="msg"><h2>No stocks found</h2><p>No real stock matches “${esc(q)}”.</p></div>`;
      live(rows.map(r => r.tv));
    };

    paintResults(localHits, `${localHits.length} matches`);

    // If few local hits, query TradingView's full 47k global real-stock directory!
    if (localHits.length < 8 && q.length >= 2) {
      const mine = ++reqId;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const {rows = []} = await api('search?q=' + encodeURIComponent(q), signal);
          await settled();
          if (mine !== reqId || signal.aborted || input.value.trim() !== q) return;
          if (rows.length > localHits.length) paintResults(rows, `${rows.length} matches across global exchanges`);
        } catch {}
      }, 260);
    }
  };

  input.oninput = runSearch;
  clr.onclick = () => { input.value = ''; input.focus(); runSearch(); };
  renderPopular();
}
