import {$, $$, esc, api, live, logo, icon, price, short, chg, dash, safeUrl, seg, onSeg, table, starBtn, statusIcon, STATUS, failed} from '../lib.js';
import {make, baseline, candle, volume, shade, local, rising} from '../chart.js';

const cut = a => a && a.length > 16 ? a.slice(0, 6) + '...' + a.slice(-6) : a || '';
const box = (l, v, wide = '', tip = '') => `<div class="box ${wide}" ${tip ? `title="${esc(tip)}"` : ''}>${l}<b>${v}</b></div>`;
const range = (l, lo, hi, now) => { const p = lo != null && hi > lo ? Math.max(0, Math.min(100, (now - lo) / (hi - lo) * 100)) : null; return `<div class="box wide">${l}<div class="spread"><b>${price(lo)}</b><b>${price(hi)}</b></div>${p == null ? '' : `<div class="range"><i style="left:${p}%"></i></div>`}</div>`; };

// A plain summary written from the figures.
function about(d) {
  const y = d.founded && new Date(d.founded).getFullYear(), web = safeUrl(d.website);
  return `<p>${esc(d.name)} trades as ${esc(d.symbol)}${d.primaryExchange ? ` on ${esc(d.primaryExchange)}` : ''}${d.assetMarketCap ? ` and is valued at ${short(d.assetMarketCap)}` : ''}.${d.industry ? ` Its industry is listed as ${esc(d.industry)}.` : ''}${y ? ` It was founded in ${y}.` : ''}${d.employees ? ` It has about ${(+d.employees).toLocaleString('en-US')} employees.` : ''}</p>${web ? `<p><a href="${esc(web)}" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">Visit the company website</a></p>` : ''}`;
}

