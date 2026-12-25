import {$, $$, esc, api, board, addRows, store, toast, live, logo, price, chg, failed, watch} from './lib.js';

const ROUTES = [
  [/^\/$/, './pages/today.js'],
  [/^\/overview$/, './pages/today.js'],
  [/^\/(stocks|exchanges)$/, './pages/markets.js', {tab: 'top'}],
  [/^\/(watchlist|watchlists|gainers|losers|active|trending)$/, './pages/markets.js'],
  [/^\/(convert|portfolio|alerts|tools)$/, './pages/yours.js'],
  [/^\/heatmap$/, './pages/heatmap.js'],
  [/^\/compare$/, './pages/compare.js'],
  [/^\/search$/, './pages/markets.js', {tab: 'top', openSearch: true}],
  [/^\/stocks\/(.+)$/, './pages/stock.js'],
];

const main = $('#main');
let leave = null, turn = 0, first = true;

async function show() {
  show.at = location.pathname + location.search;
  const mine = ++turn, path = location.pathname.replace(/(.)\/$/, '$1');
  leave?.abort(); leave = new AbortController(); live([]);
  const signal = leave.signal;
  $$('.menu a').forEach(a => {
    const h = a.getAttribute('href');
    const on = path === h || (h === '/stocks' && path.startsWith('/stocks/')) || (h === '/watchlist' && path === '/watchlists');
    on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };
  const hit = ROUTES.map(([re, file, args]) => {
    const m = path.match(re);
    if (!m) return null;
    if (args) return {file, args};
    const t = m[1];
    return {file, args: {tab: t === 'watchlists' ? 'watchlist' : t === 'trending' ? 'active' : t === 'tools' ? 'convert' : t, tv: t && safeDecode(t)}};
  }).find(Boolean);
  openRail(false);
  if (!first) { scrollTo(0, 0); main.focus({preventScroll: true}); }
  first = false;
  if (!hit) { document.title = 'Not found | StockBoard'; return failed(main, {status: 404, message: 'There is no page at this address.'}); }
  main.innerHTML = '<div class="msg">Loading…</div>';
  try {
    const page = await import(hit.file);
    if (mine !== turn) return;
    await page.default(main, hit.args, signal);
    if (hit.args.openSearch) openSearch();
  } catch (e) {
    if (mine === turn && e.name !== 'AbortError') {
      if (e.status !== 404) console.error(e);
      failed(main, e, e.status === 404 ? null : show);
    }
  }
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
addEventListener('popstate', () => { if (location.pathname + location.search !== show.at) show(); });

// ---- desktop search dialog
const search = $('#search'), q = $('#search-q'), res = $('#search-r');
let pick = 0, findRun = 0;
async function find() {
  const mine = ++findRun; let b;
  try { b = await board(); } catch (e) { res.innerHTML = `<div class="msg">${esc(e.message)}</div>`; return; }
  if (mine !== findRun) return;
  const t = q.value.trim().toLowerCase();
  const all = b.rows.map(r => ({n: r.name, s: r.sym, ex: r.ex, cur: r.cur, rank: r.rank, p: r.price, c: r.chg, href: '/stocks/' + encodeURIComponent(r.tv), pic: logo(r.logo, r.sym), key: r.tv}));
  const score = r => {
    const s = (r.s || '').toLowerCase(), n = (r.n || '').toLowerCase();
    return s === t || n === t || r.key.toLowerCase() === t ? 0 : s.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(' ' + t) ? 3 : n.includes(t) || s.includes(t) ? 4 : 9;
  };
  const saved = new Set(watch.get()), w = all.filter(r => saved.has(r.key));
  const list = t ? all.map(r => [score(r), r]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || (x[1].rank ?? 1e9) - (y[1].rank ?? 1e9)).slice(0, 14).map(x => x[1]) : (w.length ? w : all).slice(0, 8);
  pick = 0;
  res.innerHTML = list.length ? `<h3>${t ? 'Matches' : w.length ? 'Your watchlist' : 'Largest stocks'}</h3>` + list.map((r, i) => `<a href="${r.href}" class="${i ? '' : 'on'}">${r.pic}<span><b>${esc(r.n)}</b> <span class="mute">${esc(r.s)} · ${esc(r.ex)}</span></span><span>${price(r.p, r.cur)} ${chg(r.c)}</span></a>`).join('') : `<div class="msg">Nothing matches “${esc(q.value)}”.</div>`;
}
const openSearch = () => { if (search.open) return; q.value = ''; search.showModal(); q.focus(); find(); };
$('#open-search').onclick = openSearch;
$('#close-search').onclick = () => search.close();
q.oninput = find;
q.onkeydown = e => {
  const a = $$('a', res); if (!a.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); a[pick]?.classList.remove('on'); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + a.length) % a.length; a[pick].classList.add('on'); a[pick].scrollIntoView({block: 'nearest'}); }
  else if (e.key === 'Enter') { e.preventDefault(); a[pick]?.click(); }
};
if (!('closedBy' in HTMLDialogElement.prototype)) search.addEventListener('click', e => { if (e.target !== search) return; const r = search.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) search.close(); });
addEventListener('keydown', e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); openSearch(); } });

