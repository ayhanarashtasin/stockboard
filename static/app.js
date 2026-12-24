import {$, $$, esc, api, board, store, toast, live, logo, price, chg, failed, watch, STATUS} from './lib.js';

const ROUTES = [
  [/^\/$/, './pages/today.js'], [/^\/stocks$/, './pages/markets.js', {tab: 'top'}], [/^\/(watchlist|gainers|losers|active)$/, './pages/markets.js'],
  [/^\/(convert|portfolio|alerts)$/, './pages/yours.js'],
  [/^\/tokens$/, './pages/tokens.js'], [/^\/onchain$/, './pages/onchain.js'], [/^\/heatmap$/, './pages/heatmap.js'],
  [/^\/compare$/, './pages/compare.js'], [/^\/stocks\/([^/]+)$/, './pages/stock.js'],
];
const main = $('#main');
let leave = null, turn = 0, first = true;

async function show() {
  show.at = location.pathname + location.search;
  const mine = ++turn, path = location.pathname.replace(/(.)\/$/, '$1');
  leave?.abort(); leave = new AbortController(); live([]);
  const signal = leave.signal;
  $$('.menu a').forEach(a => { const h = a.getAttribute('href'); const on = path === h || (h === '/stocks' && path.startsWith('/stocks/')); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const hit = ROUTES.map(([re, file, args]) => { const m = path.match(re); return m && {file, args: args || {tab: m[1], slug: m[1] && safeDecode(m[1])}}; }).find(Boolean);
  openRail(false);
  if (!first) { scrollTo(0, 0); main.focus({preventScroll: true}); }
  first = false;
  if (!hit) { document.title = 'Not found | StockBoard'; return failed(main, {status: 404, message: 'There is no page at this address.'}); }
  main.innerHTML = '<div class="msg">Loading…</div>';
  try {
    const page = await import(hit.file); if (mine !== turn) return;
    await page.default(main, hit.args, signal);
  } catch (e) { if (mine === turn && e.name !== 'AbortError') { if (e.status !== 404) console.error(e); failed(main, e, e.status === 404 ? null : show); } }
}
const rail = $('#rail'), menuBtn = $('#menu-btn');
function openRail(on) { rail.classList.toggle('open', on); menuBtn.setAttribute('aria-expanded', on); }
menuBtn.onclick = e => { e.stopPropagation(); openRail(!rail.classList.contains('open')); if (rail.classList.contains('open')) $('a', rail).focus({preventScroll: true}); };
document.addEventListener('click', e => { if (rail.classList.contains('open') && !rail.contains(e.target)) openRail(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && rail.classList.contains('open')) { openRail(false); menuBtn.focus(); } });
export function go(url, replace) { history[replace ? 'replaceState' : 'pushState'](null, '', url); show(); }
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); search.open && search.close(); go(a.getAttribute('href'));
});
addEventListener('popstate', () => { if (location.pathname + location.search !== show.at) show(); }); // in-page # links also fire this

