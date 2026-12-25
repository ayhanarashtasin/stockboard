import {$, esc, board, addRows, table, logo, price, toUsd, chg, dash, store, toast, icon, ago} from '../lib.js';

async function assets() {
  const b = await board();
  await addRows(b, [...store.get('alerts'), ...store.get('cmc_portfolio')].map(x => x.tv));
  const list = [...b.byTv.values()].filter(r => r.price > 0).map(r => ({key: r.tv, name: r.name, sym: r.sym, ex: r.ex, cur: r.cur, price: r.price, usd: toUsd(r.price, r.cur) || r.price, chg: r.chg, href: '/stocks/' + encodeURIComponent(r.tv), pic: logo(r.logo, r.sym)}));
  list.push({key: 'USD', name: 'US dollar', sym: 'USD', ex: 'Fiat', cur: 'USD', price: 1, usd: 1, chg: 0, href: '', pic: ''});
  const label = a => `${a.sym} - ${a.name} (${a.ex})`, byLabel = new Map(list.map(a => [label(a), a]));
  const match = q => { q = q.trim().toLowerCase(); if (!q) return []; const s = a => a.sym.toLowerCase() === q ? 0 : a.sym.toLowerCase().startsWith(q) ? 1 : a.name.toLowerCase().startsWith(q) ? 2 : a.name.toLowerCase().includes(q) ? 3 : 9; return list.map(a => [s(a), a]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0]).slice(0, 12).map(x => x[1]); };
  return {list, byKey: new Map(list.map(a => [a.key, a])), label, read: v => byLabel.get(v) || match(v)[0], suggest(input) { const dl = document.getElementById(input.getAttribute('list')); input.addEventListener('input', () => { if (!byLabel.has(input.value)) dl.innerHTML = match(input.value).map(a => `<option value="${esc(label(a))}">`).join(''); }); }};
}
const pick = (id, label, value = '') => `<label>${label}<input class="f" id="${id}" name="${id}" list="${id}-l" value="${esc(value)}" autocomplete="off" required placeholder="Name or ticker"><datalist id="${id}-l"></datalist></label>`;
const who = a => `<a class="co" href="${a.href}">${a.pic}<span>${esc(a.name)}</span><small>${esc(a.sym)}</small></a>`;
const bin = id => `<button type="button" class="starbtn" data-del="${esc(id)}" aria-label="Remove">${icon('x')}</button>`;
const head = (t, p) => `<div class="pagehead"><h1>${t}</h1><p>${p}</p></div>`;

const convert = async (main, a) => {
  const s = new URLSearchParams(location.search), from = a.byKey.get(s.get('from')) || a.byKey.get('NASDAQ:NVDA') || a.list[0], to = a.byKey.get(s.get('to')) || a.byKey.get('USD');
  main.innerHTML = `<div class="wrap">${head('Converter', 'Convert between any two real stocks, or a stock and US dollars, at the latest live prices.')}<form class="form"><label>Amount<input class="f" id="amt" type="number" min="0" step="any" value="1" required></label>${pick('from', 'From', a.label(from))}${pick('to', 'To', a.label(to))}<button type="button" class="btn go" id="swap">Swap</button></form><div class="answer" role="status"></div><p class="mute" id="rate"></p></div>`;
  const f = $('form', main), out = $('.answer', main), rate = $('#rate', main); a.suggest(f.from); a.suggest(f.to); f.onsubmit = e => e.preventDefault();
  const show = v => v.toLocaleString('en-US', {maximumSignificantDigits: v >= 1000 ? 9 : 6});
  const run = () => {
    const x = a.read(f.from.value), y = a.read(f.to.value), n = +f.amt.value;
    if (!x || !y || !y.usd || !(n >= 0) || f.amt.value === '') { out.textContent = 'Choose two stocks, or a stock and US dollars, and an amount'; rate.textContent = ''; return; }
    out.textContent = `${show(n * x.usd / y.usd)} ${y.sym}`;
    rate.textContent = `1 ${x.sym} is ${show(x.usd / y.usd)} ${y.sym}`;
    history.replaceState(null, '', `/convert?from=${encodeURIComponent(x.key)}&to=${encodeURIComponent(y.key)}`);
  };
  f.oninput = run; $('#swap', main).onclick = () => { [f.from.value, f.to.value] = [f.to.value, f.from.value]; run(); }; run();
};

