// Shared helpers: TradingView logos, currency formatting, extended-hours badges,
// SVG sparklines, localStorage watchlists/portfolio/alerts, live SSE prices, bottom sheets.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const icon = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="/mobile/icons.svg#${n}"/></svg>`;
export const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

const has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);

// Currency display preference: 'usd' (convert all via FX) or 'native'
export const prefs = {
  currency() { return localStorage.getItem('display-currency') === 'native' ? 'native' : 'usd'; },
  setCurrency(v) { try { localStorage.setItem('display-currency', v); } catch {} document.dispatchEvent(new Event('currency')); },
};

const CUR_SYM = {
  USD: '$', EUR: '€', GBP: '£', GBX: 'p', JPY: '¥', HKD: 'HK$', CAD: 'CA$', AUD: 'A$',
  CHF: 'CHF ', CNY: '¥', TWD: 'NT$', KRW: '₩', INR: '₹', SAR: 'SAR ', SEK: 'kr',
  DKK: 'kr', NOK: 'kr', BRL: 'R$', ZAR: 'R', SGD: 'S$', PLN: 'zł', MXN: 'MX$',
  MYR: 'RM', IDR: 'Rp', THB: '฿', AED: 'AED ', ILS: '₪', NZD: 'NZ$', TRY: '₺',
};

let fxRates = {USD: 1};
export function setFx(fx) { if (fx && typeof fx === 'object') fxRates = {...fxRates, ...fx}; }
export function toUsd(v, cur = 'USD') {
  if (!has(v)) return null;
  if (!cur || cur === 'USD') return +v;
  const rate = fxRates[cur];
  return rate ? +v * rate : +v;
}

export function fmtMoney(v, cur = 'USD') {
  if (!has(v)) return '--';
  const useUsd = prefs.currency() === 'usd' && cur !== 'USD' && fxRates[cur];
  const val = useUsd ? +v * fxRates[cur] : +v;
  const code = useUsd ? 'USD' : (cur || 'USD');
  const a = Math.abs(val);
  const d = a === 0 || a >= 100 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  const num = a.toLocaleString('en-US', {minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d});
  if (code === 'GBX') return (val < 0 ? '-' : '') + num + 'p';
  const sym = CUR_SYM[code] ?? (code + ' ');
  return (val < 0 ? '-' : '') + sym + num;
}

export function price(v, cur = 'USD') { return fmtMoney(v, cur); }

export function rawPrice(v) {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v);
  const d = a === 0 || a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return (v < 0 ? '-$' : '$') + a.toLocaleString('en-US', {minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d});
}

export function short(v, sign = '$') {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v), p = (v < 0 ? '-' : '') + sign;
  for (const [n, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (a >= n * 0.99995) return p + (a / n).toFixed(2).replace(/\.?0+$/, '') + u;
  }
  return p + a.toFixed(2).replace(/\.00$/, '');
}

export const pctNum = v => has(v) ? Math.abs(+v).toFixed(2) + '%' : '--';
export const dir = v => !has(v) || Math.abs(+v) < 0.005 ? 'flat' : +v > 0 ? 'up' : 'down';
export const chg = (v, attrs = '') => has(v)
  ? `<span class="chg ${dir(v)}" ${attrs}>${pctNum(v)}</span>`
  : `<span class="chg mute" ${attrs}>--</span>`;
export const chgPill = (v, kind = 'solid', attrs = '') => has(v)
  ? `<span class="chg-pill ${kind} ${dir(v)}" ${attrs}><span class="chg ${dir(v)}">${pctNum(v)}</span></span>`
  : `<span class="chg-pill ${kind} flat" ${attrs}>--</span>`;

