// Shared desktop helpers: formatting, TradingView logos/sparklines, shared watchlist, live prices, tables.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const icon = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="/desktop/icons.svg#${n}"/></svg>`;
export const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

const has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
export const dash = '<span class="mute">--</span>';

const CUR_SYM = {
  USD: '$', EUR: '€', GBP: '£', GBX: 'p', JPY: '¥', HKD: 'HK$', CAD: 'CA$', AUD: 'A$',
  CHF: 'CHF ', CNY: '¥', TWD: 'NT$', KRW: '₩', INR: '₹', SAR: 'SAR ', SEK: 'kr',
  DKK: 'kr', NOK: 'kr', BRL: 'R$', ZAR: 'R', SGD: 'S$', PLN: 'zł', MXN: 'MX$',
};
let fxRates = {USD: 1};
export function setFx(fx) { if (fx && typeof fx === 'object') fxRates = {...fxRates, ...fx}; }
export function toUsd(v, cur = 'USD') { if (!has(v)) return null; if (!cur || cur === 'USD') return +v; return fxRates[cur] ? +v * fxRates[cur] : +v; }

export function price(v, cur = 'USD') {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v);
  const d = a === 0 || a >= 1 ? 2 : a >= 0.01 ? 4 : Math.min(8, 3 - Math.floor(Math.log10(a)));
  const num = a.toLocaleString('en-US', {minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d});
  if (cur === 'GBX') return (v < 0 ? '-' : '') + num + 'p';
  const sym = CUR_SYM[cur] ?? (cur ? cur + ' ' : '$');
  return (v < 0 ? '-' : '') + sym + num;
}

