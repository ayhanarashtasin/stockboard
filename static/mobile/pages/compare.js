import {$, $$, esc, api, board, addRows, live, logo, icon, price, short, chg, toast} from '../lib.js';
import {defaultAppBar} from '../app.js';
import {make, LineSeries, local, rising} from '../chart.js';

const COLORS = ['#3861fb', '#16c784', '#f59e0b', '#ea3943', '#8b5cf6'];
const MAX = 5;

export default async function (main, _, signal) {
  document.title = 'Compare Stocks | StockBoard';
  defaultAppBar('Compare');
  const b = await board();
  const qs = new URLSearchParams(location.search).get('s') || 'NASDAQ:AAPL,NASDAQ:NVDA,NASDAQ:MSFT';
  const keys = [...new Set(qs.split(',').map(s => s.trim().toUpperCase()))];
  await addRows(b, keys.filter(k => k.includes(':')).slice(0, MAX));
  if (signal.aborted) return;

  let picks = keys
    .map(k => b.byTv.get(k) || b.bySym.get(k))
    .filter(Boolean)
    .slice(0, MAX);
  let rng = '1Y', ch = null, run = 0;

  main.innerHTML = `<div class="container" style="padding:10px 16px 24px">
    <div class="field">
      <div class="search-input-box" style="height:40px">
        ${icon('search')}
        <input id="cmp-add" list="cmp-dl" placeholder="Add stock to compare (e.g. TSLA, LSE:SHEL)" autocomplete="off">
        <datalist id="cmp-dl"></datalist>
      </div>
    </div>
    <div class="chips" id="cmp-chips"></div>
    <div class="seg" id="cmp-rng" style="margin-bottom:10px">
      ${['7D', '1M', '3M', '1Y', 'All'].map(x => `<button type="button" data-v="${x}" aria-pressed="${x === rng}">${x}</button>`).join('')}
    </div>
    <div class="chart-box" style="height:280px"><div id="cmp-cv" style="height:100%"></div></div>
    <div class="search-card" style="margin:12px 0 0" id="cmp-tb"></div>
  </div>`;

  const inp = $('#cmp-add', main), dl = $('#cmp-dl', main), cv = $('#cmp-cv', main);
  const label = r => `${r.sym} · ${r.name} (${r.ex})`;
  const byLabel = new Map();
  const match = q => {
    q = q.trim().toLowerCase();
    if (!q) return [];
    return b.rows.filter(r => r.sym.toLowerCase().startsWith(q) || r.name.toLowerCase().includes(q) || r.tv.toLowerCase() === q).slice(0, 12);
  };
  const tryAdd = val => {
    const r = byLabel.get(val) || match(val)[0];
    if (!r) return toast('Stock not found');
    if (picks.some(p => p.tv === r.tv)) return toast('Already added');
    if (picks.length >= MAX) return toast(`Up to ${MAX} stocks`);
    picks.push(r); inp.value = ''; draw();
  };
  inp.oninput = () => {
    if (byLabel.has(inp.value)) return tryAdd(inp.value);
    byLabel.clear();
    dl.innerHTML = match(inp.value).map(r => { const l = label(r); byLabel.set(l, r); return `<option value="${esc(l)}">`; }).join('');
  };
  inp.onkeydown = e => { if (e.key === 'Enter' && inp.value) { e.preventDefault(); tryAdd(inp.value); } };

  $$('#cmp-rng button', main).forEach(btn => btn.onclick = () => {
    rng = btn.dataset.v;
    $$('#cmp-rng button', main).forEach(x => x.setAttribute('aria-pressed', x === btn));
    draw();
  });

  const end = () => { ch?.end(); ch = null; };
  signal.addEventListener('abort', end);

  async function draw() {
    const mine = ++run;
    history.replaceState(null, '', '/compare?s=' + picks.map(r => encodeURIComponent(r.tv)).join(','));
    $('#cmp-chips', main).innerHTML = picks.map((r, i) => `
      <span class="chip"><i style="background:${COLORS[i]}"></i>${esc(r.sym)} <span id="cr${i}"></span>
      <button type="button" data-x="${esc(r.tv)}" aria-label="Remove">${icon('x')}</button></span>`).join('');
    $$('[data-x]', main).forEach(btn => btn.onclick = () => { picks = picks.filter(r => r.tv !== btn.dataset.x); draw(); });
    live(picks.map(r => r.tv));

    $('#cmp-tb', main).innerHTML = `
      <div class="search-card-head"><span>Stock</span><span style="text-align:right">Live Price</span><span style="text-align:right">Today / MCap</span></div>
      ${picks.map(r => `<a href="/stocks/${encodeURIComponent(r.tv)}" class="search-row">
        <div class="mkt-asset">${logo(r.logo, r.sym)}<div class="mkt-meta"><div class="mkt-sym">${esc(r.sym)} <span class="ex-chip">${esc(r.ex)}</span></div><div class="mkt-sub">${esc(r.name)}</div></div></div>
        <span class="mkt-price" data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</span>
        <div style="text-align:right">${chg(r.chg, `data-c="${esc(r.tv)}"`)}<div class="mute" style="font-size:11px">${short(r.mcap)}</div></div>
      </a>`).join('') || '<div class="msg">Add stocks above to compare performance.</div>'}`;

    if (!picks.length) { end(); cv.innerHTML = '<div class="msg">Add a stock to begin.</div>'; return; }
    const got = await Promise.all(picks.map(r => api(`stock/${encodeURIComponent(r.tv)}/chart?range=${rng}`, signal).then(d => d.bars || [], () => [])));
    if (mine !== run || signal.aborted) return;
    end(); cv.innerHTML = '';
    const have = got.filter(a => a.length >= 2);
    if (!have.length) { cv.innerHTML = '<div class="msg">No chart data available.</div>'; return; }
    const from = Math.max(...have.map(a => a[0][0]));
    const fine = rng === '7D' || rng === '1M';
    const at = fine ? local : t => t;
    ch = make(cv, {localization: {priceFormatter: v => (v > 0 ? '+' : '') + v.toFixed(1) + '%'}, timeScale: {timeVisible: fine, secondsVisible: false}}, 'USD');
    got.forEach((bars, i) => {
      const pts = bars.filter(x => x[0] >= from);
      const badge = $('#cr' + i, main);
      if (pts.length < 2 || !pts[0][4]) { if (badge) badge.textContent = '--'; return; }
      const z = pts[0][4];
      ch.c.addSeries(LineSeries, {color: COLORS[i], lineWidth: 2, priceLineVisible: false, title: picks[i].sym})
        .setData(rising(pts.map(x => ({time: at(x[0]), value: ((x[4] / z) - 1) * 100}))));
      if (badge) badge.innerHTML = chg(((pts[pts.length - 1][4] / z) - 1) * 100);
    });
    ch.c.timeScale().fitContent();
  }
  await draw();
}