export const ago = sec => {
  if (!sec) return '';
  const ms = sec > 1e12 ? sec : sec * 1000;
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${s / 60 | 0}m ago`;
  if (s < 86400) return `${s / 3600 | 0}h ago`;
  if (s < 7 * 86400) return `${s / 86400 | 0}d ago`;
  return new Date(ms).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
};

// TradingView SVG company logos
const LOGO_CDN = 'https://s3-symbol-logo.tradingview.com/';
export const logo = (logoid, sym, size = '') => {
  const cls = size ? `logo ${size}` : 'logo';
  const init = esc(String(sym || '?').replace(/[^A-Z0-9]/gi, '').slice(0, 3).toUpperCase() || '?');
  if (!logoid) return `<span class="${cls} none">${init}</span>`;
  return `<img class="${cls}" src="${LOGO_CDN}${encodeURIComponent(logoid)}--big.svg" alt="" loading="lazy" data-t="${init}">`;
};
document.addEventListener('error', e => {
  const im = e.target;
  if (im.tagName !== 'IMG' || !im.classList.contains('logo')) return;
  const s = document.createElement('span');
  s.className = im.className + ' none';
  s.textContent = im.dataset.t || '?';
  im.replaceWith(s);
}, true);

// Extended-hours session tags & pills
export const SESSION_LABEL = {
  pre_market: 'Pre-market',
  post_market: 'After-hours',
  open: 'Live',
  closed: 'Closed',
};
export function sessTag(st) {
  if (st === 'pre_market') return '<span class="sess-tag pre">PRE</span>';
  if (st === 'post_market') return '<span class="sess-tag ah">AH</span>';
  if (st === 'open') return '<span class="sess-tag open">LIVE</span>';
  return '';
}
export function sessPill(st) {
  if (st === 'pre_market') return `<span class="sess-pill pre">${icon('sun')}Pre-market</span>`;
  if (st === 'post_market') return `<span class="sess-pill ah">${icon('moon')}After-hours</span>`;
  if (st === 'open') return `<span class="sess-pill open"><i class="live-pulse"></i>Market Open · Live</span>`;
  return `<span class="sess-pill closed">${icon('moon')}Market Closed</span>`;
}

// Inline SVG sparkline from real TradingView bars
export function sparkSvg(pts, chgVal) {
  const isUp = (chgVal ?? 0) >= 0;
  const stroke = isUp ? 'var(--up)' : 'var(--down)';
  if (!pts || pts.length < 2) {
    return `<svg class="spark-svg" viewBox="0 0 76 24" aria-hidden="true"><line x1="2" y1="12" x2="74" y2="12" stroke="var(--line2)" stroke-width="1.5" stroke-dasharray="2 3"/></svg>`;
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of pts) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1;
  const step = 74 / (pts.length - 1);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(1 + i * step).toFixed(1)},${(22 - ((v - lo) / span) * 19).toFixed(1)}`).join(' ');
  return `<svg class="spark-svg" viewBox="0 0 76 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// Batch sparkline loader with client cache
const sparkCache = new Map();
export async function loadSparklines(syms, onEach) {
  const need = [];
  for (const s of syms) {
    if (sparkCache.has(s)) onEach(s, sparkCache.get(s));
    else need.push(s);
  }
  if (!need.length) return;
  for (let i = 0; i < need.length; i += 25) {
    const chunk = need.slice(i, i + 25);
    try {
      const {items = {}} = await api('sparklines?s=' + chunk.map(encodeURIComponent).join(','));
      for (const s of chunk) {
        const pts = items[s] || [];
        if (pts.length >= 2) sparkCache.set(s, pts);
        onEach(s, pts);
      }
    } catch {}
  }
}

// API & Board cache
export async function api(path, signal) {
  const r = await fetch('/api/' + path, {signal});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Could not load market data.'), {status: r.status});
  return j;
}

// Tell people when the stock list is a saved copy; prices of the stocks on screen still update live.
function savedNote(b) {
  const old = Date.now() / 1000 - b.updated > 1800;
  let e = $('#saved-note');
  if (!old) return e?.remove();
  if (!e) { e = document.createElement('p'); e.id = 'saved-note'; e.className = 'mute'; e.style.cssText = 'font-size:12px;text-align:center;margin:0;padding:8px 16px'; $('#main').before(e); }
  e.textContent = `Stock list saved ${new Date(b.updated * 1000).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}. Prices on screen update live; market cap, volume and rankings may be older.`;
}
let boardCache = null;
export async function board(force = false) {
  if (!force && boardCache && Date.now() - boardCache.at < 60000 && boardCache.complete) return boardCache;
  const b = await api('board');
  b.at = Date.now();
  setFx(b.fx);
  savedNote(b);
  b.byTv = new Map(b.rows.map(r => [r.tv, r]));
  b.bySym = new Map();
  for (const r of b.rows) if (!b.bySym.has(r.sym)) b.bySym.set(r.sym, r);
  return (boardCache = b);
}

// The board holds only the largest stocks. Look up any other saved stock (search finds them) and keep it with the board.
export async function addRows(b, tvs) {
  const miss = [...new Set(tvs)].filter(tv => !b.byTv.has(tv));
  const got = await Promise.all(miss.map(tv => api('stock/' + encodeURIComponent(tv), AbortSignal.timeout(5000)).catch(() => null)));
  got.forEach((d, i) => { if (d?.detail) { setFx(d.fx); b.byTv.set(miss[i], d.detail); } });
  return got.some(d => d?.detail);
}

// Local storage helpers
export const store = {
  get(k, def = []) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Storage blocked by browser'); return false; } },
};

// Multi-watchlist store (mirrors CoinMarketCap Watchlists!)
export const watchlists = {
  all() {
    let list = store.get('cmc_watchlists', null);
    if (!Array.isArray(list) || !list.length) {
      list = [{id: 'main', name: 'My Stock Watchlist', items: ['NASDAQ:AAPL', 'NASDAQ:NVDA', 'NASDAQ:MSFT', 'NASDAQ:GOOGL', 'NASDAQ:TSLA']}];
      store.set('cmc_watchlists', list);
    }
    return list;
  },
  activeId() { return localStorage.getItem('cmc_wl_active') || this.all()[0].id; },
  setActive(id) { try { localStorage.setItem('cmc_wl_active', id); } catch {} document.dispatchEvent(new Event('watchlist')); },
  active() { const l = this.all(); return l.find(w => w.id === this.activeId()) || l[0]; },
  has(tv) { return this.active().items.includes(tv); },
  toggle(tv, name = tv) {
    const l = this.all();
    const w = l.find(x => x.id === this.activeId()) || l[0];
    const on = !w.items.includes(tv);
    w.items = on ? [...w.items, tv] : w.items.filter(x => x !== tv);
    if (!store.set('cmc_watchlists', l)) return !on;
    toast(on ? `Added ${name} to ${w.name}` : `Removed ${name}`);
    document.dispatchEvent(new Event('watchlist'));
    return on;
  },
  create(name) {
    const l = this.all();
    const id = 'wl_' + Date.now().toString(36);
    l.push({id, name: name.trim() || 'New Watchlist', items: []});
    store.set('cmc_watchlists', l);
    this.setActive(id);
    return id;
  },
  rename(id, name) {
    const l = this.all();
    const w = l.find(x => x.id === id);
    if (w && name.trim()) { w.name = name.trim(); store.set('cmc_watchlists', l); document.dispatchEvent(new Event('watchlist')); }
  },
  duplicate(id) {
    const l = this.all();
    const w = l.find(x => x.id === id);
    if (!w) return;
    const nid = 'wl_' + Date.now().toString(36);
    l.push({id: nid, name: w.name + ' (Copy)', items: [...w.items]});
    store.set('cmc_watchlists', l);
    this.setActive(nid);
  },
  remove(id) {
    const l = this.all();
    if (l.length <= 1) { l[0].items = []; store.set('cmc_watchlists', l); document.dispatchEvent(new Event('watchlist')); return; }
    const next = l.filter(x => x.id !== id);
    store.set('cmc_watchlists', next);
    this.setActive(next[0].id);
  },
};

// Toast & Live announcements
export const say = t => { const e = $('#say'); if (e) e.textContent = t; };
export function toast(t) {
  const e = $('#toast'); if (!e) return;
  e.textContent = t; say(t); e.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => e.classList.remove('on'), 2000);
}

// Live TradingView WebSocket -> SSE stream
let es = null, wantKey = '', onTickCb = null;
const setLiveDot = on => { const d = $('#live-dot'); if (d) d.classList.toggle('on', on); };

function connectLive() {
  es?.close(); es = null; setLiveDot(false);
  if (!wantKey || document.hidden) return;
  es = new EventSource('/api/live?s=' + wantKey);
  es.onopen = () => setLiveDot(true);
  es.onerror = () => {
    setLiveDot(false);
    if (es?.readyState === 2) { es = null; setTimeout(() => { if (!es && wantKey) connectLive(); }, 4000); }
  };
  es.onmessage = ev => {
    let list;
    try { list = JSON.parse(ev.data); } catch { return; }
    for (const t of list) {
      const r = boardCache?.byTv.get(t.s);
      if (r) {
        if (t.p != null) r.price = t.p;
        if (t.c != null) r.chg = t.c;
        if (t.rp != null) r.regPrice = t.rp;
        if (t.rc != null) r.regChg = t.rc;
        r.extPrice = t.ep; r.extChg = t.ec;
        if (t.st) r.status = t.st;
      }
      paintTick(t, r?.cur || 'USD');
      onTickCb?.(t);
    }
  };
}

export function live(syms, cb) {
  const w = [...new Set((syms || []).filter(Boolean))].slice(0, 120).map(encodeURIComponent).join(',');
  onTickCb = cb || null;
  if (w !== wantKey) { wantKey = w; connectLive(); }
}
document.addEventListener('visibilitychange', connectLive);

function paintTick(t, cur) {
  const k = CSS.escape(t.s);
  if (t.p != null) {
    for (const el of $$(`[data-p="${k}"]`)) {
      const prev = parseFloat(el.dataset.v);
      const txt = price(t.p, el.dataset.cur || cur);
      if (el.textContent !== txt) {
        el.textContent = txt;
        if (Number.isFinite(prev) && prev !== t.p) {
          el.classList.remove('tick-up', 'tick-down');
          void el.offsetWidth;
          el.classList.add(t.p > prev ? 'tick-up' : 'tick-down');
        }
      }
      el.dataset.v = t.p;
    }
  }
  if (t.c != null) {
    for (const el of $$(`[data-c="${k}"]`)) {
      const pill = el.dataset.pill;
      if (pill) el.outerHTML = chgPill(t.c, pill, `data-c="${esc(t.s)}" data-pill="${pill}"`);
      else el.outerHTML = chg(t.c, `data-c="${esc(t.s)}"`);
    }
  }
}

// Reusable Bottom Sheet & Full Filter Sheet controller
const sheetEl = $('#sheet'), sheetBody = $('#sheet-body'), sheetBg = $('#sheet-backdrop');
export function openSheet(html, {full = false, onMount} = {}) {
  sheetEl.classList.toggle('full', full);
  sheetBody.innerHTML = html;
  sheetBg.hidden = false; sheetEl.hidden = false;
  requestAnimationFrame(() => { sheetBg.classList.add('open'); sheetEl.classList.add('open'); });
  onMount?.(sheetBody, closeSheet);
}
export function closeSheet() {
  sheetBg.classList.remove('open'); sheetEl.classList.remove('open');
  setTimeout(() => { if (!sheetEl.classList.contains('open')) { sheetBg.hidden = true; sheetEl.hidden = true; sheetBody.innerHTML = ''; } }, 220);
}
sheetBg?.addEventListener('click', closeSheet);

export const failed = (host, e, retry) => {
  host.innerHTML = `<div class="msg"><h2>${e.status === 404 ? 'Not found' : 'Could not load'}</h2><p>${esc(e.message)}</p>${retry ? '<br><button type="button" class="btn-soft">Try again</button>' : ''}</div>`;
  $('.btn-soft', host)?.addEventListener('click', retry);
};
