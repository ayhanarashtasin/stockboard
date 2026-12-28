import { $, $$, icon, receivingTicks, prefs, short, chg, indexPrice } from './core.js';
import { summary, overview } from './markets/data.js';
import { snapshotNote } from './markets/ui.js';

const menus = [
  [
    'Markets',
    '/',
    [
      [
        'Stocks',
        [
          ['markets', 'Stock Rankings', '/'],
          ['tools', 'Sectors', '/sectors'],
          ['clock', 'Extended Hours', '/extended'],
          ['globe', 'Stock Exchanges', '/exchanges'],
          ['portfolio', 'Dividends', '/dividends'],
        ],
      ],
      [
        'Market Data',
        [
          ['glance', 'Overview', '/overview'],
          ['line', 'World Indices', '/indices'],
          ['heatmap', 'Stock Heatmap', '/heatmap'],
          ['compare', 'Compare Stocks', '/compare'],
          ['filter', 'Screener', '/?filters=open'],
        ],
      ],
      [
        'Leaderboards',
        [
          ['flame', 'Trending Stocks', '/trending'],
          ['trend', 'Gainers', '/gainers'],
          ['trend', 'Losers', '/losers'],
          ['line', 'Most Active', '/active'],
          ['clock', 'Recently Viewed', '/recent'],
        ],
      ],
    ],
  ],
  [
    'Dashboards',
    '/overview',
    [
      [
        'Market data',
        [
          ['glance', 'Market overview', '/overview'],
          ['line', 'World indices', '/indices'],
          ['heatmap', 'Stock heatmap', '/heatmap'],
          ['compare', 'Compare stocks', '/compare'],
        ],
      ],
    ],
  ],
  [
    'Screener',
    '/?filters=open',
    [
      [
        'Stock screener',
        [
          ['filter', 'All filters', '/?filters=open'],
          ['trend', '52-week highs', '/highs'],
          ['line', '52-week lows', '/lows'],
          ['portfolio', 'Dividend stocks', '/dividends'],
        ],
      ],
    ],
  ],
  [
    'Exchanges',
    '/exchanges',
    [
      [
        'Exchanges',
        [
          ['globe', 'All exchanges', '/exchanges'],
          ['glance', 'Nasdaq', '/?exchange=NASDAQ'],
          ['glance', 'NYSE', '/?exchange=NYSE'],
          ['globe', 'International stocks', '/?region=global'],
        ],
      ],
    ],
  ],
  [
    'News',
    '/news',
    [
      [
        'Latest',
        [
          ['news', 'Top stock news', '/news'],
          ['star', 'Watchlist news', '/news?list=watchlist'],
        ],
      ],
    ],
  ],
  [
    'Tools',
    '/compare',
    [
      [
        'Tools',
        [
          ['compare', 'Compare stocks', '/compare'],
          ['calc', 'Converter', '/convert'],
          ['bell', 'Price alerts', '/alerts'],
          ['clock', 'Recently viewed', '/recent'],
        ],
      ],
    ],
  ],
];

const links = (items) => items.map(([i, label, href]) => `<a href="${href}">${icon(i)}${label}</a>`).join('');
const group = ([label, url, sections]) => `<div class="nav-group${url ? '' : ' compact-nav'}">
  ${url ? `<a class="nav-trigger" href="${url}">${label}</a>` : `<button class="nav-trigger" type="button">${label} ${icon('chev-down')}</button>`}
  <div class="nav-drop">${sections.map(([title, items]) => `<section><h3>${title}</h3>${links(items)}</section>`).join('')}</div>
</div>`;

