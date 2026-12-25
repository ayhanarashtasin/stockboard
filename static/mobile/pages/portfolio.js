import {$, $$, esc, board, addRows, live, logo, icon, price, toUsd, chg, chgPill, store, toast, openSheet, sessTag} from '../lib.js';
import {defaultAppBar} from '../app.js';

const EMPTY_ART = `<svg width="160" height="124" viewBox="0 0 160 124" fill="none" aria-hidden="true">
  <rect x="44" y="16" width="76" height="60" rx="10" fill="var(--card)" stroke="var(--line2)" stroke-width="2"/>
  <circle cx="82" cy="46" r="18" fill="var(--blue-bg)" stroke="var(--blue)" stroke-width="2.5"/>
  <circle cx="82" cy="46" r="8" fill="var(--card)" stroke="var(--blue)" stroke-width="2"/>
  <path d="M44 52H26a8 8 0 0 0-8 8v28a8 8 0 0 0 8 8h28" stroke="var(--mute)" stroke-width="2" stroke-linecap="round"/>
  <rect x="52" y="84" width="44" height="24" rx="6" fill="var(--pill)" stroke="var(--line2)" stroke-width="2"/>
  <circle cx="74" cy="96" r="5" fill="var(--blue)"/>
  <circle cx="88" cy="96" r="3" fill="var(--up)"/>
</svg>`;

function openAddSheet(b, onAdded) {
  openSheet(`
    <div class="sheet-title">Add Transaction</div>
    <form id="pf-form" style="padding:4px 18px 14px">
      <div class="field">
        <label>Stock (ticker or name)</label>
        <input class="input" id="pf-q" name="stock" list="pf-dl" placeholder="e.g. AAPL, NVDA, SHEL" autocomplete="off" required>
        <datalist id="pf-dl"></datalist>
      </div>
      <div class="field">
        <label>Quantity (shares)</label>
        <input class="input" name="qty" type="number" step="any" min="0" placeholder="10" required>
      </div>
      <div class="field">
        <label>Buy Price per Share (optional)</label>
        <input class="input" name="cost" type="number" step="any" min="0" placeholder="Current live price">
      </div>
      <button class="btn-primary">Add to Portfolio</button>
    </form>
  `, {
    onMount(body, close) {
      const q = $('#pf-q', body), dl = $('#pf-dl', body), form = $('#pf-form', body);
      const label = r => `${r.sym} · ${r.name} (${r.ex})`;
      const byLabel = new Map();
      const findMatches = val => {
        const t = val.trim().toLowerCase();
        if (!t) return b.rows.slice(0, 12);
        return b.rows.filter(r => r.sym.toLowerCase().startsWith(t) || r.name.toLowerCase().includes(t) || r.tv.toLowerCase() === t).slice(0, 14);
      };
      q.oninput = () => {
        const hits = findMatches(q.value);
        byLabel.clear();
        dl.innerHTML = hits.map(r => { const l = label(r); byLabel.set(l, r); return `<option value="${esc(l)}">`; }).join('');
      };
      q.oninput();
      form.onsubmit = e => {
        e.preventDefault();
        const r = byLabel.get(q.value) || findMatches(q.value)[0];
        const qty = +form.qty.value;
        if (!r) return toast('No matching stock found');
        if (!(qty > 0)) return toast('Enter quantity above 0');
        const cost = form.cost.value === '' ? null : +form.cost.value;
        const list = store.get('cmc_portfolio');
        list.push({id: Date.now().toString(36), tv: r.tv, qty, cost});
        store.set('cmc_portfolio', list);
        toast(`Added ${qty} ${r.sym}`);
        close();
        onAdded();
      };
    },
  });
}