export function short(v, sign = '$') {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v), p = (v < 0 ? '-' : '') + sign;
  for (const [n, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= n * 0.99995) return p + (a / n).toFixed(2).replace(/\.?0+$/, '') + u;
  return p + a.toFixed(2).replace(/\.00$/, '');
}
export const pctText = v => has(v) ? Math.abs(+v).toFixed(2) + '%' : '--';
export const dir = v => !has(v) || Math.abs(+v) < 0.005 ? '' : +v > 0 ? 'up' : 'down';
export const chg = (v, liveAttr = '') => has(v) ? `<span class="chg ${dir(v)}" ${liveAttr}><span class="sr">${+v < 0 ? 'down ' : 'up '}</span>${pctText(v)}</span>` : `<span ${liveAttr} class="chg mute">--</span>`;
export const ago = sec => {
  if (!sec) return '';
  const ms = sec > 1e12 ? sec : sec * 1000;
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${s / 60 | 0}m ago` : s < 86400 ? `${s / 3600 | 0}h ago` : s < 7 * 86400 ? `${s / 86400 | 0}d ago` : new Date(ms).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});
};

// TradingView SVG logos
const TV_LOGO = 'https://s3-symbol-logo.tradingview.com/';
export const logo = (logoid, text, size = 24) => logoid
  ? `<img class="logo" src="${TV_LOGO}${encodeURIComponent(logoid)}--big.svg" width="${size}" height="${size}" alt="" loading="lazy" data-t="${esc(String(text || '?').slice(0, 3))}">`
  : `<span class="logo none" style="width:${size}px;height:${size}px">${esc(String(text || '?').slice(0, 3))}</span>`;
document.addEventListener('error', e => {
  const im = e.target; if (im.tagName !== 'IMG' || !im.classList.contains('logo')) return;
  const s = document.createElement('span'); s.className = 'logo none'; s.style.cssText = `width:${im.width}px;height:${im.height}px`; s.textContent = im.dataset.t || ''; im.replaceWith(s);
}, true);

// Real TradingView 7d SVG sparklines
export function sparkSvg(pts, chgVal) {
  const stroke = (chgVal ?? 0) >= 0 ? 'var(--up)' : 'var(--down)';
  if (!pts || pts.length < 2) return `<svg class="spark" viewBox="0 0 120 36" aria-hidden="true"><line x1="2" y1="18" x2="118" y2="18" stroke="var(--line2)" stroke-width="1.5" stroke-dasharray="3 4"/></svg>`;
  let lo = Infinity, hi = -Infinity;
  for (const v of pts) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1, step = 116 / (pts.length - 1);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(2 + i * step).toFixed(1)},${(33 - ((v - lo) / span) * 30).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 120 36" aria-hidden="true"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const sparkCache = new Map();
export async function loadSparklines(syms, onEach) {
  const need = [];
  for (const s of syms) { if (sparkCache.has(s)) onEach(s, sparkCache.get(s)); else need.push(s); }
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

export const STATUS = {open: 'Market open', closed: 'Market closed', pre_market: 'Pre-market', post_market: 'After hours'};
export const statusIcon = s => icon(s === 'open' ? 'play' : 'moon', s === 'open' ? 'open' : '');
export const extTag = s => s === 'pre_market' ? '<span style="font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:var(--bluebg);color:var(--blue)">PRE</span>' : s === 'post_market' ? '<span style="font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:var(--bluebg);color:var(--blue)">AH</span>' : '';

// ---- requests
export async function api(path, signal) {
  const r = await fetch('/api/' + path, {signal});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Try again.'), {status: r.status});
  return j;
}
// Tell people when the stock list is a saved copy; prices of the stocks on screen still update live.
function savedNote(b) {
  const old = Date.now() / 1000 - b.updated > 1800;
  let e = $('#saved-note');
  if (!old) return e?.remove();
  if (!e) { e = document.createElement('p'); e.id = 'saved-note'; e.className = 'mute'; e.style.cssText = 'font-size:12px;line-height:1.35;margin:0 14px'; $('#theme').before(e); }
  e.textContent = `Stock list saved ${new Date(b.updated * 1000).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}. Prices on screen update live; market cap, volume and rankings may be older.`;
}
let boardCache = null;
export async function board(force) {
  if (!force && boardCache && Date.now() - boardCache.at < 60000 && boardCache.complete) return boardCache;
  const b = await api('board'); b.at = Date.now();
  setFx(b.fx);
  savedNote(b);
  b.byTv = new Map(b.rows.map(r => [r.tv, r]));
  b.bySym = new Map();
  for (const r of b.rows) if (!b.bySym.has(r.sym)) b.bySym.set(r.sym, r);
  return boardCache = b;
}
// The board holds only the largest stocks. Look up any other saved stock (search finds them) and keep it with the board.
export async function addRows(b, tvs) {
  const miss = [...new Set(tvs)].filter(tv => !b.byTv.has(tv));
  const got = await Promise.all(miss.map(tv => api('stock/' + encodeURIComponent(tv), AbortSignal.timeout(5000)).catch(() => null)));
  got.forEach((d, i) => { if (d?.detail) { setFx(d.fx); b.byTv.set(miss[i], d.detail); } });
  return got.some(d => d?.detail);
}
export const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('This browser blocks saving'); return false; } },
};
export const say = t => { const e = $('#say'); if (e) e.textContent = t; };
export function toast(t) { const e = $('#toast'); if (!e) return; e.textContent = t; say(t); e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1800); }

// ---- watchlist (shared seamlessly with mobile via cmc_watchlists!)
export const watch = {
  _lists() {
    let l = store.get('cmc_watchlists');
    if (!l.length) {
      l = [{id: 'main', name: 'My Stock Watchlist', items: ['NASDAQ:AAPL', 'NASDAQ:NVDA', 'NASDAQ:MSFT', 'NASDAQ:GOOGL', 'NASDAQ:TSLA']}];
      store.set('cmc_watchlists', l);
    }
    return l;
  },
  _active(l) { const id = localStorage.getItem('cmc_wl_active'); return l.find(w => w.id === id) || l[0]; },
  get() { return this._active(this._lists()).items || []; },
  has(tv) { return this.get().includes(tv); },
  toggle(tv) {
    const l = this._lists(), w = this._active(l), on = !w.items.includes(tv);
    w.items = on ? [...w.items, tv] : w.items.filter(x => x !== tv);
    if (!store.set('cmc_watchlists', l)) return !on;
    toast(on ? 'Added to watchlist' : 'Removed from watchlist');
    return on;
  },
};
export const starBtn = r => `<button type="button" class="starbtn" data-star="${esc(r.tv)}" aria-pressed="${watch.has(r.tv)}" aria-label="Watch ${esc(r.name)}">${icon('star')}</button>`;
document.addEventListener('click', e => {
  const s = e.target.closest('[data-star]');
  if (s) {
    const on = watch.toggle(s.dataset.star);
    $$(`[data-star="${CSS.escape(s.dataset.star)}"]`).forEach(b => b.setAttribute('aria-pressed', on));
    document.dispatchEvent(new Event('watchlist'));
  }
});

// ---- live prices (TradingView SSE stream with extended hours ON)
let es = null, want = '', onTick = null;
const setDot = on => $('#live-dot')?.classList.toggle('on', on);
function connect() {
  es?.close(); es = null; setDot(false);
  if (!want || document.hidden) return;
  es = new EventSource('/api/live?s=' + want);
  es.onopen = () => setDot(true);
  es.onerror = () => { setDot(false); if (es?.readyState === 2) { es = null; setTimeout(() => { if (!es && want) connect(); }, 5000); } };
  es.onmessage = m => {
    for (const t of JSON.parse(m.data)) {
      const r = boardCache?.byTv.get(t.s);
      if (r) {
        if (t.p != null) r.price = t.p;
        if (t.c != null) r.chg = t.c;
        if (t.rp != null) r.regPrice = t.rp;
        if (t.rc != null) r.regChg = t.rc;
        r.extPrice = t.ep; r.extChg = t.ec;
        if (t.st) r.status = t.st;
      }
      paint(t, r?.cur || 'USD');
      onTick?.(t);
    }
  };
}
export function live(syms, cb) {
  const w = [...new Set((syms || []).filter(Boolean))].slice(0, 120).map(encodeURIComponent).join(',');
  onTick = cb || null;
  if (w !== want) { want = w; connect(); }
}
document.addEventListener('visibilitychange', connect);

function paint(t, cur) {
  const k = CSS.escape(t.s);
  for (const e of $$(`[data-p="${k}"]`)) if (t.p != null) {
    const o = +e.dataset.v, s = price(t.p, e.dataset.cur || cur);
    if (e.textContent !== s) {
      e.textContent = s;
      if (o && o !== t.p) { e.classList.remove('tickup', 'tickdown'); void e.offsetWidth; e.classList.add(t.p > o ? 'tickup' : 'tickdown'); }
    }
    e.dataset.v = t.p;
  }
  if (t.c != null) for (const e of $$(`[data-c="${k}"]`)) e.outerHTML = chg(t.c, `data-c="${esc(t.s)}"`);
}

// ---- sortable paginated table (exact original desktop table)
const coll = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
let tid = 0;
export function table(host, {cols, rows, caption, sort, desc = false, size = 100, sizes = [20, 50, 100], onPage, empty = 'Nothing to show.'}) {
  const id = 't' + ++tid; let page = 0, list = [];
  host.innerHTML = `<div class="tw" tabindex="0" role="region" aria-labelledby="${id}"><table><caption class="sr" id="${id}">${esc(caption)}</caption><thead><tr>${cols.map((c, i) => `<th scope="col" class="${c.num ? 'num' : ''} ${c.pin ? 'pin' : ''}" ${c.tip ? `title="${esc(c.tip)}"` : ''}>${c.val ? `<button type="button" data-i="${i}" aria-description="Sortable">${c.label}</button>` : c.label}</th>`).join('')}</tr></thead><tbody></tbody></table></div><div class="pager"></div>`;
  const body = $('tbody', host), pager = $('.pager', host), ths = $$('th', host);
  const order = () => {
    const c = cols.find(c => c.key === sort);
    ths.forEach((h, i) => cols[i] === c ? h.setAttribute('aria-sort', desc ? 'descending' : 'ascending') : h.removeAttribute('aria-sort'));
    if (!c?.val) { list = rows; return; }
    const f = desc ? -1 : 1;
    list = rows.map(r => [c.val(r), r]).sort(([a], [b]) => { const x = a == null || a === '', y = b == null || b === ''; return x || y ? x - y : f * (typeof a === 'string' ? coll.compare(a, b) : a - b); }).map(x => x[1]);
  };
  const draw = () => {
    const pages = Math.max(1, Math.ceil(list.length / size)); page = Math.min(page, pages - 1);
    const part = list.slice(page * size, (page + 1) * size);
    body.innerHTML = part.length ? part.map((r, n) => `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''} ${c.pin ? 'pin' : ''}">${c.html(r, page * size + n)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}"><div class="msg">${esc(empty)}</div></td></tr>`;
    const nums = [...new Set([0, page - 1, page, page + 1, pages - 1])].filter(p => p >= 0 && p < pages);
    pager.innerHTML = list.length <= sizes[0] ? (list.length ? `<span>${list.length} ${list.length === 1 ? 'result' : 'results'}</span>` : '') : `<span>Showing ${page * size + 1} - ${Math.min(list.length, (page + 1) * size)} out of ${list.length.toLocaleString('en-US')}</span><nav aria-label="Pages"><button data-p="${page - 1}" ${page ? '' : 'disabled'} aria-label="Previous page">‹</button>${nums.map((p, i) => `${i && p - nums[i - 1] > 1 ? '<span>…</span>' : ''}<button data-p="${p}" ${p === page ? 'aria-current="page"' : ''}>${p + 1}</button>`).join('')}<button data-p="${page + 1}" ${page < pages - 1 ? '' : 'disabled'} aria-label="Next page">›</button></nav><label>Show rows <select class="f">${sizes.map(s => `<option ${s === size ? 'selected' : ''}>${s}</option>`).join('')}</select></label>`;
    onPage?.(part);
  };
  $('thead', host).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const c = cols[b.dataset.i]; if (sort === c.key) desc = !desc; else { sort = c.key; desc = !!c.num && c.key !== 'rank'; } page = 0; order(); draw(); say(`Sorted by ${b.textContent.trim()}`); });
  pager.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; page = +b.dataset.p; draw(); host.scrollIntoView({block: 'start'}); });
  pager.addEventListener('change', e => { size = +e.target.value; page = 0; draw(); });
  order(); draw();
  return {set(r, keep) { rows = r; if (!keep) page = 0; order(); draw(); }, get rows() { return list; }};
}

export const seg = (name, items, cur) => `<div class="seg" role="group" data-seg="${name}">${items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
export const onSeg = (root, name, cb) => $(`[data-seg="${name}"]`, root)?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('button', b.parentNode).forEach(x => x.setAttribute('aria-pressed', x === b)); cb(b.dataset.v); });
export const failed = (host, e, retry) => { host.innerHTML = `<div class="msg"><h2>${e.status === 404 ? 'Not found' : 'Could not load this'}</h2><p>${esc(e.message)}</p>${retry ? '<button type="button" class="btn">Try again</button>' : ''}</div>`; $('.btn', host)?.addEventListener('click', retry); };
export const company = (r, link = true) => `<${link ? `a href="/stocks/${encodeURIComponent(r.tv)}"` : 'div'} class="co">${logo(r.logo, r.sym)}<span title="${esc(r.name)}">${esc(r.name)}</span><small>${esc(r.sym)}</small></${link ? 'a' : 'div'}>`;
export function download(name, head, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !Number.isFinite(+s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], {type: 'text/csv'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
