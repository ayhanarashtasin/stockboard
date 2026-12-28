import {
  $,
  $$,
  esc,
  api,
  board,
  live,
  logo,
  icon,
  price,
  short,
  chg,
  safeUrl,
  starBtn,
  statusIcon,
  STATUS,
  extTag,
  ago,
  recordVisit,
  setFx,
  toast,
  stockUrl,
  mergeQuote,
} from '../lib.js';
import { stockNews, stockLabel } from '../markets/data.js';
import { exchangeMark, modal } from '../markets/ui.js';
import { stockChart } from './stock-chart.js';

const info = (text, tip) => `<span class="metric-caption" title="${esc(tip)}">${text} ${icon('info')}</span>`;
const box = (label, value, tip, wide = '') =>
  `<div class="box ${wide}">${tip ? info(label, tip) : label}<b>${value}</b></div>`;
const position = (low, high, value) => Math.max(0, Math.min(100, ((value - low) * 100) / (high - low)));
const range = (
  text,
  lo,
  hi,
  d
) => `<div class="box wide">${info(text, 'Lowest and highest reported share prices over this period')}
  <div class="spread"><b>${price(lo, d.cur)}</b><b>${price(hi, d.cur)}</b></div>
  ${lo != null && hi > lo && d.price != null ? `<div class="range"><i data-low="${lo}" data-high="${hi}" style="left:${position(lo, hi, d.price)}%"></i></div>` : ''}</div>`;
const fact = (label, v, url) =>
  v
    ? `<div><dt>${label}</dt><dd title="${esc(String(v).replace(/<[^>]+>/g, ''))}">${url ? `<a href="${url}">${v}</a>` : v}</dd></div>`
    : '';
const percent = (v) => (v == null ? '--' : v.toFixed(2) + '%');
const encode = encodeURIComponent;
const nativePrice = (r) =>
  `<span data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</span>`;
const change = (r) => chg(r.chg, `data-c="${esc(r.tv)}"`);

function about(d) {
  return `<p>${esc(d.name)} trades as <b>${esc(d.sym)}</b> on <b>${esc(d.exName || d.ex)}</b>${d.country ? ` (${esc(d.country)})` : ''}${d.mcap ? ` and has a market capitalization of ${short(d.mcap)}` : ''}.
    ${d.sector ? `Its sector is <a href="/?sector=${encode(d.sector)}">${esc(d.sector)}</a>.` : ''}
    ${d.employees ? `The company reports ${Math.round(d.employees).toLocaleString('en-US')} employees.` : ''}</p>
    <a href="https://www.tradingview.com/symbols/${encode(d.ex)}-${encode(d.sym)}/" target="_blank" rel="noopener noreferrer">View ${esc(d.tv)} on TradingView ${icon('ext')}</a>`;
}

function marketStatus(d) {
  const label = STATUS[d.status] || 'Latest quote';
  const received = d.receivedAt?.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'shortOffset',
  });
  const extra =
    d.status === 'open' && received
      ? `<time title="Time this browser received the latest quote. Exchange delays may apply.">${esc(received)}</time>`
      : d.status === 'pre_market'
        ? 'Previous close ' + price(d.regPrice, d.cur)
        : d.status === 'post_market'
          ? 'Regular close ' + price(d.regPrice, d.cur)
          : esc(d.ex) + ' · ' + esc(d.cur);
  return `${statusIcon(d.status)} ${label} · ${extra}`;
}

