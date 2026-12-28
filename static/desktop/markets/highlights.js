import { marketBrief } from '../brief.js';
import {
  $,
  esc,
  icon,
  logo,
  short,
  indexPrice,
  fmtMoney,
  chg,
  stockUrl,
  safeUrl,
  ago,
  store,
} from '../core.js';
import { layout, color } from '../pages/heatmap.js';
import { motion } from './ui.js';

export const count = (n) => n.toLocaleString('en-US');
export const stockPrice = (r) =>
  `<span data-p="${esc(r.tv)}" data-v="${r.price}" data-convert data-cur="${esc(r.cur)}">${fmtMoney(r.price, r.cur)}</span>`;
export const stockChange = (r) => chg(r.chg, `data-c="${esc(r.tv)}"`);
const head = (text, url, title = '') =>
  `<a class="card-heading" title="${esc(title)}" href="${url}">${text} ${icon('chev-right')}</a>`;

export function gauge(score) {
  const shade =
    score < 25
      ? '#ea3943'
      : score < 45
        ? '#f18908'
        : score < 55
          ? '#7888a5'
          : score < 75
            ? '#6ebd19'
            : '#13b678';
  const label =
    score < 25
      ? 'Strong decline'
      : score < 45
        ? 'Declining'
        : score < 55
          ? 'Neutral'
          : score < 75
            ? 'Advancing'
            : 'Strong advance';
  const segments = ['#ea3943', '#f39109', '#f5d335', '#94d300', '#16c784'];
  return `<div class="gauge" role="img" aria-label="${score}% of moving stocks advanced. ${label}">
    <svg aria-hidden="true" viewBox="0 0 114 70">
      ${segments.map((c, i) => `<path d="M7 58A50 50 0 0 1 107 58" fill="none" pathLength="100" stroke="${c}" stroke-width="5.8" stroke-linecap="round" stroke-dasharray="16 100" stroke-dashoffset="${-1.9 - i * 20}"/>`).join('')}
      <circle cx="7" cy="58" r="6" fill="var(--text)" stroke="var(--card)" stroke-width="2" style="--turn:${score * 1.8}deg"/>
    </svg><strong>${score}</strong><span style="background:${shade}">${label}</span>
  </div>`;
}

export function statusCard(s) {
  const sp = s.indices.find((i) => i.tv === 'SP:SPX');
  return `<div class="card-head">${head('Market Status', '/overview')}</div>
    <div class="monitor-grid">
      <a class="stat-block sentiment" href="/overview" title="Percent of stocks up, excluding those with no change">Market Breadth${gauge(s.breadth)}</a>
      <a class="stat-block" href="/overview">Market Cap<div><b>${short(s.totalMcap)}</b> ${chg(s.totalMcapChg)}</div></a>
      <a class="stat-block" href="/indices">${sp ? `S&amp;P 500<div><b>${indexPrice(sp.price)}</b> ${chg(sp.chg)}</div>` : `Stocks<div><b>${count(s.stocks)}</b></div>`}</a>
      <a class="stat-block" href="/gainers" title="${count(s.up)} up, ${count(s.down)} down, ${count(s.flat)} unchanged">Advancing<div><b>${count(s.up)}</b><i class="breadth-track" style="--pct:${s.breadth}%"></i></div></a>
      <a class="stat-block" href="/active">Daily Volume<div><b>${short(s.totalVol)}</b></div></a>
    </div>`;
}

export const highlightsRows = (rows) =>
  rows
    .slice(0, 5)
    .map(
      (r, i) => `<a class="mini-stock" href="${stockUrl(r)}" title="${esc(r.name)}">
  <span>${i + 1}</span>${logo(r.logo, r.sym)}<b>${esc(r.sym)}</b>${stockPrice(r)}${stockChange(r)}</a>`
    )
    .join('') || '<p class="msg">No qualifying stocks in this snapshot.</p>';

