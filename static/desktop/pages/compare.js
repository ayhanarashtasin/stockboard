import {$, esc, api, board, addRows, live, logo, icon, price, short, chg, seg, onSeg, table, toast} from '../lib.js';
import {make, LineSeries, local, rising} from '../chart.js';

const COLORS = ['#7a2f63', '#c98a12', '#1d8f80', '#5b6f9c', '#c2552e'], MAX = 5;

export default async function (main, _, signal) {
  document.title = 'Compare | StockBoard';
  const b = await board(), keys = [...new Set((new URLSearchParams(location.search).get('s') ?? 'NASDAQ:NVDA,NASDAQ:AAPL,NASDAQ:MSFT').toUpperCase().split(','))];
  await addRows(b, keys.filter(k => k.includes(':')).slice(0, MAX)); if (signal.aborted) return;
  const all = [...b.byTv.values()].map(r => ({key: r.tv, name: r.name, sym: r.sym, ex: r.ex, cur: r.cur, price: r.price, chg: r.chg, d7: r.chg7d, mcap: r.mcap, vol: r.vol, pic: logo(r.logo, r.sym), href: '/stocks/' + encodeURIComponent(r.tv)}));
  const byKey = new Map(all.map(r => [r.key, r])), bySym = new Map();
  for (const r of all) if (!bySym.has(r.sym)) bySym.set(r.sym, r);
  const label = r => `${r.sym} - ${r.name} (${r.ex})`, byLabel = new Map(all.map(r => [label(r), r]));
  let picks = keys.map(s => byKey.get(s) || bySym.get(s)).filter(Boolean).slice(0, MAX), rng = '1Y', ch = null, run = 0;

  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>Compare</h1><p>See how up to ${MAX} real stocks moved over the same period. Every line starts at 0%.</p></div><div class="filters"><input class="f" id="add" list="all" placeholder="Add a stock" aria-label="Add a stock" autocomplete="off" style="width:260px"><datalist id="all"></datalist><div class="end">${seg('rng', ['7D', '1M', '3M', '1Y', 'All'].map(x => [x, x]), rng)}</div></div><div class="chips"></div><div class="chart" id="cv"></div><br><div id="tb"></div></div>`;
  const add = $('#add', main), dl = $('#all', main), cv = $('#cv', main);
  const match = q => { q = q.trim().toLowerCase(); const s = r => r.sym.toLowerCase() === q ? 0 : r.sym.toLowerCase().startsWith(q) ? 1 : r.name.toLowerCase().includes(q) ? 2 : 9; return q ? all.map(r => [s(r), r]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0]).slice(0, 12).map(x => x[1]) : []; };
  const tryAdd = v => { const r = byLabel.get(v) || match(v)[0]; if (!r) return toast('Nothing matches that'); if (picks.includes(r)) return toast('Already in the chart'); if (picks.length >= MAX) return toast(`You can compare up to ${MAX}`); picks.push(r); add.value = ''; dl.innerHTML = ''; draw(); };
  add.oninput = () => { if (byLabel.has(add.value)) return tryAdd(add.value); dl.innerHTML = match(add.value).map(r => `<option value="${esc(label(r))}">`).join(''); };
  add.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && add.value) { e.preventDefault(); tryAdd(add.value); } };
  $('.chips', main).onclick = e => { const x = e.target.closest('[data-x]'); if (x) { picks = picks.filter(r => r.key !== x.dataset.x); draw(); } };
  onSeg(main, 'rng', v => { rng = v; draw(); });
  const end = () => { ch?.end(); ch = null; };
  signal.addEventListener('abort', end);

  async function draw() {
    const mine = ++run;
    history.replaceState(null, '', '/compare?s=' + picks.map(r => encodeURIComponent(r.key)).join(','));
    $('.chips', main).innerHTML = picks.map((r, i) => `<span class="chip"><i style="background:${COLORS[i]}"></i>${esc(r.sym)} <span id="r${i}"></span><button type="button" data-x="${esc(r.key)}" aria-label="Remove ${esc(r.name)}">${icon('x')}</button></span>`).join('');
    live(picks.map(r => r.key));
    table($('#tb', main), {caption: 'Side by side', rows: picks, empty: 'Add something to begin.', cols: [
      {label: 'Name', pin: true, html: r => `<a class="co" href="${r.href}">${r.pic}<span>${esc(r.name)}</span><small>${esc(r.sym)}</small></a>`},
      {label: 'Exchange', html: r => `<span class="mute">${esc(r.ex)}</span>`},
      {label: 'Live Price', num: true, html: r => `<b data-p="${esc(r.key)}" data-v="${r.price}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</b>`},
      {label: 'Today', num: true, html: r => chg(r.chg, `data-c="${esc(r.key)}"`)},
      {label: '7d', num: true, html: r => chg(r.d7)},
      {label: 'Market value', num: true, html: r => short(r.mcap)},
      {label: 'Traded, 24h', num: true, html: r => short(r.vol)},
    ]});
    if (!picks.length) { end(); cv.innerHTML = '<div class="msg">Add a stock to begin.</div>'; return; }
    const got = await Promise.all(picks.map(r => api(`stock/${encodeURIComponent(r.key)}/chart?range=${rng}`, signal).then(d => d.bars || [], () => [])));
    if (mine !== run || signal.aborted) return;
    end(); cv.innerHTML = '';
    const have = got.filter(p => p.length >= 2);
    if (!have.length) { cv.innerHTML = '<div class="msg">No chart data came back. Try another period.</div>'; return; }
    const from = Math.max(...have.map(p => p[0][0])), fine = rng === '7D' || rng === '1M', at = fine ? local : t => t;
    ch = make(cv, {localization: {priceFormatter: v => (v > 0 ? '+' : '') + v.toFixed(1) + '%'}, timeScale: {timeVisible: fine, secondsVisible: false}});
    got.forEach((p, i) => {
      p = p.filter(x => x[0] >= from); const e = $('#r' + i, main);
      if (p.length < 2 || !p[0][4]) { if (e) e.textContent = 'no data'; return; }
      const z = p[0][4];
      ch.c.addSeries(LineSeries, {color: COLORS[i], lineWidth: 2, priceLineVisible: false, title: picks[i].sym}).setData(rising(p.map(x => ({time: at(x[0]), value: (x[4] / z - 1) * 100}))));
      if (e) e.innerHTML = chg((p[p.length - 1][4] / z - 1) * 100);
    });
    ch.c.timeScale().fitContent();
  }
  await draw();
}