function side(d) {
  return `<div class="id">${logo(d.logo, d.sym)}
    <div class="stock-title"><h1 title="${esc(d.name)}">${esc(d.name)}</h1>
    <span class="mute">${esc(d.sym)}</span>${d.rank ? `<span class="rank">#${d.rank}</span>` : ''}</div>
    ${starBtn(d)}<button id="share" class="iconbtn" aria-label="Share stock" title="Share stock">${icon('share')}</button></div>
  <div class="big"><b>${nativePrice(d)}</b>${change(d)}<span id="extended-tag">${extTag(d.status)}</span></div>
  <div class="when" id="dt-when">${marketStatus(d)}</div>
  <div class="boxes">
    ${box('Market cap', short(d.mcap), 'Total market value of outstanding shares in USD')}
    ${box('Daily Volume', short(d.vol), 'Dollar value traded during the latest session')}
    ${box('P/E Ratio', d.pe == null ? '--' : d.pe.toFixed(2), 'Price divided by earnings per share over the last twelve months')}
    ${box('Dividend Yield', percent(d.divYield), 'Annual dividends as a percentage of the stock price')}
    ${box('EPS', price(d.eps), 'Trailing earnings per share in USD', 'wide')}
    ${range('52-Week Range', d.low52w, d.high52w, d)}
  </div>
  <div class="stock-quick">
    <a class="btn" href="/alerts?stock=${encode(d.tv)}">${icon('bell')}Set alert</a>
    <a class="btn" href="/compare?s=${encode(d.tv)}">${icon('compare')}Compare</a>
  </div>
  <dl class="facts">
    ${fact('Exchange', esc(d.exName || d.ex), '/?exchange=' + encode(d.ex))}
    ${fact('Symbol', esc(d.tv))}
    ${fact('Asset type', 'Stock')}
    ${fact('Currency', esc(d.cur))}
    ${fact('Sector', esc(d.sector), '/?sector=' + encode(d.sector))}
    ${fact('Industry', esc(d.industry))}
    ${fact('Country', esc(d.country))}
    ${fact('Employees', d.employees ? Math.round(d.employees).toLocaleString('en-US') : '')}
    ${fact('Beta (1Y)', d.beta != null ? d.beta.toFixed(2) : '')}
  </dl>
  <h2>${esc(d.sym)} to ${esc(d.cur)} converter</h2>
  <div class="conv"><label>${esc(d.sym)}<input id="c1" type="number" min="0" step="any" value="1" inputmode="decimal"></label>
  <label>${esc(d.cur)}<input id="c2" type="number" min="0" step="any" inputmode="decimal"></label></div>
  <h2>Price Performance</h2>
  <dl class="facts">
    ${fact('1 hour', chg(d.chg1h))}${fact('7 days', chg(d.chg7d))}${fact('30 days', chg(d.chg30d))}
    ${fact('1 year', chg(d.chg1y))}${fact('Year to date', chg(d.chgYtd))}
    ${fact('All-time low', d.atl != null ? price(d.atl, d.cur) : '')}${fact('All-time high', d.ath != null ? price(d.ath, d.cur) : '')}
  </dl>`;
}

function fundamentals(d) {
  return `<div class="sech"><h2>Key Fundamentals</h2></div><div class="boxes">
    ${box('Open', price(d.open, d.cur))}
    ${box('Previous Close', price(d.prevClose, d.cur))}
    ${box('Share Volume', short(d.sharesVol, ''), null, 'day-volume')}
    ${box('Shares Out', short(d.shares, ''))}
    ${box('Revenue (TTM)', short(d.revenue))}
    ${box('Net Income (TTM)', short(d.netIncome))}
    ${range('Day Range', d.low, d.high, d)}</div>`;
}

function listing(d) {
  return `<div class="sech"><h2>${esc(stockLabel(d))} Markets</h2><a class="btn" href="/?exchange=${encode(d.ex)}">View exchange</a></div>
    <div class="tw"><table><thead><tr><th>#</th><th>Exchange</th><th>Ticker</th><th class="num">Price</th><th class="num">1d %</th></tr></thead>
    <tbody><tr><td>1</td><td><a class="group-name" href="/?exchange=${encode(d.ex)}">${exchangeMark(d.ex)} ${esc(d.exName || d.ex)}</a></td>
    <td>${esc(d.sym)}</td><td class="num">${nativePrice(d)}</td><td class="num">${change(d)}</td></tr></tbody></table></div>`;
}

function share(d) {
  const url = location.origin + stockUrl(d);
  const dialog = modal(
    'Share ' + esc(d.sym),
    `<label>Stock link<input type="text" readonly value="${esc(url)}"></label>`,
    '<button type="button" class="primary">Copy link</button>',
    'small-modal'
  );
  const field = $('input', dialog);
  field.select();
  $('.primary', dialog).onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      dialog.close();
      toast('Stock link copied');
    } catch {
      field.select();
      $('.primary', dialog).textContent = 'Press Ctrl+C to copy';
    }
  };
}

function related(b, d) {
  const peers = b.rows.filter((r) => r.tv !== d.tv && r.sector && r.sector === d.sector).slice(0, 6);
  if (!peers.length) return '';
  return `<div class="sech"><h2>More in ${esc(d.sector)}</h2>
    <a class="btn" href="/?sector=${encode(d.sector)}">View all</a></div>
    <div class="tw"><table><thead><tr><th>Name</th><th class="num">Price</th><th class="num">1d %</th><th class="num">Market Cap</th><th></th></tr></thead>
    <tbody>${peers
      .map(
        (
          r
        ) => `<tr><td><a class="co" href="${stockUrl(r)}">${logo(r.logo, r.sym)}<span>${esc(stockLabel(r))}</span><small>${esc(r.sym)}</small></a></td>
      <td class="num">${nativePrice(r)}</td><td class="num">${change(r)}</td><td class="num">${short(r.mcap)}</td>
      <td class="num"><a class="compare-pair" href="/compare?s=${encode(d.tv)},${encode(r.tv)}">Compare</a></td></tr>`
      )
      .join('')}</tbody></table></div>`;
}

async function loadNews(host, d, signal) {
  try {
    const { items } = await api('stock/' + encode(d.tv) + '/news', signal);
    if (signal.aborted) return;
    const all = stockNews(items);
    const paint = (n = 6) => {
      host.innerHTML =
        all
          .slice(0, n)
          .map((item) => {
            const url = safeUrl(item.url);
            const source = item.source || 'TradingView';
            const time = new Date(item.time * 1000).toLocaleString();
            return `<article class="post"><header><span class="publisher">${esc(source.slice(0, 1))}</span>
        <strong>${esc(source)}</strong><time title="${esc(time)}">${ago(item.time)}</time>
        ${url ? `<a class="external" href="${esc(url)}" target="_blank" aria-label="Open article" rel="noopener noreferrer">${icon('ext')}</a>` : ''}</header>
        <p>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>` : esc(item.title)}</p>
        <footer><span>${logo(d.logo, d.sym)}${esc(d.sym)} ${change(d)}</span></footer></article>`;
          })
          .join('') || '<p class="mute">No recent headlines for this stock.</p>';
      if (all.length > n) {
        host.insertAdjacentHTML('beforeend', '<button class="btn">More news</button>');
        $('button', host).onclick = () => paint(n + 6);
      }
    };
    paint();
  } catch (e) {
    if (!signal.aborted) host.innerHTML = `<p class="mute">${esc(e.message)}</p>`;
  }
}