function indicesCard(s) {
  if (s.indices.length < 3)
    return `<div class="card-head">${head('Top Gainers', '/gainers')}</div>${highlightsRows(s.gainers)}`;
  const indices = [...s.indices].sort((a, b) => {
    const order = ['SP:SPX', 'NASDAQ:NDX', 'DJ:DJI', 'TVC:VIX', 'FTSE:UKX'];
    return (
      (order.includes(a.tv) ? order.indexOf(a.tv) : 10) - (order.includes(b.tv) ? order.indexOf(b.tv) : 10)
    );
  });
  return `<div class="card-head">${head('World Indices', '/indices')}</div>
    <div class="monitor-grid index-grid">
      <div class="stat-block us-markets">Major Indices
        ${indices
          .slice(0, 3)
          .map(
            (r, i) => `<a href="/indices?symbol=${encodeURIComponent(r.tv)}">
          <i class="index-symbol idx-${i}">${['S&P', 'N', 'DJ'][i]}</i><strong>${esc(r.name)}</strong><b>${indexPrice(r.price)}</b>${chg(r.chg)}</a>`
          )
          .join('')}
      </div>
      ${indices
        .slice(3, 5)
        .map(
          (r) =>
            `<a href="/indices?symbol=${encodeURIComponent(r.tv)}" class="stat-block">${esc(r.name)}<div><b>${indexPrice(r.price)}</b>${chg(r.chg)}</div></a>`
        )
        .join('')}
    </div>`;
}

// The fourth card can show the market map or two publisher headlines.
const cardSwitch = (iconName, label) =>
  `<button data-card-switch title="${label}" aria-label="${label}">${icon(iconName)}</button>`;

function headlines(items, b) {
  return `<div class="card-head">${head('Top News', '/news')}${cardSwitch('heatmap', 'Show stock heatmap')}</div>
    <div class="card-stories">${items
      .map((n) => {
        const stock = n.symbols?.map((id) => b.byTv.get(id)).find(Boolean);
        const source = n.source || 'TradingView';
        return `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer" title="${esc(n.title)}">
        <div>${stock ? logo(stock.logo, stock.sym) : icon('news')}<b>${esc(source)}</b><span>· ${ago(n.time)}</span></div>
        <p>${esc(n.title)}</p></a>`;
      })
      .join('')}</div>`;
}

function miniHeatmap(b, canSwitch = false) {
  const tiles = b.rows
    .filter((r) => r.mcap > 0)
    .slice(0, 14)
    .map((r) => ({ r, v: r.mcap }));
  return `<div class="card-head">${head('Stock Heatmap', '/heatmap')}<div class="map-actions">${canSwitch ? cardSwitch('news', 'Show market news') : ''}<a class="view-map" href="/heatmap" aria-label="Expand heatmap">${icon('expand')}</a></div></div>
    <div class="mini-map">${layout(tiles, 0, 0, 320, 198)
      .map(({ r, x, y, w, h }) => {
        const pct = r.chg == null ? '—' : (r.chg > 0 ? '+' : '') + r.chg.toFixed(2) + '%';
        const size = Math.min(15, Math.max(9, (w - 6) / Math.max(3, 0.75 * r.sym.length)), h * 0.36);
        return `<a href="${stockUrl(r)}" style="left:${x / 3.2}%;top:${y / 1.98}%;width:${w / 3.2}%;height:${h / 1.98}%;background:${color(r.chg, 3)};font-size:${size}px" title="${esc(r.name)} ${pct}" aria-label="${esc(r.sym)} ${pct}" data-tile="${esc(r.tv)}">
        <b>${esc(r.sym)}</b>${h > 32 && w > 50 ? `<span>${pct}</span>` : ''}</a>`;
      })
      .join('')}</div>`;
}

export function paintTile(t, host) {
  if (t.c == null) return;
  const tile = $(`[data-tile="${CSS.escape(t.s)}"]`, host);
  if (!tile) return;
  tile.style.background = color(t.c, 3);
  const c = $('span', tile),
    pct = (t.c > 0 ? '+' : '') + t.c.toFixed(2) + '%';
  if (c) c.textContent = pct;
  const title = $('b', tile).textContent + ' ' + pct;
  tile.title = title;
  tile.setAttribute('aria-label', title);
}