// ---- theme (keeps exact previous light-dark mechanism)
const meta = $('meta[name="color-scheme"]'), sys = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => meta.content === 'dark' || (meta.content !== 'light' && sys.matches);
$('#theme').onclick = () => {
  const next = isDark() ? 'light' : 'dark', follow = (next === 'dark') === sys.matches;
  meta.content = follow ? 'light dark' : next;
  try { follow ? localStorage.removeItem('color-scheme') : localStorage.setItem('color-scheme', next); } catch {}
  dispatchEvent(new Event('theme'));
};
sys.addEventListener('change', () => dispatchEvent(new Event('theme')));
addEventListener('storage', e => {
  if (e.key === 'color-scheme') { meta.content = e.newValue ?? 'light dark'; dispatchEvent(new Event('theme')); }
  if (e.key === 'cmc_watchlists') document.dispatchEvent(new Event('watchlist'));
});

// ---- bottom bar
async function bar() {
  if (document.hidden) return;
  try {
    const h = await api('health'), on = $('#live-dot')?.classList.contains('on');
    $('#bar').innerHTML = `<span>Stocks <b>${h.stocks.toLocaleString('en-US')}</b></span><span>Extended hours <b>Pre &amp; After-hours ON</b></span><span class="end"><i class="dot ${on ? 'on' : ''}" id="live-dot"></i>Live prices</span><span>List updated ${new Date(h.stocksUpdated * 1000).toLocaleString('en-US', {...(h.savedList && {month: 'short', day: 'numeric'}), hour: '2-digit', minute: '2-digit'})}</span><span>Real exchanges via TradingView.</span>`;
  } catch {}
}
bar(); setInterval(bar, 60000);

// ---- price alerts
async function checkAlerts() {
  let list = store.get('alerts'); if (!list.some(a => !a.hit)) return;
  try {
    const b = await board(); let changed = false;
    await addRows(b, list.filter(a => !a.hit).map(a => a.tv));
    list = store.get('alerts'); // it may have changed during the wait
    for (const a of list) {
      if (a.hit) continue;
      const r = b.byTv.get(a.tv); if (r?.price == null) continue;
      if (a.dir === 'above' ? r.price >= a.at : r.price <= a.at) {
        a.hit = Date.now(); changed = true;
        const text = `${r.name} (${r.sym}) is ${a.dir} ${price(a.at, r.cur)}, now ${price(r.price, r.cur)}`;
        toast(text);
        try { if (window.Notification?.permission === 'granted') new Notification('StockBoard', {body: text}); } catch {}
      }
    }
    if (changed) { store.set('alerts', list); document.dispatchEvent(new Event('alerts')); }
  } catch {}
}
setTimeout(checkAlerts, 5000); setInterval(checkAlerts, 60000);
show();
