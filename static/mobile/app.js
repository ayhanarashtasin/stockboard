import {$, $$, esc, api, board, addRows, store, toast, live, icon, price, prefs, openSheet, closeSheet} from './lib.js';

const ROUTES = [
  [/^\/$/, './pages/markets.js', {tab: 'top'}],
  [/^\/stocks$/, './pages/markets.js', {tab: 'top'}],
  [/^\/watchlist$/, './pages/markets.js', {tab: 'watchlists'}],
  [/^\/active$/, './pages/markets.js', {tab: 'trending'}],
  [/^\/(trending|watchlists|gainers|losers|overview|exchanges)$/, './pages/markets.js'],
  [/^\/stocks\/(.+)$/, './pages/stock.js'],
  [/^\/search$/, './pages/search.js'],
  [/^\/portfolio$/, './pages/portfolio.js'],
  [/^\/heatmap$/, './pages/heatmap.js'],
  [/^\/(tools|alerts|convert)$/, './pages/yours.js'],
  [/^\/compare$/, './pages/compare.js'],
];

const main = $('#main');
const appbar = $('#appbar');
let leave = null, turn = 0;

// ---- Theme management (Light | Dark | System)
const sysDark = matchMedia('(prefers-color-scheme: dark)');
export function themeMode() {
  const v = localStorage.getItem('theme-mode');
  return v === 'light' || v === 'dark' ? v : 'system';
}
export function isDark() {
  const m = themeMode();
  return m === 'dark' || (m === 'system' && sysDark.matches);
}
export function setTheme(mode) {
  const root = document.documentElement;
  const meta = $('meta[name="color-scheme"]');
  if (mode === 'light' || mode === 'dark') {
    root.dataset.theme = mode;
    if (meta) meta.content = mode;
    try { localStorage.setItem('theme-mode', mode); } catch {}
  } else {
    delete root.dataset.theme;
    if (meta) meta.content = 'light dark';
    try { localStorage.removeItem('theme-mode'); } catch {}
  }
  dispatchEvent(new Event('theme'));
}
sysDark.addEventListener('change', () => dispatchEvent(new Event('theme')));

// ---- Top App Bar renderer
export function setAppBar(html) {
  appbar.innerHTML = `<div class="appbar-in">${html}</div>`;
}

export function defaultAppBar(title = 'Markets') {
  const unread = store.get('alerts').some(a => a.hit && !a.seen);
  setAppBar(`
    <h1 class="appbar-title">${esc(title)}</h1>
    <div class="appbar-actions">
      <a href="/alerts" class="icon-hit" aria-label="Price alerts">${icon('bell')}${unread ? '<i class="badge-dot"></i>' : ''}</a>
      <a href="/search" class="icon-hit" aria-label="Search stocks">${icon('search')}</a>
      <button type="button" class="avatar-btn" id="open-drawer" aria-label="Menu and theme">SB<i class="live-ind" id="live-dot"></i></button>
    </div>
  `);
  $('#open-drawer')?.addEventListener('click', openDrawer);
}

// ---- Right Slide-Over Profile / Settings Drawer (exact CMC mobile drawer)
const drawer = $('#drawer'), drawerBg = $('#drawer-backdrop');
export function closeDrawer() {
  drawer.classList.remove('open'); drawerBg.classList.remove('open');
  setTimeout(() => { if (!drawer.classList.contains('open')) { drawer.hidden = true; drawerBg.hidden = true; } }, 220);
}
drawerBg?.addEventListener('click', closeDrawer);