function side(d) {
  const st = d.statistics || {}, web = safeUrl(d.website), seen = new Set(), contracts = (d.platforms || []).filter(p => p.contractAddress && !seen.has(p.contractAddress) && seen.add(p.contractAddress));
  const row = p => { const u = safeUrl(p.contractExplorerUrl); return `<div class="contract">${logo('coins', p.platformCryptoId, p.contractPlatform, 18)}<span title="${esc(p.contractPlatform)}">${esc(cut(p.contractAddress))}</span><button type="button" data-copy="${esc(p.contractAddress)}" aria-label="Copy address on ${esc(p.contractPlatform)}">${icon('copy')}</button>${u ? `<a class="i2" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="Open in explorer">${icon('ext')}</a>` : '<span></span>'}</div>`; };
  const fact = (l, v) => v ? `<div><dt>${l}</dt><dd title="${esc(String(v).replace(/<[^>]+>/g, ''))}">${v}</dd></div>` : '';
  const founded = d.founded && new Date(d.founded).getFullYear();
  const when = d.latestRow?.timestamp ? new Date(+d.latestRow.timestamp).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}) : '';
  return `<div class="id">${logo('rwa', d.rwaId, d.symbol)}<h1>${esc(d.name)}</h1><span class="mute">${esc(d.symbol)}</span>${d.rank ? `<span class="rank">#${d.rank}</span>` : ''}<span style="margin-left:auto">${starBtn({slug: d.slug, name: d.name})}</span></div>
  <div class="big"><b data-p="${d.rwaIntId}" data-v="${d.assetPrice ?? ''}">${price(d.assetPrice)}</b>${chg(d.assetPriceChangePercent, `data-c="${d.rwaIntId}"`)}</div>
  <div class="when">${statusIcon(d.marketStatus).replace('class="i', 'style="width:14px;height:14px;vertical-align:-2px" class="i')} ${esc(STATUS[d.marketStatus] || 'Market')}${when ? ': ' + esc(when) : ''}</div>
  <div class="boxes">${box('Market cap', `<span data-m="${d.rwaIntId}">${short(d.assetMarketCap)}</span>`)}${box('Daily Volume', short(d.assetVolume24h))}${box('P/E Ratio', d.priceToEarnings ?? '--', '', 'Share price divided by yearly earnings per share')}${box('Dividend Yield', d.dividendYield == null ? '--' : (d.dividendYield * 100).toFixed(2) + '%')}${box('EPS', d.earningsPerShare == null ? '--' : price(d.earningsPerShare), 'wide', 'Yearly earnings per share')}${range('24h Range', st.low24h, st.high24h, d.assetPrice)}${range('52-Week Range', st.low52w, st.high52w, d.assetPrice)}</div>
  <dl class="facts">${fact('Website', web && `<a href="${esc(web)}" target="_blank" rel="noopener noreferrer">${esc(new URL(web).hostname)}</a>`)}${fact('Primary exchange', esc(d.primaryExchange || ''))}${fact('Industry', esc(d.industry || ''))}${fact('Employees', d.employees ? (+d.employees).toLocaleString('en-US') : '')}${fact('Founded', founded || '')}${fact('CIK number', esc(d.cikNumber || ''))}</dl>
  <h2>Tokenized Stock Data</h2>${d.tokenizedPrice == null ? '<p class="mute" style="font-size:12px;margin-bottom:22px">This stock has no tokens yet.</p>' : `<div class="boxes">${box('Avg. Tokenized Price', price(d.tokenizedPrice))}${box('Token vs. Stock', chg((d.tokenizedPrice / d.assetPrice - 1) * 100), '', 'How far the average token price is from the stock price')}${box('Tokenized Mkt Cap', short(d.tokenizedMarketCap))}${box('Tokenized Vol (24h)', short(d.tokenizedVolume24h))}</div>`}
  ${contracts.length ? `<h2>Contracts</h2>${contracts.slice(0, 3).map(row).join('')}${contracts.length > 3 ? `<details><summary>Show ${contracts.length - 3} more</summary>${contracts.slice(3).map(row).join('')}</details>` : ''}<br>` : ''}
  <h2>${esc(d.symbol)} to USD converter</h2><div class="conv"><label>${esc(d.symbol)}<input id="c1" type="number" min="0" step="any" value="1" inputmode="decimal"></label><label>USD<input id="c2" type="number" min="0" step="any" inputmode="decimal"></label></div>
  <h2>Price Performance</h2><dl class="facts">${[['30d low / high', st.low30d, st.high30d], ['All-time low', st.lowAllTime, null, st.lowAllTimeTimestamp], ['All-time high', st.highAllTime, null, st.highAllTimeTimestamp]].map(([l, a, b, t]) => a == null ? '' : fact(l, price(a) + (b != null ? ' / ' + price(b) : '') + (t ? ` <span class="mute">${esc(new Date(t).toLocaleDateString('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'}))}</span>` : ''))).join('')}</dl>`;
}

export default async function (main, {slug}, signal) {
  const {detail: d, sessions} = await api('stock/' + encodeURIComponent(slug), signal); if (signal.aborted) return;
  const base = 'stock/' + encodeURIComponent(d.slug) + '/'; let last = d.assetPrice;
  const title = () => { document.title = `${d.symbol} ${price(last)} | ${d.name} | StockBoard`; }; title();
  const hasTok = d.tokenizedPrice != null;
  main.innerHTML = `<div class="stock"><aside class="side" aria-label="Key figures">${side(d)}</aside><div class="mid"><nav class="subnav" aria-label="On this page"><a href="#chart">Chart</a><a href="#markets">Markets</a>${hasTok ? '<a href="#tokens">Tokens</a>' : ''}<a href="#about">About</a><a href="/compare?s=${encodeURIComponent(d.slug)}" style="margin-left:auto;color:var(--blue)">Compare</a></nav>
  <div id="chart"><div class="chartbar">${hasTok ? seg('src', [['stock', 'Stock'], ['token', 'Tokenized']], 'stock') : ''}${seg('kind', [['line', icon('line') + '<span class="sr">Line</span>'], ['candle', icon('candle') + 'Candles']], 'line')}<div class="end" id="rng"></div><button type="button" class="btn" id="log" aria-pressed="false" title="Show equal percentage moves as equal heights">Log</button></div><div class="chart"><div class="tip"></div><div id="cv" style="height:100%"></div></div></div>
  <section id="markets"><div class="sech"><h2>${esc(d.name)} Markets</h2><div style="display:flex;gap:8px;flex-wrap:wrap">${hasTok ? seg('mk', [['stock', 'Stock'], ['spot', 'Token spot'], ['perpetual', 'Perpetual'], ['futures', 'Futures']], 'stock') : ''}</div></div><div id="mk"></div></section>
  ${hasTok ? `<section id="tokens"><div class="sech"><h2>${esc(d.name)} Tokens</h2>${seg('bk', [['0', 'All'], ['1', 'Fully backed'], ['2', 'Synthetic']], '0')}</div><div id="tk"></div></section>` : ''}
  <section id="about"><div class="sech"><h2>About ${esc(d.name)}</h2></div><div class="prose">${about(d)}</div></section></div>
  <aside class="side feed" aria-label="Attention"><h2 style="font-size:16px">Attention</h2><div id="feed"><p class="mute">Loading…</p></div></aside></div>`;

  // converter
  const c1 = $('#c1', main), c2 = $('#c2', main); const toUsd = () => { c2.value = c1.value === '' || last == null ? '' : +(c1.value * last).toFixed(2); };
  c1.oninput = toUsd; c2.oninput = () => { c1.value = c2.value === '' || !last ? '' : +(c2.value / last).toFixed(6); }; toUsd();

  // chart
  let src = 'stock', kind = 'line', rng = '1D', iv = '1d', ch = null, series = null, lastBar = null, log = false, run = 0, candleSec = 0;
  const cv = $('#cv', main), tip = $('.tip', main);
  const RANGES = [['1D', '1D'], ['7D', '7D'], ['1M', '1M'], ['1Y', '1Y'], ['All', 'All']], IV = [['15m', '15m'], ['1h', '1h'], ['4h', '4h'], ['1d', '1D'], ['7d', '1W']];
  const bar = () => { $('#rng', main).innerHTML = kind === 'line' ? seg('rng', RANGES, rng) : seg('iv', IV, iv); onSeg(main, 'rng', v => { rng = v; draw(); }); onSeg(main, 'iv', v => { iv = v; draw(); }); };
  const blank = t => { ch?.end(); ch = series = lastBar = null; cv.innerHTML = `<div class="msg">${t}</div>`; tip.textContent = ''; };
  async function draw() {
    const mine = ++run;
    try {
      const data = kind === 'line' ? await api(`${base}chart?range=${rng}`, signal) : await api(`${base}candles?interval=${iv}`, signal);
      if (mine !== run || signal.aborted) return;
      let pts = kind === 'line' ? data[src] : data; if (pts.length < 2) return blank('No chart data for this choice.');
      ch?.end(); cv.innerHTML = ''; series = null;
      const daily = kind === 'line' ? ['1Y', 'All'].includes(rng) : ['1d', '7d'].includes(iv), at = daily ? t => t : local;
      ch = make(cv, {timeScale: {timeVisible: !daily, secondsVisible: false}});
      if (kind === 'line') {
        let day = null;
        if (rng === '1D') { // show the latest trading day, or the last 24 hours for tokens
          day = src === 'stock' && (sessions?.sessions || []).find(s => pts.some(p => p[0] * 1000 >= +s.preMarketStartTime));
          const from = day ? +day.preMarketStartTime / 1000 : pts.at(-1)[0] - 86400; pts = pts.filter(p => p[0] >= from && (!day || p[0] <= +day.afterHoursEndTime / 1000));
          if (pts.length < 2) return blank('Trading has just started. The chart will fill in shortly.');
        } else if (rng === '1Y') pts = pts.filter(p => p[0] >= pts.at(-1)[0] - 366 * 86400);
        if (day) { const pre = [], after = []; for (let t = +day.preMarketStartTime / 1000; t <= +day.afterHoursEndTime / 1000; t += 300) { const ms = t * 1000; pre.push(ms <= +day.openTime ? {time: at(t), value: 1} : {time: at(t)}); if (ms >= +day.closeTime) after.push({time: at(t), value: 1}); } shade(ch.c, rising(pre), '#7a2f6314'); shade(ch.c, rising(after), '#c98a1214'); }
        volume(ch.c, rising(pts.map(p => ({time: at(p[0]), value: p[2] ?? 0}))));
        const line = rising(pts.map(p => ({time: at(p[0]), value: p[1]}))); const close = day && d.assetPrice != null && d.assetPriceChangePercent != null && d.assetPriceChangePercent > -100 ? d.assetPrice / (1 + d.assetPriceChangePercent / 100) : line[0].value; // colour by the last close, like the headline change
        series = baseline(ch.c, line, close); lastBar = line.at(-1);
      } else {
        const bars = rising(pts.map(p => ({time: at(p[0]), open: p[1], high: p[2], low: p[3], close: p[4]})));
        volume(ch.c, rising(pts.map(p => ({time: at(p[0]), value: p[5] ?? 0, color: p[4] >= p[1] ? '#1d8f8044' : '#c2552e44'})))); series = candle(ch.c, bars); lastBar = bars.at(-1);
        candleSec = {'15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '7d': 604800}[iv];
      }
      ch.c.priceScale('right').applyOptions({mode: log ? 1 : 0});
      const n = kind === 'candle' ? 140 : 0; n ? ch.c.timeScale().setVisibleLogicalRange({from: pts.length - n, to: pts.length + 3}) : ch.c.timeScale().fitContent();
      const label = (t, v) => { const w = new Date(t * 1000).toLocaleString('en-US', {timeZone: 'UTC', month: 'short', day: 'numeric', ...(daily ? {year: 'numeric'} : {hour: 'numeric', minute: '2-digit'})}); tip.textContent = v.open == null ? `${w}  ${price(v.value)}` : `${w}  O ${price(v.open)}  H ${price(v.high)}  L ${price(v.low)}  C ${price(v.close)}`; };
      const s0 = series; ch.c.subscribeCrosshairMove(e => { const v = e.seriesData?.get(s0); v ? label(e.time, v) : (tip.textContent = day0(rng, kind)); }); tip.textContent = day0(rng, kind);
    } catch (e) { if (e.name !== 'AbortError' && mine === run) { console.error(e); blank(esc(e.message)); } }
  }
  const day0 = () => kind === 'line' && rng === '1D' && src === 'stock' ? STATUS[d.marketStatus] || '' : '';
  onSeg(main, 'src', v => { src = v; if (v === 'token' && kind === 'candle') { kind = 'line'; $$('[data-seg=kind] button', main).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === 'line')); bar(); } draw(); });
  onSeg(main, 'kind', v => { kind = v; if (v === 'candle' && src === 'token') { src = 'stock'; $$('[data-seg=src] button', main).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === 'stock')); } bar(); draw(); });
  $('#log', main).onclick = e => { log = !log; e.currentTarget.setAttribute('aria-pressed', log); ch?.c.priceScale('right').applyOptions({mode: log ? 1 : 0}); };
  bar(); draw();
  const timer = setInterval(() => { if (!document.hidden && kind === 'line' && rng === '1D') draw(); }, 120000);
  signal.addEventListener('abort', () => { clearInterval(timer); ch?.end(); ch = null; });

  live([d.rwaIntId], t => {
    if (t.i !== d.rwaIntId || t.p == null) return; last = t.p; title(); if (document.activeElement !== c1 && document.activeElement !== c2) toUsd();
    if (!series || !lastBar || src !== 'stock') return;
    if (kind === 'line') { lastBar = {...lastBar, value: t.p}; series.update(lastBar); }
    else if (iv === '1d' || iv === '7d' || local(Date.now() / 1000) < lastBar.time + candleSec) { lastBar = {...lastBar, close: t.p, high: Math.max(lastBar.high, t.p), low: Math.min(lastBar.low, t.p)}; series.update(lastBar); }
  });

  // markets
  const go = (u, label) => { u = safeUrl(u); return u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${label}</a>` : dash; };
  let mk = 'stock';
  const drawMk = async () => {
    const mine = mk, host = $('#mk', main); host.innerHTML = '<div class="msg">Loading…</div>';
    try {
      if (mk === 'stock') {
        const {markets = []} = await api(base + 'brokers', signal); if (mine !== mk) return;
        table(host, {caption: 'Where to trade the stock', rows: markets, empty: 'No stock markets are listed for this company.', cols: [{label: '#', html: r => r.rank}, {label: 'Exchange', html: r => `<div class="co">${logo('exchanges', r.exchangeId, r.exchangeName)}<span>${esc(r.exchangeName)}</span></div>`}, {label: 'Ticker', html: r => esc(r.ticker)}, {label: 'Open', num: true, html: r => go(r.url, 'Open')}]});
      } else {
        const r = await api(`${base}markets?category=${mk}`, signal); if (mine !== mk) return;
        table(host, {caption: 'Token markets', rows: r.marketPairs || [], sort: 'vol', desc: true, size: 10, sizes: [10, 50, 100], empty: 'No markets of this type.', cols: [{label: '#', html: (x, n) => n + 1},
          {key: 'ex', label: 'Exchange', val: x => x.exchangeName, html: x => `<div class="co">${logo('exchanges', x.exchangeId, x.exchangeName)}<span>${esc(x.exchangeName)}</span></div>`}, {key: 'pair', label: 'Pair', val: x => x.marketPair, html: x => { const u = safeUrl(x.marketUrl); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">${esc(x.marketPair)}</a>` : esc(x.marketPair); }},
          {key: 'price', label: 'Price', num: true, val: x => x.price, html: x => price(x.price)}, {key: 'dn', label: '-2% Depth', num: true, tip: 'Amount needed to move the price down 2%', val: x => x.depthUsdNegativeTwo, html: x => x.depthUsdNegativeTwo ? short(x.depthUsdNegativeTwo) : dash}, {key: 'dp', label: '+2% Depth', num: true, tip: 'Amount needed to move the price up 2%', val: x => x.depthUsdPositiveTwo, html: x => x.depthUsdPositiveTwo ? short(x.depthUsdPositiveTwo) : dash},
          {key: 'vol', label: 'Volume (24h)', num: true, val: x => x.volumeUsd, html: x => short(x.volumeUsd)}, {key: 'type', label: 'Type', val: x => x.centerType, html: x => esc((x.centerType || '').toUpperCase())}]});
      }
    } catch (e) { if (e.name !== 'AbortError' && mine === mk) failed(host, e, drawMk); }
  };
  onSeg(main, 'mk', v => { mk = v; drawMk(); }); drawMk();

  // tokens
  let bk = '0'; const drawTk = async () => {
    const mine = bk, host = $('#tk', main);
    try {
      const {assetInfoList = []} = await api(`${base}tokens?backing=${bk}`, signal); if (mine !== bk) return; const q = r => (r.quotes || [])[0] || {};
      table(host, {caption: 'Tokens of this stock', rows: assetInfoList, sort: 'mcap', desc: true, size: 10, sizes: [10, 50], empty: 'No tokens of this type.', cols: [
        {key: 'sym', label: 'Token', val: r => r.symbol, html: r => `<div class="co">${logo('coins', r.id, r.symbol)}<div title="${esc(r.name)}">${esc(r.symbol)}${r.contractAddresses?.[0] ? `<div class="mute" style="font-size:11px">${esc(cut(r.contractAddresses[0]))}</div>` : ''}</div></div>`},
        {key: 'iss', label: 'Issuer', val: r => r.issuerName, html: r => r.issuerName ? `<div class="co">${logo('issuer', r.issuerId, r.issuerName, 20)}<span>${esc(r.issuerName)}</span></div>` : dash}, {key: 'price', label: 'Price', num: true, val: r => r.price, html: r => price(r.price)}, {key: 'chg', label: '24h %', num: true, val: r => q(r).percentChange24h, html: r => chg(q(r).percentChange24h)},
        {key: 'mcap', label: 'Market Cap', num: true, val: r => r.marketCap || null, html: r => r.marketCap ? short(r.marketCap) : dash}, {key: 'vol', label: 'Volume (24h)', num: true, val: r => r.volume24h, html: r => short(r.volume24h)}]});
    } catch (e) { if (e.name !== 'AbortError' && mine === bk) failed(host, e, drawTk); }
  };
  if (hasTok) { onSeg(main, 'bk', v => { bk = v; drawTk(); }); drawTk(); }

  // community
  const feed = $('#feed', main);
  try {
    const s = await api(base + 'social', signal), m = s.sentiment, score = m?.mindshareDisplay;
    feed.innerHTML = (m ? `<div class="boxes">${box('Attention score', score == null ? '--' : (+score).toFixed(0), '', 'How much this stock is being talked about')}${box('Attention change', chg(m.mindshareDisplayChangePercentage))}</div>` : '') + `<p class="mute">${s.posts.length ? `${s.posts.length} recent community posts mention this stock.` : esc(s.error || 'No recent posts mention this stock.')}</p>`;
  } catch (e) { if (e.name !== 'AbortError') feed.innerHTML = `<p class="mute">${esc(e.message)}</p>`; }
}
