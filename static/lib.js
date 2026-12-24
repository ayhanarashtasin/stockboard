// Shared helpers: formatting, requests, watchlist, live prices, tables.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const icon = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="/icons.svg#${n}"/></svg>`;
export const safeUrl = u => { try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return ''; for (const k of ['ref', 'referral', 'aff', 'aff_id']) x.searchParams.delete(k); return x.href; } catch { return ''; } };

const has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
export const dash = '<span class="mute">--</span>';
export function price(v) {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v);
  const d = a === 0 || a >= 1 ? 2 : a >= 0.01 ? 4 : Math.min(10, 3 - Math.floor(Math.log10(a)));
  return (v < 0 ? '-$' : '$') + a.toLocaleString('en-US', {minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d});
}
export function short(v, sign = '$') {
  if (!has(v)) return '--';
  v = +v; const a = Math.abs(v), p = (v < 0 ? '-' : '') + sign;
  for (const [n, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= n * 0.99995) return p + (a / n).toFixed(2).replace(/\.?0+$/, '') + u;
  return p + a.toFixed(2).replace(/\.00$/, '');
}
export const pctText = v => has(v) ? Math.abs(+v).toFixed(2) + '%' : '--';
export const dir = v => !has(v) || Math.abs(+v) < 0.005 ? '' : +v > 0 ? 'up' : 'down';
export const chg = (v, live = '') => has(v) ? `<span class="chg ${dir(v)}" ${live}><span class="sr">${+v < 0 ? 'down ' : 'up '}</span>${pctText(v)}</span>` : `<span ${live} class="chg mute">--</span>`;
export const ago = ms => { const s = Math.max(0, (Date.now() - ms) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${s / 60 | 0}m ago` : s < 86400 ? `${s / 3600 | 0}h ago` : s < 7 * 86400 ? `${s / 86400 | 0}d ago` : new Date(ms).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'}); };

const CDN = 'https://s2.coinmarketcap.com/static/img';
export const logo = (kind, id, text, size = 24) => id ? `<img class="logo" src="${CDN}/${kind}/64x64/${encodeURIComponent(id)}.png" width="${size}" height="${size}" alt="" loading="lazy" data-t="${esc(String(text || '?').slice(0, 2))}">` : `<span class="logo none" style="width:${size}px;height:${size}px">${esc(String(text || '?').slice(0, 2))}</span>`;
document.addEventListener('error', e => { // broken picture: show letters instead
  const im = e.target; if (im.tagName !== 'IMG') return;
  if (im.classList.contains('spark')) { im.style.visibility = 'hidden'; return; }
  const s = document.createElement('span'); s.className = 'logo none'; s.style.cssText = `width:${im.width}px;height:${im.height}px`; s.textContent = im.dataset.t || ''; im.replaceWith(s);
}, true);
export const spark = r => `<img class="spark ${(r.chg7d ?? 0) >= 0 ? 'up' : 'down'}" src="https://s3.coinmarketcap.com/generated/sparklines/rwa/price/web/7d/${esc(r.id)}.svg" alt="" loading="lazy" width="140" height="44">`;
export const STATUS = {open: 'Market open', closed: 'Market closed', pre_market: 'Pre-market', after_hours: 'After hours', overnight: 'Overnight', 'early-hours': 'Pre-market', 'after-hours': 'After hours', 'pre-market': 'Pre-market'};
export const statusIcon = s => icon(s === 'open' ? 'play' : 'moon', s === 'open' ? 'open' : '');

// ---- requests
export async function api(path, signal) {
  const r = await fetch('/api/' + path, {signal});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Try again.'), {status: r.status});
  return j;
}
let boardCache = null;
export async function board(force) {
  if (!force && boardCache && Date.now() - boardCache.at < 60000 && boardCache.complete) return boardCache;
  const b = await api('board'); b.at = Date.now();
  b.byId = new Map(b.rows.map(r => [r.iid, r])); b.bySlug = new Map(b.rows.map(r => [r.slug, r]));
  return boardCache = b;
}
export const store = { // lists kept in this browser
  get(k) { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('This browser blocks saving'); return false; } },
};
export const say = t => { $('#say').textContent = t; };
export function toast(t) { const e = $('#toast'); e.textContent = t; say(t); e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1800); }
export const copy = async t => { try { await navigator.clipboard.writeText(t); } catch { // plain http on the office network has no clipboard access
  const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } toast('Copied'); };

// ---- watchlist (kept in this browser)
export const watch = {
  get() { try { const v = JSON.parse(localStorage.getItem('watchlist')); return Array.isArray(v) ? v.filter(s => !String(s).startsWith('c:')) : []; } catch { return []; } },
  has(s) { return this.get().includes(s); },
  toggle(s) { const l = this.get(), on = !l.includes(s); try { localStorage.setItem('watchlist', JSON.stringify(on ? [...l, s] : l.filter(x => x !== s))); } catch { toast('This browser blocks saving'); return !on; } toast(on ? 'Added to watchlist' : 'Removed from watchlist'); return on; },
};
export const starBtn = r => `<button type="button" class="starbtn" data-star="${esc(r.slug)}" aria-pressed="${watch.has(r.slug)}" aria-label="Watch ${esc(r.name)}">${icon('star')}</button>`;
document.addEventListener('click', e => {
  const s = e.target.closest('[data-star]'); if (s) { const on = watch.toggle(s.dataset.star); $$(`[data-star="${CSS.escape(s.dataset.star)}"]`).forEach(b => b.setAttribute('aria-pressed', on)); document.dispatchEvent(new Event('watchlist')); }
  const c = e.target.closest('[data-copy]'); if (c) copy(c.dataset.copy);
});

// ---- live prices: one connection per tab, closed while the tab is hidden
let es = null, want = '', onTick = null;
const setDot = on => $('#live-dot')?.classList.toggle('on', on);
function connect() {
  es?.close(); es = null; setDot(false);
  if (!want || document.hidden) return;
  es = new EventSource('/api/live?ids=' + want);
  es.onopen = () => setDot(true); es.onerror = () => { setDot(false); if (es?.readyState === 2) { es = null; setTimeout(() => { if (!es) connect(); }, 5000); } };
  es.onmessage = m => { for (const t of JSON.parse(m.data)) { const r = boardCache?.byId.get(t.i); if (r) { r.price = t.p ?? r.price; r.chg = t.c ?? r.chg; r.mcap = t.m ?? r.mcap; } paint(t); onTick?.(t); } };
}
export function live(ids, cb) { const w = [...new Set(ids.filter(Boolean))].slice(0, 200).join(','); onTick = cb || null; if (w !== want) { want = w; connect(); } }
document.addEventListener('visibilitychange', connect);
function paint(t) {
  for (const e of $$(`[data-p="${t.i}"]`)) if (t.p != null) { const o = +e.dataset.v; const s = price(t.p); if (e.textContent !== s) { e.textContent = s; if (o && o !== t.p) { e.classList.remove('tickup', 'tickdown'); void e.offsetWidth; e.classList.add(t.p > o ? 'tickup' : 'tickdown'); } } e.dataset.v = t.p; }
  if (t.c != null) for (const e of $$(`[data-c="${t.i}"]`)) { e.outerHTML = chg(t.c, `data-c="${t.i}"`); }
  if (t.m != null) for (const e of $$(`[data-m="${t.i}"]`)) e.textContent = short(t.m);
}

// ---- table with sorting and pages
const coll = new Intl.Collator('en', {numeric: true, sensitivity: 'base'});
let tid = 0;
export function table(host, {cols, rows, caption, sort, desc = false, size = 100, sizes = [20, 50, 100], onPage, empty = 'Nothing to show.'}) {
  const id = 't' + ++tid; let page = 0, list = [];
  host.innerHTML = `<div class="tw" tabindex="0" role="region" aria-labelledby="${id}"><table><caption class="sr" id="${id}">${esc(caption)}</caption><thead><tr>${cols.map((c, i) => `<th scope="col" class="${c.num ? 'num' : ''} ${c.pin ? 'pin' : ''}" ${c.tip ? `title="${esc(c.tip)}"` : ''}>${c.val ? `<button type="button" data-i="${i}" aria-description="Sortable">${c.label}</button>` : c.label}</th>`).join('')}</tr></thead><tbody></tbody></table></div><div class="pager"></div>`;
  const body = $('tbody', host), pager = $('.pager', host), ths = $$('th', host);
  const order = () => {
    const c = cols.find(c => c.key === sort); ths.forEach((h, i) => cols[i] === c ? h.setAttribute('aria-sort', desc ? 'descending' : 'ascending') : h.removeAttribute('aria-sort'));
    if (!c?.val) { list = rows; return; }
    const f = desc ? -1 : 1; // rows without a value always go last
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
  $('thead', host).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const c = cols[b.dataset.i]; if (sort === c.key) desc = !desc; else { sort = c.key; desc = !!c.num && c.key !== 'rank'; } page = 0; order(); draw(); say(`Sorted by ${b.textContent.trim()}, ${desc ? 'descending' : 'ascending'}, ${list.length} rows`); });
  pager.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; page = +b.dataset.p; draw(); host.scrollIntoView({block: 'start'}); });
  pager.addEventListener('change', e => { size = +e.target.value; page = 0; draw(); });
  order(); draw();
  return {set(r, keep) { rows = r; if (!keep) page = 0; order(); draw(); }, get rows() { return list; }};
}
export const seg = (name, items, cur) => `<div class="seg" role="group" data-seg="${name}">${items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
export const onSeg = (root, name, cb) => $(`[data-seg="${name}"]`, root)?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('button', b.parentNode).forEach(x => x.setAttribute('aria-pressed', x === b)); cb(b.dataset.v); });
export const failed = (host, e, retry) => { host.innerHTML = `<div class="msg"><h2>${e.status === 404 ? 'Not found' : 'Could not load this'}</h2><p>${esc(e.message)}</p>${retry ? '<button type="button" class="btn">Try again</button>' : ''}</div>`; $('.btn', host)?.addEventListener('click', retry); };
export const company = (r, link = true) => `<${link ? `a href="/stocks/${encodeURIComponent(r.slug)}"` : 'div'} class="co">${logo('rwa', r.id, r.sym)}<span title="${esc(r.name)}">${esc(r.name)}</span><small>${esc(r.sym)}</small></${link ? 'a' : 'div'}>`;
export function download(name, head, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !Number.isFinite(+s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], {type: 'text/csv'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