export async function openDrawer() {
  const mode = themeMode(), cur = prefs.currency();
  let h = null;
  try { h = await api('health'); } catch {}
  const activeAlerts = store.get('alerts').filter(a => !a.hit).length;
  drawer.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
      <div class="avatar-btn" style="width:46px;height:46px;font-size:17px">SB</div>
      <div style="min-width:0;flex:1">
        <div style="font-size:19px;font-weight:700;letter-spacing:-.02em">StockBoard</div>
        <div class="mute" style="font-size:12px">TradingView Real Stocks · Live</div>
      </div>
      <button type="button" class="icon-hit" id="close-drawer" aria-label="Close">${icon('x')}</button>
    </div>

    <div class="drawer-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
      <div>
        <div style="font-size:12.5px;font-weight:700;display:flex;align-items:center;gap:6px">
          <span class="sess-tag open">LIVE</span> Extended Hours ON
        </div>
        <div class="mute" style="font-size:11.5px;margin-top:3px">
          ${h ? `${h.stocks.toLocaleString('en-US')} real stocks · Pre & After-hours default` : 'Pre-market & after-hours enabled by default'}
        </div>
      </div>
    </div>

    <div class="drawer-quick">
      <a href="/alerts"><span class="dq-ico" style="background:var(--pre-bg);color:var(--pre)">${icon('bell')}</span>Price Alert${activeAlerts ? ` (${activeAlerts})` : ''}</a>
      <a href="/convert"><span class="dq-ico" style="background:var(--blue-bg);color:var(--blue)">${icon('calc')}</span>Converter</a>
      <a href="/compare"><span class="dq-ico" style="background:var(--up-bg);color:var(--up)">${icon('compare')}</span>Compare</a>
      <a href="/heatmap"><span class="dq-ico" style="background:var(--ah-bg);color:var(--ah)">${icon('heatmap')}</span>Heatmap</a>
    </div>

    <div class="drawer-card">
      <div class="drawer-row">
        <span style="font-weight:600">Theme</span>
        <div class="seg" id="dr-theme">
          <button type="button" data-v="light" aria-pressed="${mode === 'light'}">Light</button>
          <button type="button" data-v="dark" aria-pressed="${mode === 'dark'}">Dark</button>
          <button type="button" data-v="system" aria-pressed="${mode === 'system'}">System</button>
        </div>
      </div>
      <div class="drawer-row">
        <div>
          <div style="font-weight:600">Currency</div>
          <div class="mute" style="font-size:11px">For non-US exchanges</div>
        </div>
        <div class="seg" id="dr-cur" style="width:144px">
          <button type="button" data-v="usd" aria-pressed="${cur === 'usd'}">USD</button>
          <button type="button" data-v="native" aria-pressed="${cur === 'native'}">Native</button>
        </div>
      </div>
    </div>

    <div class="drawer-card">
      <a href="/exchanges" class="drawer-row" style="padding:8px 0">
        <span style="font-weight:600">Global Exchanges</span>
        <span class="mute" style="display:inline-flex;align-items:center;gap:4px;font-size:13px">NASDAQ, NYSE, LSE… ${icon('chev-right')}</span>
      </a>
      <a href="/watchlists" class="drawer-row" style="padding:8px 0">
        <span style="font-weight:600">My Watchlists</span>
        <span class="mute">${icon('chev-right')}</span>
      </a>
      <a href="/portfolio" class="drawer-row" style="padding:8px 0">
        <span style="font-weight:600">Portfolio Tracker</span>
        <span class="mute">${icon('chev-right')}</span>
      </a>
    </div>

    <p class="mute" style="font-size:11.5px;text-align:center;margin-top:14px;line-height:1.5">
      Real stocks from NASDAQ, NYSE, AMEX &amp; 50+ global exchanges via TradingView.<br>
      No crypto exchanges. No tokenized stocks.
    </p>
  `;
  $('#close-drawer', drawer).onclick = closeDrawer;
  $('#dr-theme', drawer).onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    setTheme(b.dataset.v);
    $$('#dr-theme button', drawer).forEach(x => x.setAttribute('aria-pressed', x === b));
  };
  $('#dr-cur', drawer).onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    prefs.setCurrency(b.dataset.v);
    $$('#dr-cur button', drawer).forEach(x => x.setAttribute('aria-pressed', x === b));
    toast(b.dataset.v === 'usd' ? 'Showing all prices in USD' : 'Showing native exchange currencies');
  };
  drawerBg.hidden = false; drawer.hidden = false;
  requestAnimationFrame(() => { drawerBg.classList.add('open'); drawer.classList.add('open'); });
}

// ---- Router
function setActiveNav(path) {
  const tab = path.startsWith('/heatmap') ? 'heatmap'
    : path.startsWith('/search') ? 'search'
    : path.startsWith('/portfolio') ? 'portfolio'
    : /^\/(tools|alerts|convert|compare)/.test(path) ? 'tools'
    : 'markets';
  $$('#tabbar a').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}

async function show() {
  show.at = location.pathname + location.search;
  const mine = ++turn;
  const path = location.pathname.replace(/(.)\/$/, '$1');
  leave?.abort();
  leave = new AbortController();
  live([]);
  closeSheet();
  closeDrawer();
  setActiveNav(path);
  const signal = leave.signal;
  const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };

  const hit = ROUTES.map(([re, file, args]) => {
    const m = path.match(re);
    return m && {file, args: args || {tab: m[1], tv: m[1] && safeDecode(m[1])}};
  }).find(Boolean);

  scrollTo(0, 0);
  if (!hit) {
    defaultAppBar('Not found');
    main.innerHTML = `<div class="msg"><h2>Page not found</h2><p>There is no screen at this address.</p><br><a href="/" class="btn-soft">Back to Markets</a></div>`;
    return;
  }

  main.innerHTML = `<div class="msg" style="padding:64px 16px">Loading live prices…</div>`;
  try {
    const page = await import(hit.file);
    if (mine !== turn) return;
    await page.default(main, hit.args, signal);
  } catch (e) {
    if (mine === turn && e.name !== 'AbortError') {
      console.error(e);
      main.innerHTML = `<div class="msg"><h2>Could not load</h2><p>${esc(e.message)}</p><br><button type="button" class="btn-soft" id="retry-btn">Try again</button></div>`;
      $('#retry-btn', main)?.addEventListener('click', show);
    }
  }
}

export function go(url, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  show();
}

document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
addEventListener('popstate', () => {
  if (location.pathname + location.search !== show.at) show();
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSheet(); closeDrawer(); }
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) {
    e.preventDefault(); go('/search');
  }
});

// ---- Background price alerts monitor
async function checkAlerts() {
  let list = store.get('alerts');
  if (!list.some(a => !a.hit)) return;
  try {
    const b = await board();
    await addRows(b, list.filter(a => !a.hit).map(a => a.tv));
    list = store.get('alerts'); // it may have changed during the wait
    let changed = false;
    for (const a of list) {
      if (a.hit) continue;
      const r = b.byTv.get(a.tv);
      if (r?.price == null) continue;
      if (a.dir === 'above' ? r.price >= a.at : r.price <= a.at) {
        a.hit = Date.now(); changed = true;
        const msg = `${r.sym} (${r.ex}) is ${a.dir} ${price(a.at, r.cur)}, now ${price(r.price, r.cur)}`;
        toast(msg);
        try { if (window.Notification?.permission === 'granted') new Notification('StockBoard Price Alert', {body: msg}); } catch {}
      }
    }
    if (changed) {
      store.set('alerts', list);
      document.dispatchEvent(new Event('alerts'));
    }
  } catch {}
}
setTimeout(checkAlerts, 4000);
setInterval(checkAlerts, 45000);

show();
