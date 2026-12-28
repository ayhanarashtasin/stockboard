import { $, esc, icon, prefs, board } from './core.js';
import { modal, motion } from './markets/ui.js';

const links = [
  [
    'Markets',
    [
      ['Rankings', '/'],
      ['Overview', '/overview'],
      ['World indices', '/indices'],
      ['Sectors', '/sectors'],
      ['Exchanges', '/exchanges'],
    ],
  ],
  [
    'Explore',
    [
      ['Trending', '/trending'],
      ['Most active', '/active'],
      ['Top gainers', '/gainers'],
      ['Top losers', '/losers'],
      ['Dividends', '/dividends'],
    ],
  ],
  [
    'Research',
    [
      ['Stock news', '/news'],
      ['Screener', '/?filters=open'],
      ['52-week highs', '/highs'],
      ['52-week lows', '/lows'],
      ['Extended hours', '/extended'],
    ],
  ],
  [
    'My stocks',
    [
      ['Watchlist', '/watchlist'],
      ['Portfolio', '/portfolio'],
      ['Price alerts', '/alerts'],
      ['Recently viewed', '/recent'],
      ['Watchlist news', '/news?list=watchlist'],
    ],
  ],
  [
    'Tools',
    [
      ['Search', '/search'],
      ['Heatmap', '/heatmap'],
      ['Compare stocks', '/compare'],
      ['Converter', '/convert'],
    ],
  ],
];

export function methodology() {
  const d = modal(
    'About the stock rankings',
    `<div class="methodology">
    <h3>Market capitalization</h3><p>The rankings cover the companies available in the current TradingView stock snapshot. The total adds their reported market values in US dollars. It does not include every listed company worldwide.</p>
    <h3>Prices and time periods</h3><p>The rankings can show USD or local share prices. Price sorting and filters use USD. Market caps, traded values and earnings per share are reported in USD. Company charts, portfolio cost entries and price alerts use the stock’s trading currency. Live updates include pre-market and after-hours quotes when available. Exchange delays may apply.</p>
    <h3>Market breadth and daily change</h3><p>Breadth is the percentage of advancing stocks among those that moved. Unchanged stocks are excluded. The market change estimates the prior value of each company from its daily percentage change and compares their combined value with the latest total.</p>
    <h3>Trending stocks</h3><p>Ranking uses the absolute daily percentage change multiplied by the square root of trading volume in millions of dollars. Companies must have at least $1 billion in market value and $2 million traded.</p>
    <h3>Your lists and alerts</h3><p>Holdings, watchlists and alert thresholds stay in this browser. Alerts are checked while a tab is open. Clearing site data removes these saved items.</p>
  </div>`,
    '<button type="button" class="primary" data-close>Done</button>'
  );
  d.classList.add('about-rankings');
}

export function formatPriceChoices() {
  return `<div class="footer-prefs"><label>Prices <select class="f" id="footer-prices"><option value="usd">USD</option><option value="native">Native</option></select></label>
    <button class="btn" id="footer-theme">${icon('theme')} Theme</button></div>`;
}

export function siteFooter(go) {
  $('#bar').setAttribute('role', 'region');
  $('#bar').setAttribute('aria-label', 'Market status');
  $('#main').insertAdjacentHTML(
    'afterend',
    `<footer id="site-footer">
    <section class="stock-reminder">
      <div><h2>Get price alerts for your stocks</h2>
      <p>Choose a company and set a target price. StockMarketCap checks for changes while you have the site open.</p>
      <form id="start-alert"><input aria-label="Find a stock to follow" placeholder="Company name or ticker" type="search" list="alert-choices" required autocomplete="off">
        <datalist id="alert-choices"></datalist><button class="primary">Set alert</button></form></div>
      <img alt="" width="480" height="308" loading="lazy" src="/desktop/market-scene.svg">
    </section>
    <div class="footer-directory">
      <div><a class="brand" href="/">${icon('brand')}StockMarketCap</a>${formatPriceChoices()}
        <button class="method-link">How rankings work</button></div>
      ${links
        .map(
          ([title, items]) => `<nav aria-label="${title} navigation"><h3>${title}</h3>
        ${items.map(([name, href]) => `<a href="${href}">${name}</a>`).join('')}</nav>`
        )
        .join('')}
    </div>
    <div class="footer-note"><span>© ${new Date().getFullYear()} StockMarketCap</span><span>Stock quotes from <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a>. Exchange delays may apply.</span></div>
    </footer>
    <button type="button" class="to-top" aria-label="Back to top" title="Back to top" hidden>${icon('chev-down')}</button>`
  );
  const theme = $('#footer-theme'),
    currency = $('#footer-prices');
  theme.onclick = () => $('#theme').click();
  const sync = () => (currency.value = prefs.currency());
  currency.onchange = () => prefs.setCurrency(currency.value);
  document.addEventListener('currency', sync);
  sync();
  $('.method-link').onclick = methodology;
  const up = $('.to-top');
  const onScroll = () => {
    up.hidden = window.scrollY < 400;
  };
  addEventListener('scroll', onScroll, { passive: true });
  up.onclick = () => {
    window.scrollTo({ top: 0, behavior: motion() ? 'smooth' : 'instant' });
    $('#main').focus({ preventScroll: true });
  };
  const form = $('#start-alert'),
    field = $('input', form);
  let snapshot;
  const label = (r) => r.sym + ' · ' + r.name + ' (' + r.ex + ')';
  const suggest = async () => {
    field.setCustomValidity('');
    try {
      snapshot = await board();
      const q = field.value.trim().toLowerCase();
      const matches = snapshot.rows.filter(
        (r) => !q || r.sym.toLowerCase().startsWith(q) || r.name.toLowerCase().includes(q)
      );
      field.list.innerHTML = matches
        .slice(0, 10)
        .map((r) => `<option value="${esc(label(r))}"></option>`)
        .join('');
    } catch {
      snapshot = null;
    }
  };
  field.oninput = field.onfocus = suggest;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!snapshot) await suggest();
    const q = field.value.trim().toLowerCase();
    const r = snapshot?.rows.find((x) => [x.sym, x.tv, x.name, label(x)].some((s) => s.toLowerCase() === q));
    if (!r) {
      field.setCustomValidity(
        snapshot
          ? 'Choose a company from the list or enter its ticker.'
          : 'Stock data is unavailable. Please try again.'
      );
      return field.reportValidity();
    }
    field.value = '';
    go('/alerts?stock=' + encodeURIComponent(r.tv));
  };
}