const portfolio = async (main, a) => {
  main.innerHTML = `<div class="wrap">${head('Portfolio', 'Add what you own. It stays in this browser and syncs with the mobile view.')}<form class="form">${pick('asset', 'Stock')}<label>Amount<input class="f" name="qty" type="number" min="0" step="any" required></label><label>Price you paid, each<input class="f" name="cost" type="number" min="0" step="any" placeholder="Optional"></label><button class="btn go">Add</button></form><div class="strip"></div><div id="list"></div><p class="note">Clearing your browser data erases this list.</p></div>`;
  const f = $('form', main); a.suggest(f.asset);
  const rows = () => store.get('cmc_portfolio').map(h => ({...h, a: a.byKey.get(h.tv)})).filter(h => h.a).map(h => {
    const costUsd = h.cost == null ? null : toUsd(h.cost, h.a.cur);
    return {...h, value: h.qty * h.a.usd, gain: costUsd == null ? null : h.qty * (h.a.usd - costUsd), costUsd};
  });
  const t = table($('#list', main), {caption: 'Your holdings', rows: [], sort: 'value', desc: true, empty: 'Nothing here yet. Add your first holding above.', cols: [
    {key: 'name', label: 'Stock', pin: true, val: r => r.a.name, html: r => who(r.a)},
    {key: 'qty', label: 'Amount', num: true, val: r => r.qty, html: r => r.qty.toLocaleString('en-US', {maximumFractionDigits: 8})},
    {label: 'Live Price', num: true, html: r => price(r.a.price, r.a.cur)},
    {label: '24h', num: true, html: r => chg(r.a.chg)},
    {key: 'value', label: 'Value (USD)', num: true, val: r => r.value, html: r => `<b>${price(r.value, 'USD')}</b>`},
    {label: 'Paid, each', num: true, html: r => r.cost == null ? dash : price(r.cost, r.a.cur)},
    {key: 'gain', label: 'Gain (USD)', num: true, val: r => r.gain, html: r => r.gain == null ? dash : `<span class="${r.gain >= 0 ? 'up' : 'down'}">${price(r.gain, 'USD')}</span>${r.costUsd ? ` ${chg((r.a.usd / r.costUsd - 1) * 100)}` : ''}`},
    {label: '<span class="sr">Remove</span>', html: r => bin(r.id)},
  ]});
  const draw = () => {
    const l = rows(), v = l.reduce((s, r) => s + r.value, 0), was = l.reduce((s, r) => s + r.value / (1 + (r.a.chg > -100 ? r.a.chg || 0 : 0) / 100), 0), known = l.filter(r => r.gain != null), g = known.reduce((s, r) => s + r.gain, 0);
    $('.strip', main).innerHTML = l.length ? `<div>Total value<b>${price(v, 'USD')}</b></div><div>Change, 24h<b>${price(v - was, 'USD')}</b>${chg(was ? (v / was - 1) * 100 : 0)}</div><div>Total gain<b>${known.length ? price(g, 'USD') : '--'}</b></div><div>Holdings<b>${l.length}</b></div>` : '';
    t.set(l, true);
  };
  f.onsubmit = e => {
    e.preventDefault();
    const x = a.read(f.asset.value), q = +f.qty.value;
    if (!x || x.key === 'USD') return toast('No stock matches that');
    if (!(q > 0)) return toast('Enter an amount above zero');
    if (store.set('cmc_portfolio', [...store.get('cmc_portfolio'), {id: Date.now().toString(36), tv: x.key, qty: q, cost: f.cost.value === '' ? null : +f.cost.value}])) { f.reset(); draw(); toast(`Added ${x.name}`); }
  };
  $('#list', main).addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) { store.set('cmc_portfolio', store.get('cmc_portfolio').filter(h => h.id !== b.dataset.del)); draw(); } });
  draw();
};

const alerts = async (main, a, signal) => {
  main.innerHTML = `<div class="wrap">${head('Price alerts', 'StockBoard checks these every minute while a tab is open. Saved in this browser.')}<form class="form">${pick('asset', 'Stock')}<label>When the price is<select class="f" name="dir"><option value="above">Above</option><option value="below">Below</option></select></label><label>Target price<input class="f" name="at" type="number" min="0" step="any" required></label><button class="btn go">Add alert</button></form>${window.Notification?.permission === 'default' ? '<p><button type="button" class="btn" id="ask">Allow desktop notifications</button></p>' : ''}<div id="list"></div></div>`;
  const f = $('form', main); a.suggest(f.asset);
  f.asset.addEventListener('change', () => { const x = a.read(f.asset.value); if (x && !f.at.value) f.at.value = +x.price.toPrecision(6); });
  const t = table($('#list', main), {caption: 'Your alerts', rows: [], empty: 'No alerts yet.', cols: [
    {label: 'Stock', pin: true, html: r => who(r.a)},
    {label: 'Alert when', html: r => `${r.dir} ${price(r.at, r.a.cur)}`},
    {label: 'Live price', num: true, html: r => price(r.a.price, r.a.cur)},
    {label: 'Status', html: r => r.hit ? `Reached ${ago(r.hit)}` : 'Waiting'},
    {label: '<span class="sr">Remove</span>', html: r => bin(r.id)},
  ]});
  const draw = () => t.set(store.get('alerts').map(x => ({...x, a: a.byKey.get(x.tv)})).filter(x => x.a), true);
  f.onsubmit = e => {
    e.preventDefault();
    const x = a.read(f.asset.value);
    if (!x || x.key === 'USD') return toast('No stock matches that');
    if (!(+f.at.value > 0)) return toast('Enter a price above zero');
    if (store.set('alerts', [...store.get('alerts'), {id: Date.now().toString(36), tv: x.key, sym: x.sym, name: x.name, ex: x.ex, cur: x.cur, dir: f.dir.value, at: +f.at.value}])) { f.reset(); draw(); toast('Alert added'); }
  };
  $('#list', main).addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) { store.set('alerts', store.get('alerts').filter(h => h.id !== b.dataset.del)); draw(); } });
  $('#ask', main)?.addEventListener('click', async e => { await Notification.requestPermission(); e.target.remove(); });
  document.addEventListener('alerts', draw, {signal});
  draw();
};

export default async function (main, {tab}, signal) {
  const map = {convert, portfolio, alerts};
  const fn = map[tab] || convert;
  document.title = ({convert: 'Converter', portfolio: 'Portfolio', alerts: 'Price alerts'}[tab] || 'Converter') + ' | StockBoard';
  const a = await assets();
  if (!signal.aborted) await fn(main, a, signal);
}