export function header() {
  const toggle = (key, labels) =>
    `<div class="setting-row"><strong>${key}</strong><div class="seg" data-choose="${key}">${labels.map((v) => `<button type="button" data-value="${v.toLowerCase()}">${v}</button>`).join('')}</div></div>`;
  $('#appbar').innerHTML =
    `<a class="brand" href="/" aria-label="StockMarketCap home">${icon('brand')}StockMarketCap</a>
    <nav class="site-nav" aria-label="Primary navigation">${menus.map(group).join('')}${group(['More', '', [...menus[4][2], ...menus[5][2]]])}</nav>
    <div class="tools">
      <a href="/portfolio" aria-label="Portfolio" class="quiet">${icon('portfolio')}<span>Portfolio</span></a>
      <a href="/watchlist" aria-label="Watchlist" class="quiet">${icon('star')}<span>Watchlist</span></a>
      <button type="button" class="searchbtn" id="open-search" aria-label="Search stocks">${icon('search')}<span>Search</span><kbd>/</kbd></button>
      <button type="button" class="iconbtn" id="theme" title="Change theme" aria-label="Change theme"></button>
      <a href="/alerts" class="alert-link">${icon('bell')} Alerts</a>
      <button type="button" id="menu-btn" popovertarget="settings" aria-label="Menu and preferences">${icon('menu')}<span>${icon('user')}</span></button>
    </div>
    <aside id="settings" class="nav-drop" popover="auto" aria-label="Preferences">
      <section>${links([
        ['portfolio', 'Portfolio', '/portfolio'],
        ['star', 'Watchlist', '/watchlist'],
        ['bell', 'Price alerts', '/alerts'],
        ['news', 'Top news', '/news'],
        ['heatmap', 'Heatmap', '/heatmap'],
        ['compare', 'Compare stocks', '/compare'],
        ['calc', 'Converter', '/convert'],
      ])}</section>
      ${toggle('Theme', ['Light', 'Dark', 'System'])}${toggle('Prices', ['USD', 'Native'])}
      <p>Lists, alerts and holdings are saved in this browser.</p>
    </aside>`;
  const bar = $('#appbar'),
    sys = matchMedia('(prefers-color-scheme: dark)');
  for (const item of $$('.nav-group', bar)) {
    const show = () => {
      $$('.nav-group.open').forEach((n) => {
        if (n !== item) n.classList.remove('open');
      });
      item.classList.add('open');
      const menu = $('.nav-drop', item);
      const anchor = item.getBoundingClientRect();
      const left = Math.max(12, Math.min(innerWidth - menu.offsetWidth - 12, anchor.left));
      menu.style.left = left - anchor.left + 'px';
      menu.style.setProperty('--pointer', anchor.left - left + anchor.width / 2 + 'px');
    };
    item.onpointerenter = show;
    item.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && e.target.matches('.nav-trigger')) {
        e.preventDefault();
        show();
        $('.nav-drop a', item).focus();
      }
      if (e.key === 'Escape') {
        $('.nav-trigger', item).focus();
        item.classList.remove('open');
      }
    });
    item.onpointerleave = () => item.classList.remove('open');
    item.addEventListener('focusin', (e) => {
      if (e.target.matches(':focus-visible')) show();
    });
    item.querySelector('button.nav-trigger')?.addEventListener('click', show);
    item.addEventListener('focusout', (e) => {
      if (!item.contains(e.relatedTarget)) item.classList.remove('open');
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.nav-group')) $$('.nav-group.open').forEach((x) => x.classList.remove('open'));
  });
  window.addEventListener('resize', closeMenus);
  bar.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeMenus();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus();
  });
  function updatePreferences() {
    $('#theme').innerHTML = icon(isDark() ? 'sun' : 'moon');
    for (const el of $$('[data-choose] button')) {
      const v =
        el.parentElement.dataset.choose === 'Theme'
          ? document.documentElement.dataset.theme || 'system'
          : prefs.currency();
      el.setAttribute('aria-pressed', String(el.dataset.value === v));
    }
  }
  $('#theme').onclick = () => setTheme(isDark() ? 'light' : 'dark');
  $('#settings').onclick = (e) => {
    const b = e.target.closest('[data-value]');
    if (!b) return;
    if (b.parentElement.dataset.choose === 'Theme') setTheme(b.dataset.value);
    else prefs.setCurrency(b.dataset.value);
  };
  sys.addEventListener('change', () => window.dispatchEvent(new Event('theme')));
  window.addEventListener('theme', updatePreferences);
  document.addEventListener('currency', updatePreferences);
  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') setTheme(e.newValue || 'system', false);
    if (e.key === 'desktop-currency') document.dispatchEvent(new Event('currency'));
    if (['cmc_watchlists', 'cmc_wl_active'].includes(e.key)) document.dispatchEvent(new Event('watchlist'));
  });
  updatePreferences();
  footer();
}

export const isDark = () =>
  document.documentElement.dataset.theme === 'dark' ||
  (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

function setTheme(mode, save = true) {
  if (mode === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
  $('meta[name="color-scheme"]').content = mode === 'system' ? 'light dark' : mode;
  if (save)
    try {
      if (mode === 'system') localStorage.removeItem('color-scheme');
      else localStorage.setItem('color-scheme', mode);
    } catch {}
  window.dispatchEvent(new Event('theme'));
}

export function closeMenus() {
  $$('.nav-group.open').forEach((x) => x.classList.remove('open'));
  $('#settings:popover-open')?.hidePopover();
}

function footer() {
  let lastBoard, lastSummary;
  const paint = (s, exchangeCount) => {
    const sp = s.indices.find((i) => i.tv === 'SP:SPX');
    $('#bar').innerHTML = `<a href="/">Stocks: <b>${s.stocks.toLocaleString('en-US')}</b></a>
        <a href="/exchanges">Exchanges: <b>${exchangeCount}</b></a>
        <a href="/overview">Market Cap: <b>${short(s.totalMcap)}</b> ${chg(s.totalMcapChg)}</a>
        <a href="/active">Volume: <b>${short(s.totalVol)}</b></a>
        ${sp ? `<a href="/indices">S&amp;P 500: <b>${indexPrice(sp.price)}</b> ${chg(sp.chg)}</a>` : ''}
        <a href="/overview">Breadth: <b>${s.breadth}%</b></a>${snapshotNote(s)}
        <a class="end" href="/news">News</a><a href="/compare">Compare</a><a href="/convert">Converter</a>
        <span title="Stock quotes via TradingView. Exchange delays may apply."><i id="live-dot" class="dot ${receivingTicks ? 'on' : ''}"></i>TradingView</span>`;
  };
  const snapshot = () => {
    if (!lastBoard) {
      if (!lastSummary) $('#bar').textContent = 'Market summary unavailable';
      return;
    }
    const s = overview(lastBoard);
    paint(s, new Set(lastBoard.rows.map((r) => r.ex)).size);
  };
  document.addEventListener('board-ready', ({ detail }) => {
    lastBoard = detail;
    if (!lastSummary || lastSummary.updated < detail.updated) snapshot();
  });
  const update = async () => {
    if (document.hidden) return;
    try {
      const s = await summary();
      paint(s, s.exchanges.length);
      lastSummary = s;
    } catch {
      snapshot();
    }
  };
  void update();
  setInterval(update, 60000);
}