export default async function (main, _, signal) {
  document.title = 'Portfolio | StockBoard';
  defaultAppBar('All Portfolios');

  const b = await board();
  await addRows(b, store.get('cmc_portfolio').map(h => h.tv));
  if (signal.aborted) return;

  const draw = () => {
    const raw = store.get('cmc_portfolio');
    const items = raw
      .map(h => ({...h, r: b.byTv.get(h.tv)}))
      .filter(h => h.r)
      .map(h => {
        const pxUsd = toUsd(h.r.price, h.r.cur) || 0;
        const valUsd = h.qty * pxUsd;
        const costUsd = h.cost != null ? toUsd(h.cost, h.r.cur) : null;
        const gainUsd = costUsd != null ? h.qty * (pxUsd - costUsd) : null;
        const gainPct = costUsd && costUsd > 0 ? ((pxUsd / costUsd) - 1) * 100 : null;
        return {...h, pxUsd, valUsd, gainUsd, gainPct};
      });

    if (!items.length) {
      live([]);
      main.innerHTML = `<div class="container">
        <div class="empty-state">
          ${EMPTY_ART}
          <h2>Your portfolio needs some final touches...</h2>
          <p>Add your stock holdings to track live pre-market, regular, and after-hours value in real time. Saved privately in this browser.</p>
          <button type="button" class="btn-primary" id="pf-add">Add Transaction</button>
        </div>
      </div>`;
      $('#pf-add', main).onclick = () => openAddSheet(b, draw);
      return;
    }

    const total = items.reduce((s, h) => s + h.valUsd, 0);
    const prev = items.reduce((s, h) => s + h.valUsd / (1 + ((h.r.chg > -100 ? h.r.chg || 0 : 0) / 100)), 0);
    const dayChg = total - prev;
    const dayPct = prev > 0 ? (dayChg / prev) * 100 : 0;
    const withCost = items.filter(h => h.gainUsd != null);
    const totalGain = withCost.reduce((s, h) => s + h.gainUsd, 0);

    main.innerHTML = `<div class="container">
      <div class="pf-hero">
        <div class="mute" style="font-size:12px;font-weight:600">Total Balance (USD · Live)</div>
        <div class="pf-hero-val">${price(total, 'USD')}</div>
        <div style="display:flex;align-items:center;gap:8px">
          ${chgPill(dayPct, 'soft')}
          <span class="mute" style="font-size:12.5px;font-weight:600">${dayChg >= 0 ? '+' : ''}${price(dayChg, 'USD')} today</span>
        </div>
        <div class="pf-stats">
          <div><label>Total Profit / Loss</label><b class="${totalGain >= 0 ? 'up' : 'down'}">${withCost.length ? `${totalGain >= 0 ? '+' : ''}${price(totalGain, 'USD')}` : '--'}</b></div>
          <div><label>Holdings</label><b>${items.length} ${items.length === 1 ? 'stock' : 'stocks'}</b></div>
        </div>
      </div>

      <div style="padding:0 16px 12px"><button type="button" class="btn-primary" id="pf-add">${icon('plus')} Add Transaction</button></div>

      <div class="search-card">
        <div class="search-card-head"><span>Asset</span><span style="text-align:right">Price</span><span style="text-align:right">Holdings</span></div>
        ${items.map(h => `<div class="search-row" style="grid-template-columns:minmax(0,1fr) auto auto 30px">
          <a href="/stocks/${encodeURIComponent(h.r.tv)}" class="mkt-asset">
            ${logo(h.r.logo, h.r.sym)}
            <div class="mkt-meta">
              <div class="mkt-sym-line"><span class="mkt-sym">${esc(h.r.sym)}</span>${sessTag(h.r.status)}</div>
              <div class="mkt-sub">${h.qty.toLocaleString('en-US', {maximumFractionDigits: 6})} shares</div>
            </div>
          </a>
          <div style="text-align:right">
            <div class="mkt-price" data-p="${esc(h.r.tv)}" data-v="${h.r.price ?? ''}" data-cur="${esc(h.r.cur)}">${price(h.r.price, h.r.cur)}</div>
            <div style="font-size:11.5px">${chg(h.r.chg, `data-c="${esc(h.r.tv)}"`)}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:14px;font-weight:700">${price(h.valUsd, 'USD')}</div>
            <div style="font-size:11.5px">${h.gainPct != null ? chg(h.gainPct) : '<span class="mute">--</span>'}</div>
          </div>
          <button type="button" class="icon-hit" data-del="${esc(h.id)}" aria-label="Delete" style="width:28px;height:28px;color:var(--mute)">${icon('trash')}</button>
        </div>`).join('')}
      </div>
    </div>`;

    $('#pf-add', main).onclick = () => openAddSheet(b, draw);
    $$('[data-del]', main).forEach(btn => btn.onclick = () => {
      store.set('cmc_portfolio', store.get('cmc_portfolio').filter(x => x.id !== btn.dataset.del));
      toast('Holding removed');
      draw();
    });
    live(items.map(h => h.r.tv));
  };

  draw();
}
