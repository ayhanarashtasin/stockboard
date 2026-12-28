import { $, board, addRows, store, toast, live, price, failed } from './lib.js';

import { marketRoutes, marketLoading, closeOverlays } from './markets/ui.js';
import { header, closeMenus } from './header.js';
export { isDark } from './header.js';
import { siteFooter } from './footer.js';
import { setupSearch } from './search.js';
header();
siteFooter(go);
const openSearch = setupSearch();
const ROUTES = [
  ...marketRoutes,
  [/^\/portfolio$/, './pages/portfolio.js'],
  [/^\/(convert|alerts|tools)$/, './pages/yours.js'],
  [/^\/heatmap$/, './pages/heatmap.js'],
  [/^\/compare$/, './pages/compare.js'],
  [/^\/search$/, './markets/index.js', { tab: 'top', openSearch: true }],
  [/^\/stocks\/(.+)$/, './pages/stock.js'],
];

const main = $('#main');
let leave = null,
  turn = 0,
  first = true;

history.scrollRestoration = 'manual';
async function show(restore = false) {
  const previous = restore ? history.state : null;
  const mine = ++turn,
    path = location.pathname.replace(/(.)\/$/, '$1');
  leave?.abort();
  leave = new AbortController();
  live([]);
  const signal = leave.signal;
  closeOverlays();
  closeMenus();
  if ($('#search').open) $('#search').close();
  const safeDecode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const hit = ROUTES.map(([re, file, args]) => {
    const m = path.match(re);
    if (!m) return null;
    if (args) return { file, args };
    const t = m[1];
    return { file, args: { tab: t === 'tools' ? 'convert' : t, tv: t && safeDecode(t) } };
  }).find(Boolean);

  if (!first) {
    scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  first = false;
  if (!hit) {
    document.title = 'Not found | StockMarketCap';
    return failed(main, { status: 404, message: 'There is no page at this address.' });
  }
  main.innerHTML = hit.file.includes('/markets/') ? marketLoading() : '<div class="msg">Loading…</div>';
  try {
    const page = await import(hit.file);
    if (mine !== turn) return;
    await page.default(main, hit.args, signal);
    if (signal.aborted) return;
    if (previous?.scrollY) scrollTo(0, previous.scrollY);
    if (previous?.tableX && $('.rank-scroll', main)) $('.rank-scroll', main).scrollLeft = previous.tableX;
    if (hit.args.openSearch) openSearch();
  } catch (e) {
    if (mine === turn && e.name !== 'AbortError') {
      if (e.status !== 404) console.error(e);
      failed(main, e, e.status === 404 ? null : () => show());
    }
  }
}

export function go(url, replace = false) {
  if (!replace) history.replaceState({ scrollY, tableX: $('.rank-scroll', main)?.scrollLeft || 0 }, '');
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  void show();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
addEventListener('popstate', () => show(true));

// ---- price alerts
async function checkAlerts() {
  let list = store.get('alerts');
  if (!list.some((a) => !a.hit)) return;
  try {
    const b = await board();
    let changed = false;
    await addRows(
      b,
      list.filter((a) => !a.hit).map((a) => a.tv)
    );
    list = store.get('alerts'); // it may have changed during the wait
    for (const a of list) {
      if (a.hit) continue;
      const r = b.byTv.get(a.tv);
      if (r?.price == null) continue;
      if (a.dir === 'above' ? r.price >= a.at : r.price <= a.at) {
        a.hit = Date.now();
        changed = true;
        const text = `${r.name} (${r.sym}) is ${a.dir} ${price(a.at, r.cur)}, now ${price(r.price, r.cur)}`;
        toast(text);
        try {
          if (window.Notification?.permission === 'granted')
            new Notification('StockMarketCap', { body: text });
        } catch {}
      }
    }
    if (changed) {
      store.set('alerts', list);
      document.dispatchEvent(new Event('alerts'));
    }
  } catch {}
}
setTimeout(checkAlerts, 5000);
setInterval(checkAlerts, 60000);
void show();