export default async function stock(main, { tv: ident }, signal) {
  const { detail: d, fx } = await api('stock/' + encode(ident), signal);
  if (signal.aborted) return;
  recordVisit(d.tv);
  setFx(fx);
  const title = () => {
    document.title = `${d.sym} ${price(d.price, d.cur)} | ${d.name} | StockMarketCap`;
  };
  title();
  main.innerHTML = `<div class="stock">
    <aside class="side key-figures" aria-label="Key figures">${side(d)}</aside>
    <div class="mid"><nav class="subnav" aria-label="On this page">
      <a href="#chart" aria-current="location">Chart</a><a href="#markets">Markets</a>
      <a href="#fundamentals">Fundamentals</a><a href="#about">About</a><a class="stock-news-link" href="#news">News</a>
      <a class="primary" href="/portfolio?stock=${encode(d.tv)}">${icon('plus')} Portfolio</a></nav>
    <div id="chart"></div><section id="markets">${listing(d)}</section><section id="fundamentals">${fundamentals(d)}</section>
    <section id="about"><div class="sech"><h2>About ${esc(d.name)}</h2></div><div class="prose">${about(d)}</div></section>
    <section id="related"></section></div>
    <aside class="side feed" id="news" aria-label="Stock news"><div id="feed"><p class="mute">Loading headlines…</p></div></aside></div>`;
  $('#share', main).onclick = () => share(d);
  const c1 = $('#c1', main),
    c2 = $('#c2', main);
  const convert = () => {
    c2.value = c1.value === '' || +c1.value < 0 || d.price == null ? '' : +(+c1.value * d.price).toFixed(6);
  };
  c1.oninput = convert;
  c2.oninput = () => {
    c1.value = c2.value === '' || +c2.value < 0 || !d.price ? '' : +(+c2.value / d.price).toFixed(8);
  };
  convert();
  const links = $$('.subnav a[href^="#"]', main);
  const mark = (link) =>
    links.forEach((a) =>
      a === link ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')
    );
  links.forEach(
    (a) =>
      (a.onclick = (e) => {
        e.preventDefault();
        const target = $(a.hash, main);
        if (a.hash === '#chart') window.scrollTo({ top: 0, behavior: 'auto' });
        else target.scrollIntoView({ block: 'start' });
        mark(a);
      })
  );
  const update = stockChart($('#chart', main), d, signal);
  live([d.tv], (t) => {
    if (t.s !== d.tv || t.p == null) return;
    const previous = d.status;
    const factsChanged =
      (t.h != null && t.h !== d.high) ||
      (t.l != null && t.l !== d.low) ||
      (t.o != null && t.o !== d.open) ||
      (t.pc != null && t.pc !== d.prevClose);
    mergeQuote(d, t);
    d.receivedAt = new Date();
    title();
    if (factsChanged) $('#fundamentals', main).innerHTML = fundamentals(d);
    else if (t.v != null) $('.day-volume b', main).textContent = short(d.sharesVol, '');
    if (previous !== d.status || d.status === 'open') {
      $('#dt-when', main).innerHTML = marketStatus(d);
      $('#extended-tag', main).innerHTML = extTag(d.status);
    }
    if (document.activeElement !== c1 && document.activeElement !== c2) convert();
    for (const pin of $$('.range i', main))
      pin.style.left = position(+pin.dataset.low, +pin.dataset.high, d.price) + '%';
    update(t);
  });
  void loadNews($('#feed', main), d, signal);
  board()
    .then((b) => {
      if (!signal.aborted) $('#related', main).innerHTML = related(b, d);
    })
    .catch(() => {});
}
