import {$, $$, esc, board, addRows, logo, icon, price, toUsd, chg, store, toast, ago, openSheet} from '../lib.js';
import {defaultAppBar} from '../app.js';

function toolsHub(main) {
  document.title = 'Tools | StockBoard';
  defaultAppBar('Tools');
  const activeAlerts = store.get('alerts').filter(a => !a.hit).length;
  main.innerHTML = `<div class="container">
    <div class="tool-cards">
      <a href="/alerts" class="tool-card">
        <span class="tool-ico" style="background:var(--pre-bg);color:var(--pre)">${icon('bell')}</span>
        <b>Price Alerts</b>
        <span>${activeAlerts ? `${activeAlerts} active alerts` : 'Get notified on live moves'}</span>
      </a>
      <a href="/convert" class="tool-card">
        <span class="tool-ico">${icon('calc')}</span>
        <b>Converter</b>
        <span>Convert stocks &amp; USD</span>
      </a>
      <a href="/compare" class="tool-card">
        <span class="tool-ico" style="background:var(--up-bg);color:var(--up)">${icon('compare')}</span>
        <b>Compare</b>
        <span>Overlay up to 5 stocks</span>
      </a>
      <a href="/exchanges" class="tool-card">
        <span class="tool-ico" style="background:var(--ah-bg);color:var(--ah)">${icon('globe')}</span>
        <b>Exchanges</b>
        <span>US &amp; 50+ global venues</span>
      </a>
      <a href="/watchlists" class="tool-card">
        <span class="tool-ico" style="background:var(--pre-bg);color:var(--star-on)">${icon('star')}</span>
        <b>Watchlists</b>
        <span>Manage multiple lists</span>
      </a>
      <a href="/overview" class="tool-card">
        <span class="tool-ico" style="background:var(--down-bg);color:var(--down)">${icon('line')}</span>
        <b>Market Overview</b>
        <span>Indices, breadth &amp; sectors</span>
      </a>
    </div>
  </div>`;
}

async function convertView(main, b) {
  document.title = 'Converter | StockBoard';
  defaultAppBar('Converter');
  const list = [
    ...b.rows.filter(r => r.price > 0).map(r => ({key: r.tv, sym: r.sym, name: r.name, ex: r.ex, usd: toUsd(r.price, r.cur) || r.price})),
    {key: 'USD', sym: 'USD', name: 'US Dollar', ex: 'Fiat', usd: 1},
  ];
  const byKey = new Map(list.map(x => [x.key, x]));
  const label = x => `${x.sym} · ${x.name} (${x.ex})`;
  const qs = new URLSearchParams(location.search);
  const f0 = byKey.get(qs.get('from')) || byKey.get('NASDAQ:AAPL') || list[0];
  const t0 = byKey.get(qs.get('to')) || byKey.get('USD');

  main.innerHTML = `<div class="container" style="padding:14px 16px 28px">
    <div class="stat-strip-card" style="padding:16px">
      <div class="field"><label>Amount</label><input class="input" id="c-amt" type="number" step="any" min="0" value="1"></div>
      <div class="field"><label>From</label><input class="input" id="c-from" list="c-dl1" value="${esc(label(f0))}" autocomplete="off"><datalist id="c-dl1"></datalist></div>
      <div class="field"><label>To</label><input class="input" id="c-to" list="c-dl2" value="${esc(label(t0))}" autocomplete="off"><datalist id="c-dl2"></datalist></div>
      <button type="button" class="btn-soft" id="c-swap" style="width:100%;margin-bottom:16px">${icon('compare')} Swap</button>
      <div style="text-align:center;padding:12px;background:var(--pill);border-radius:12px">
        <div id="c-out" style="font-size:26px;font-weight:700;letter-spacing:-.02em">--</div>
        <div id="c-rate" class="mute" style="font-size:12.5px;margin-top:4px"></div>
      </div>
    </div>
  </div>`;

  const byLabel = new Map();
  const find = v => {
    if (byLabel.has(v)) return byLabel.get(v);
    const t = v.trim().toLowerCase();
    return list.find(x => x.sym.toLowerCase() === t || x.key.toLowerCase() === t || x.name.toLowerCase().includes(t));
  };
  const wire = (inp, dl) => {
    const fill = () => {
      const t = inp.value.trim().toLowerCase();
      const hits = t ? list.filter(x => x.sym.toLowerCase().startsWith(t) || x.name.toLowerCase().includes(t)).slice(0, 14) : list.slice(0, 12);
      dl.innerHTML = hits.map(x => { const l = label(x); byLabel.set(l, x); return `<option value="${esc(l)}">`; }).join('');
    };
    inp.addEventListener('input', fill); fill();
  };
  const amt = $('#c-amt', main), f = $('#c-from', main), t = $('#c-to', main);
  byLabel.set(label(f0), f0); byLabel.set(label(t0), t0);
  wire(f, $('#c-dl1', main)); wire(t, $('#c-dl2', main));
  const fmt = v => v.toLocaleString('en-US', {maximumSignificantDigits: v >= 1000 ? 8 : 6});
  const calc = () => {
    const x = find(f.value), y = find(t.value), n = +amt.value;
    if (!x || !y || !y.usd || !(n >= 0) || amt.value === '') { $('#c-out', main).textContent = '--'; $('#c-rate', main).textContent = ''; return; }
    $('#c-out', main).textContent = `${fmt((n * x.usd) / y.usd)} ${y.sym}`;
    $('#c-rate', main).textContent = `1 ${x.sym} = ${fmt(x.usd / y.usd)} ${y.sym} (live extended-hours rate)`;
  };
  amt.oninput = calc; f.addEventListener('input', calc); t.addEventListener('input', calc);
  $('#c-swap', main).onclick = () => { [f.value, t.value] = [t.value, f.value]; calc(); };
  calc();
}