// ---- search
const search = $('#search'), q = $('#search-q'), res = $('#search-r'); let pick = 0;
let findRun = 0;
async function find() {
  const mine = ++findRun; let b; try { b = await board(); } catch (e) { res.innerHTML = `<div class="msg">${esc(e.message)}</div>`; return; }
  if (mine !== findRun) return;
  const t = q.value.trim().toLowerCase();
  const all = b.rows.map(r => ({n: r.name, s: r.sym, rank: r.rank, p: r.price, c: r.chg, href: '/stocks/' + encodeURIComponent(r.slug), pic: logo('rwa', r.id, r.sym), key: r.slug}));
  const score = r => { const s = (r.s || '').toLowerCase(), n = (r.n || '').toLowerCase(); return s === t || n === t ? 0 : s.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(' ' + t) ? 3 : n.includes(t) || s.includes(t) ? 4 : 9; };
  const saved = new Set(watch.get()), w = all.filter(r => saved.has(r.key));
  const list = t ? all.map(r => [score(r), r]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || (x[1].rank ?? 1e9) - (y[1].rank ?? 1e9)).slice(0, 14).map(x => x[1]) : (w.length ? w : all).slice(0, 8);
  pick = 0;
  res.innerHTML = list.length ? `<h3>${t ? 'Matches' : w.length ? 'Your watchlist' : 'Largest stocks'}</h3>` + list.map((r, i) => `<a href="${r.href}" class="${i ? '' : 'on'}">${r.pic}<span><b>${esc(r.n)}</b> <span class="mute">${esc(r.s)}</span></span><span>${price(r.p)} ${chg(r.c)}</span></a>`).join('') : `<div class="msg">Nothing matches “${esc(q.value)}”.</div>`;
}
const openSearch = () => { if (search.open) return; q.value = ''; search.showModal(); q.focus(); find(); };
$('#open-search').onclick = openSearch; $('#close-search').onclick = () => search.close(); q.oninput = find;
q.onkeydown = e => { const a = $$('a', res); if (!a.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); a[pick]?.classList.remove('on'); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + a.length) % a.length; a[pick].classList.add('on'); a[pick].scrollIntoView({block: 'nearest'}); } else if (e.key === 'Enter') { e.preventDefault(); a[pick]?.click(); } };
if (!('closedBy' in HTMLDialogElement.prototype)) search.addEventListener('click', e => { if (e.target !== search) return; const r = search.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) search.close(); });
addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); openSearch(); } });

// ---- theme: a second click that matches the system goes back to following it
const meta = $('meta[name="color-scheme"]'), sys = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => meta.content === 'dark' || (meta.content !== 'light' && sys.matches);
$('#theme').onclick = () => { const next = isDark() ? 'light' : 'dark', follow = (next === 'dark') === sys.matches; meta.content = follow ? 'light dark' : next; try { follow ? localStorage.removeItem('color-scheme') : localStorage.setItem('color-scheme', next); } catch {} dispatchEvent(new Event('theme')); };
sys.addEventListener('change', () => dispatchEvent(new Event('theme')));
addEventListener('storage', e => { if (e.key === 'color-scheme') { meta.content = e.newValue ?? 'light dark'; dispatchEvent(new Event('theme')); } if (e.key === 'watchlist') document.dispatchEvent(new Event('watchlist')); });

// ---- bottom bar
async function bar() {
  if (document.hidden) return;
  try {
    const h = await api('health'), on = $('#live-dot')?.classList.contains('on');
    $('#bar').innerHTML = `<span>Stocks <b>${h.stocks.toLocaleString('en-US')}</b></span><span>Stock tokens <b>${h.tokens.toLocaleString('en-US')}</b></span><span class="end"><i class="dot ${on ? 'on' : ''}" id="live-dot"></i>Live prices</span><span>List updated ${new Date(h.stocksUpdated * 1000).toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}</span><span>Data from CoinMarketCap. Not affiliated.</span>`;
  } catch {}
}
bar(); setInterval(bar, 60000);

// ---- price alerts: checked while any StockBoard tab is open
async function checkAlerts() {
  const list = store.get('alerts'); if (!list.some(a => !a.hit)) return;
  try {
    const b = await board(); let changed = false;
    for (const a of list) { if (a.hit) continue; const r = b.bySlug.get(a.key); if (r?.price == null) continue;
      if (a.dir === 'above' ? r.price >= a.at : r.price <= a.at) { a.hit = Date.now(); changed = true; const text = `${r.name} is ${a.dir} ${price(a.at)}, now ${price(r.price)}`; toast(text); try { if (window.Notification?.permission === 'granted') new Notification('StockBoard', {body: text}); } catch {} } }
    if (changed) { const hits = new Map(list.filter(a => a.hit).map(a => [a.id, a.hit])); store.set('alerts', store.get('alerts').map(a => hits.has(a.id) ? {...a, hit: hits.get(a.id)} : a)); document.dispatchEvent(new Event('alerts')); }
  } catch {}
}
setTimeout(checkAlerts, 5000); setInterval(checkAlerts, 60000);
show();