export function carousel(host, s, signal) {
  const slides = [
    ['Trending Stocks', '/trending', s.trending],
    ['Most Active', '/active', s.active],
  ];
  host.innerHTML = `<div class="card-head"><div class="slide-title"></div><div class="slide-tools">
    <button aria-label="Previous trending card" data-prev>${icon('chev-right')}</button>
    <span class="slide-count"></span>
    <button aria-label="Next trending card" data-next>${icon('chev-right')}</button>
    <button class="rotate" aria-label="Pause rotation"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="var(--line2)" stroke-width="2.4"/><circle class="clock-ring" cx="12" cy="12" r="10" fill="none" stroke="var(--blue)" stroke-width="2.4" pathLength="1"/></svg></button>
    </div></div><div class="slide-content"></div>`;
  const ring = $('.clock-ring', host),
    pause = $('.rotate', host),
    body = $('.slide-content', host);
  let page = Number(host.parentElement.dataset.slide) || 0,
    clock;
  let running = motion() && host.parentElement.dataset.paused !== 'yes';
  const sync = () => {
    const paused = !running || document.hidden || host.matches(':hover') || !!body.querySelector(':focus');
    if (clock) paused ? clock.pause() : clock.play();
    pause.setAttribute('aria-label', running ? 'Pause rotation' : 'Resume rotation');
    pause.classList.toggle('paused', !running);
  };
  function turn(delta) {
    page = (page + delta + slides.length) % slides.length;
    const [name, href, rows] = slides[page];
    $('.slide-title', host).innerHTML = head(name, href);
    $('.slide-count', host).textContent = `${page + 1}/${slides.length}`;
    host.parentElement.dataset.slide = page;
    const old = body.lastElementChild;
    for (const node of [...body.children]) {
      node.getAnimations().forEach((a) => a.cancel());
      if (node !== old) node.remove();
    }
    const next = document.createElement('div');
    next.className = 'slide-page';
    next.innerHTML = highlightsRows(rows);
    body.append(next);
    if (old && delta && motion()) {
      old.inert = true;
      const timing = { duration: 350, easing: 'ease-in-out', fill: 'forwards' };
      old.animate(
        [
          { transform: 'translateX(0)', opacity: 1 },
          { transform: `translateX(${-delta * 100}%)`, opacity: 0 },
        ],
        timing
      ).onfinish = () => old.remove();
      next.animate(
        [
          { transform: `translateX(${delta * 100}%)`, opacity: 0 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 350, easing: timing.easing }
      );
    } else old?.remove();
    clock?.cancel();
    clock = ring.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 5000 });
    clock.onfinish = () => turn(1);
    sync();
  }
  pause.onclick = () => {
    running = !running;
    host.parentElement.dataset.paused = running ? 'no' : 'yes';
    sync();
  };
  $('[data-prev]', host).onclick = () => turn(-1);
  $('[data-next]', host).onclick = () => turn(1);
  for (const evt of ['pointerenter', 'pointerleave', 'focusin', 'focusout'])
    host.addEventListener(evt, () => queueMicrotask(sync), { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  signal.addEventListener('abort', () => clock?.cancel(), { once: true });
  turn(0);
}

export function highlights(host, b, s, signal, watch) {
  host.innerHTML = `<section class="market-card" data-status>${statusCard(s)}</section>
    <section class="market-card rotating"></section>
    <section class="market-card" data-indices>${indicesCard(s)}</section>
    <section class="market-card mini-heat">${miniHeatmap(b)}</section>`;
  carousel($('.rotating', host), s, signal);
  const extra = $('.mini-heat', host);
  const preference = watch ? 'desktop-watch-highlight' : 'desktop-highlight';
  let news = store.get(preference, watch ? 'news' : 'map') === 'news';
  let items = [];
  function renderExtra() {
    extra.innerHTML = news ? headlines(items, b) : miniHeatmap(b, true);
  }
  extra.onclick = (e) => {
    if (!e.target.closest('[data-card-switch]')) return;
    news = !news;
    store.set(preference, news ? 'news' : 'map');
    renderExtra();
    if (motion())
      extra.lastElementChild.animate(
        [
          { opacity: 0.5, translate: '0 3px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 180 }
      );
    if (!e.detail) $('[data-card-switch]', extra).focus({ preventScroll: true });
  };
  return (fresh) => {
    $('[data-status]', host).innerHTML = statusCard(fresh);
    $('[data-indices]', host).innerHTML = indicesCard(fresh);
    items = fresh.news.filter((n) => safeUrl(n.url)).slice(0, 2);
    if (items.length === 2) {
      if (news && !extra.matches(':focus-within,:hover')) renderExtra();
      else {
        news = false;
        $('.map-actions', extra).insertAdjacentHTML('afterbegin', cardSwitch('news', 'Show market news'));
      }
    }
  };
}
// Headlines link to their publishers. The brief uses only the displayed snapshot.
export function stories(host, s, signal, savedStocks) {
  const leaders = (rows, description, format) =>
    rows.length
      ? description +
        ' ' +
        rows
          .slice(0, 3)
          .map((r) => `${r.sym} (${format(r)})`)
          .join(', ') +
        '.'
      : 'There are no qualifying stocks in the latest snapshot.';
  const move = (r) => (r.chg > 0 ? '+' : '') + r.chg.toFixed(2) + '%';
  const picks = [
    [
      'How is the stock market today?',
      `${count(s.up)} stocks advanced, ${count(s.down)} declined and ${count(s.flat)} were unchanged. The combined market value of the tracked stocks is ${short(s.totalMcap)}.`,
      '/overview',
      'Market overview',
    ],
    [
      'Which stocks are moving the most?',
      leaders(s.trending, 'The leaders by price movement weighted by trading activity are', move),
      '/trending',
      'Trending stocks',
    ],
    [
      'Which stocks are most active?',
      leaders(s.active, 'The highest dollar volumes in the latest snapshot belong to', (r) => short(r.vol)),
      '/active',
      'Most active',
    ],
    [
      'Where are the biggest gains?',
      leaders(
        s.gainers,
        'Among companies worth at least $1 billion with $2 million or more traded, the biggest gains are in',
        move
      ),
      '/gainers',
      'Top gainers',
    ],
    [
      'Which stocks are falling?',
      leaders(
        s.losers,
        'Among companies worth at least $1 billion with $2 million or more traded, the largest declines are in',
        move
      ),
      '/losers',
      'Top losers',
    ],
    [
      'What does market breadth mean?',
      `${s.breadth}% of stocks with a price change advanced. This measure counts each stock equally and excludes unchanged stocks.`,
      '/overview',
      'Explore breadth',
    ],
  ];
  if (savedStocks) {
    picks.unshift(
      [
        'What’s moving on my watchlist?',
        () => {
          const rows = savedStocks()
            .filter((r) => r.chg != null)
            .sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg));
          if (!rows.length) return 'Star a stock in the rankings to follow its daily price move here.';
          return leaders(rows, 'The largest daily moves on your list are', move);
        },
        '/news?list=watchlist',
        'Watchlist news',
      ],
      [
        'How did my watchlist perform?',
        () => {
          const rows = savedStocks().filter((r) => r.chg != null);
          if (!rows.length) return 'Add stocks to your watchlist to see how many rose and fell.';
          const up = rows.filter((r) => r.chg > 0).length,
            down = rows.filter((r) => r.chg < 0).length;
          return `Of ${rows.length} watched stocks with daily quotes, ${up} advanced, ${down} declined and ${rows.length - up - down} were unchanged.`;
        },
        '/heatmap?view=watchlist',
        'Explore this watchlist',
      ]
    );
  }
  const news = s.news.filter((n) => n.title && safeUrl(n.url));
  const lead = news[0],
    fallback = s.active[0];
  const leadText = lead
    ? lead.title
    : fallback
      ? `${fallback.sym} leads with ${short(fallback.vol)} traded`
      : 'Explore the latest market overview';
  const article = (n) =>
    `href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer" title="${esc(n.source + ' · ' + n.title)}"`;
  host.innerHTML = `<div class="topic-track">
    <a class="topic leader" ${lead ? article(lead) : 'href="/active"'}><b>Topic</b><span>${esc(leadText)}</span></a>
    <a class="topic headlines" href="/news">${icon('news')}Top News</a>
    ${news[1] ? `<a class="topic flash" ${article(news[1])}>${icon('flame')}<span>${esc(news[1].title)}</span></a>` : ''}
    ${picks.map(([q], i) => `<button class="topic" data-pick="${i}">${icon(['trend', 'compare', 'glance', 'line', 'line', 'info', 'line', 'info'][i])}${q}</button>`).join('')}
    ${news
      .slice(2, 6)
      .map((n) => `<a class="topic" ${article(n)}>${icon('news')}<span>${esc(n.title)}</span></a>`)
      .join('')}
    </div>
    <button class="edge-slide back" aria-label="Previous topics" hidden>${icon('chev-right')}</button>
    <button class="edge-slide forward" aria-label="Next topics">${icon('chev-right')}</button>`;
  const track = $('.topic-track', host);
  const scroll = (dir) =>
    track.scrollBy({
      left: dir * Math.min(680, track.clientWidth * 0.8),
      behavior: motion() ? 'smooth' : 'instant',
    });
  $('.back', host).onclick = () => scroll(-1);
  $('.forward', host).onclick = () => scroll(1);
  const edges = () => {
    $('.back', host).hidden = track.scrollLeft < 1;
    $('.forward', host).hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  };
  track.addEventListener('scroll', edges, { passive: true, signal });
  window.addEventListener('resize', edges, { signal });
  edges();
  return marketBrief(host, picks, signal);
}