async function alertsView(main, b, signal) {
  document.title = 'Price Alerts | StockBoard';
  defaultAppBar('Price Alerts');
  // Mark hit alerts as seen
  const seen = store.get('alerts').map(a => a.hit ? {...a, seen: true} : a);
  store.set('alerts', seen);

  const openAdd = () => openSheet(`
    <div class="sheet-title">Create Price Alert</div>
    <form id="al-form" style="padding:4px 18px 14px">
      <div class="field"><label>Stock</label><input class="input" id="al-q" list="al-dl" placeholder="AAPL, NVDA, LSE:SHEL..." autocomplete="off" required><datalist id="al-dl"></datalist></div>
      <div class="field"><label>Trigger when price goes</label><select class="input" name="dir"><option value="above">Above</option><option value="below">Below</option></select></div>
      <div class="field"><label>Target price</label><input class="input" name="at" type="number" step="any" min="0" required></div>
      <button class="btn-primary">Save Alert</button>
    </form>
  `, {
    onMount(body, close) {
      const q = $('#al-q', body), dl = $('#al-dl', body), form = $('#al-form', body);
      const label = r => `${r.sym} · ${r.name} (${r.ex})`;
      const byLabel = new Map();
      const find = v => { const t = v.trim().toLowerCase(); return b.rows.filter(r => r.sym.toLowerCase().startsWith(t) || r.name.toLowerCase().includes(t) || r.tv.toLowerCase() === t).slice(0, 12); };
      q.oninput = () => {
        const hits = q.value ? find(q.value) : b.rows.slice(0, 10);
        byLabel.clear();
        dl.innerHTML = hits.map(r => { const l = label(r); byLabel.set(l, r); return `<option value="${esc(l)}">`; }).join('');
        const hit = byLabel.get(q.value);
        if (hit && !form.at.value) form.at.value = +Number(hit.price).toPrecision(6);
      };
      q.oninput();
      form.onsubmit = e => {
        e.preventDefault();
        const r = byLabel.get(q.value) || find(q.value)[0];
        const at = +form.at.value;
        if (!r || !(at > 0)) return toast('Choose a stock and price');
        const list = store.get('alerts');
        list.push({id: Date.now().toString(36), tv: r.tv, sym: r.sym, name: r.name, ex: r.ex, cur: r.cur, dir: form.dir.value, at});
        store.set('alerts', list);
        toast('Alert created');
        close();
        draw();
      };
    },
  });

  const draw = () => {
    const list = store.get('alerts');
    main.innerHTML = `<div class="container" style="padding:12px 16px 24px">
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <button type="button" class="btn-primary" id="al-add" style="flex:1">${icon('plus')} New Price Alert</button>
        ${window.Notification?.permission === 'default' ? '<button type="button" class="btn-soft" id="al-perm" style="height:46px">Enable Push</button>' : ''}
      </div>
      ${list.length ? `<div class="search-card" style="margin:0">
        <div class="search-card-head"><span>Stock</span><span style="text-align:right">Target</span><span style="text-align:right">Status</span></div>
        ${list.map(a => {
          const r = b.byTv.get(a.tv);
          return `<div class="search-row" style="grid-template-columns:minmax(0,1fr) auto auto 30px">
            <a href="/stocks/${encodeURIComponent(a.tv)}" class="mkt-asset">${logo(r?.logo, a.sym)}<div class="mkt-meta"><div class="mkt-sym">${esc(a.sym)} <span class="ex-chip">${esc(a.ex)}</span></div><div class="mkt-sub">Now ${price(r?.price, a.cur)}</div></div></a>
            <div style="text-align:right;font-size:13px;font-weight:700">${a.dir === 'above' ? '≥' : '≤'} ${price(a.at, a.cur)}</div>
            <div style="text-align:right;font-size:12px">${a.hit ? `<span class="sess-tag open">Hit ${ago(a.hit)}</span>` : '<span class="mute">Watching</span>'}</div>
            <button type="button" class="icon-hit" data-del="${esc(a.id)}" style="width:28px;height:28px;color:var(--mute)">${icon('trash')}</button>
          </div>`;
        }).join('')}
      </div>` : `<div class="msg"><h2>No price alerts yet</h2><p>Set live alerts for regular, pre-market, and after-hours moves.</p></div>`}
    </div>`;
    $('#al-add', main).onclick = openAdd;
    $('#al-perm', main)?.addEventListener('click', async e => { await Notification.requestPermission(); e.target.remove(); });
    $$('[data-del]', main).forEach(btn => btn.onclick = () => {
      store.set('alerts', store.get('alerts').filter(x => x.id !== btn.dataset.del));
      draw();
    });
  };
  document.addEventListener('alerts', draw, {signal});
  draw();
}

export default async function (main, {tab}, signal) {
  if (tab === 'tools') return toolsHub(main);
  const b = await board();
  if (tab === 'alerts') await addRows(b, store.get('alerts').map(a => a.tv));
  if (signal.aborted) return;
  if (tab === 'convert') return convertView(main, b);
  return alertsView(main, b, signal);
}
