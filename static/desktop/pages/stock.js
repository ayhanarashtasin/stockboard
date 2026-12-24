import {$, $$, esc, api, live, logo, icon, price, short, chg, safeUrl, seg, onSeg, starBtn, statusIcon, STATUS, extTag, ago} from '../lib.js';
import {make, baseline, candle, volume, shade, local, rising} from '../chart.js';

const box = (l, v, wide = '', tip = '') => `<div class="box ${wide}" ${tip ? `title="${esc(tip)}"` : ''}>${l}<b>${v}</b></div>`;
const range = (l, lo, hi, now, cur) => {
  const p = lo != null && hi != null && hi > lo ? Math.max(0, Math.min(100, (now - lo) / (hi - lo) * 100)) : null;
  return `<div class="box wide">${l}<div class="spread"><b>${price(lo, cur)}</b><b>${price(hi, cur)}</b></div>${p == null ? '' : `<div class="range"><i style="left:${p}%"></i></div>`}</div>`;
};

function about(d) {
  return `<p>${esc(d.name)} trades as <b>${esc(d.sym)}</b> on <b>${esc(d.exName || d.ex)}</b>${d.country ? ` (${esc(d.country)})` : ''}${d.mcap ? ` and is valued at ${short(d.mcap)}` : ''}.${d.sector ? ` Sector: ${esc(d.sector)}.` : ''}${d.industry ? ` Industry: ${esc(d.industry)}.` : ''}${d.employees ? ` It has about ${Math.round(d.employees).toLocaleString('en-US')} employees.` : ''}</p>
  <p><a href="https://www.tradingview.com/symbols/${encodeURIComponent(d.ex)}-${encodeURIComponent(d.sym)}/" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">View ${esc(d.tv)} on TradingView</a></p>`;
}

function side(d) {
  const fact = (l, v) => v ? `<div><dt>${l}</dt><dd title="${esc(String(v).replace(/<[^>]+>/g, ''))}">${v}</dd></div>` : '';
  const extLine = d.status === 'pre_market'
    ? `Pre-market live · Prev Close ${price(d.regPrice, d.cur)} (${d.regChg != null ? (d.regChg >= 0 ? '+' : '') + d.regChg.toFixed(2) + '%' : '--'})`
    : d.status === 'post_market'
      ? `After-hours live · Reg Close ${price(d.regPrice, d.cur)}`
      : `${STATUS[d.status] || 'Live'} · Extended hours enabled`;
  return `<div class="id">${logo(d.logo, d.sym)}<h1>${esc(d.name)}</h1><span class="mute">${esc(d.sym)}</span>${d.rank ? `<span class="rank">#${d.rank}</span>` : ''}<span style="margin-left:auto">${starBtn(d)}</span></div>
  <div class="big"><b data-p="${esc(d.tv)}" data-v="${d.price ?? ''}" data-cur="${esc(d.cur)}">${price(d.price, d.cur)}</b>${chg(d.chg, `data-c="${esc(d.tv)}"`)} ${extTag(d.status)}</div>
  <div class="when" id="dt-when">${statusIcon(d.status).replace('class="i', 'style="width:14px;height:14px;vertical-align:-2px" class="i')} ${esc(extLine)}</div>
  <div class="boxes">${box('Market cap', short(d.mcap))}${box('Daily Volume', short(d.vol))}${box('P/E Ratio', d.pe != null ? d.pe.toFixed(2) : '--', '', 'Share price divided by yearly earnings per share')}${box('Dividend Yield', d.divYield == null ? '--' : d.divYield.toFixed(2) + '%')}${box('EPS (TTM)', d.eps == null ? '--' : price(d.eps, d.cur), 'wide')}${range('Day Range', d.low, d.high, d.price, d.cur)}${range('52-Week Range', d.low52w, d.high52w, d.price, d.cur)}</div>
  <dl class="facts">${fact('Exchange', esc(d.exName || d.ex))}${fact('Symbol', esc(d.tv))}${fact('Currency', esc(d.cur))}${fact('Sector', esc(d.sector || ''))}${fact('Industry', esc(d.industry || ''))}${fact('Country', esc(d.country || ''))}${fact('Employees', d.employees ? Math.round(d.employees).toLocaleString('en-US') : '')}${fact('Beta (1Y)', d.beta != null ? d.beta.toFixed(2) : '')}</dl>
  <h2>${esc(d.sym)} to ${esc(d.cur)} converter</h2><div class="conv"><label>${esc(d.sym)}<input id="c1" type="number" min="0" step="any" value="1" inputmode="decimal"></label><label>${esc(d.cur)}<input id="c2" type="number" min="0" step="any" inputmode="decimal"></label></div>
  <h2>Price Performance</h2><dl class="facts">${fact('1h / 7d', `${chg(d.chg1h)} / ${chg(d.chg7d)}`)}${fact('30d / 1Y', `${chg(d.chg30d)} / ${chg(d.chg1y)}`)}${fact('Year to Date', chg(d.chgYtd))}${fact('All-time low', d.atl != null ? price(d.atl, d.cur) : '')}${fact('All-time high', d.ath != null ? price(d.ath, d.cur) : '')}</dl>`;
}

function etHourMin(epochSec) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(new Date(epochSec * 1000));
    return (+parts.find(p => p.type === 'hour').value % 24) * 60 + (+parts.find(p => p.type === 'minute').value);
  } catch { return 720; }
}

export default async function (main, {tv: ident}, signal) {
  const {detail: d} = await api('stock/' + encodeURIComponent(ident), signal);
  if (signal.aborted) return;
  const base = 'stock/' + encodeURIComponent(d.tv) + '/';
  let last = d.price;
  const title = () => { document.title = `${d.sym} ${price(last, d.cur)} | ${d.name} | StockBoard`; };
  title();

  main.innerHTML = `<div class="stock"><aside class="side" aria-label="Key figures">${side(d)}</aside><div class="mid"><nav class="subnav" aria-label="On this page"><a href="#chart">Chart</a><a href="#fundamentals">Fundamentals</a><a href="#about">About</a><a href="#news">News</a><a href="/compare?s=${encodeURIComponent(d.tv)}" style="margin-left:auto;color:var(--blue)">Compare</a></nav>
  <div id="chart"><div class="chartbar">${seg('kind', [['line', icon('line') + '<span class="sr">Line</span>'], ['candle', icon('candle') + 'Candles']], 'line')}<div class="end" id="rng"></div><button type="button" class="btn" id="log" aria-pressed="false" title="Show equal percentage moves as equal heights">Log</button></div><div class="chart"><div class="tip"></div><div id="cv" style="height:100%"></div></div></div>
  <section id="fundamentals"><div class="sech"><h2>Key Fundamentals</h2></div><div class="boxes" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">${box('Open', price(d.open, d.cur))}${box('Previous Close', price(d.prevClose ?? d.regPrice, d.cur))}${box('Share Volume', short(d.sharesVol, ''))}${box('Shares Out', short(d.shares, ''))}${box('Revenue (TTM)', short(d.revenue))}${box('Net Income (TTM)', short(d.netIncome))}</div></section>
  <section id="about"><div class="sech"><h2>About ${esc(d.name)}</h2></div><div class="prose">${about(d)}</div></section></div>
  <aside class="side feed" id="news" aria-label="Latest news"><h2 style="font-size:16px">TradingView News</h2><div id="feed"><p class="mute">Loading headlines…</p></div></aside></div>`;

  // converter
  const c1 = $('#c1', main), c2 = $('#c2', main);
  const toCur = () => { c2.value = c1.value === '' || last == null ? '' : +(c1.value * last).toFixed(2); };
  c1.oninput = toCur;
  c2.oninput = () => { c1.value = c2.value === '' || !last ? '' : +(c2.value / last).toFixed(6); };
  toCur();

  // extended-hours TradingView chart
  let kind = 'line', rng = '1D', iv = '15m', ch = null, series = null, lastBar = null, log = false, run = 0;
  const cv = $('#cv', main), tip = $('.tip', main);
  const RANGES = [['1D', '1D'], ['7D', '7D'], ['1M', '1M'], ['3M', '3M'], ['1Y', '1Y'], ['All', 'All']];
  const IV = [['5m', '5m'], ['15m', '15m'], ['1h', '1h'], ['4h', '4h'], ['1d', '1D'], ['1w', '1W']];
  const bar = () => {
    $('#rng', main).innerHTML = kind === 'line' ? seg('rng', RANGES, rng) : seg('iv', IV, iv);
    onSeg(main, 'rng', v => { rng = v; draw(); });
    onSeg(main, 'iv', v => { iv = v; draw(); });
  };
  const blank = t => { ch?.end(); ch = series = lastBar = null; cv.innerHTML = `<div class="msg">${t}</div>`; tip.textContent = ''; };
  const day0 = () => kind === 'line' && rng === '1D' ? `${STATUS[d.status] || 'Live'} · Extended hours ON` : '';

  async function draw() {
    const mine = ++run;
    try {
      const data = kind === 'line' ? await api(`${base}chart?range=${rng}`, signal) : await api(`${base}candles?interval=${iv}`, signal);
      if (mine !== run || signal.aborted) return;
      let bars = data.bars || [];
      if (bars.length < 2) return blank('No chart data for this choice.');
      const daily = kind === 'line' ? ['1Y', 'All'].includes(rng) : ['1d', '1w'].includes(iv);
      if (kind === 'line' && rng === '1D' && bars.length > 20) {
        const sliced = bars.filter(b => b[0] >= bars[bars.length - 1][0] - 20 * 3600);
        if (sliced.length >= 6) bars = sliced;
      }
      ch?.end(); cv.innerHTML = ''; series = null;
      const at = daily ? t => t : local;
      ch = make(cv, {timeScale: {timeVisible: !daily, secondsVisible: false}}, d.cur);
      if (kind === 'line' && rng === '1D' && d.isUs) {
        const pre = [], after = [];
        for (const b of bars) {
          const hm = etHourMin(b[0]), t = at(b[0]);
          pre.push(hm < 570 ? {time: t, value: 1} : {time: t});
          after.push(hm >= 960 ? {time: t, value: 1} : {time: t});
        }
        if (pre.some(p => p.value)) shade(ch.c, rising(pre), '#7a2f6314');
        if (after.some(p => p.value)) shade(ch.c, rising(after), '#c98a1214');
      }
      if (kind === 'line') {
        volume(ch.c, rising(bars.map(b => ({time: at(b[0]), value: b[5] ?? 0}))));
        const line = rising(bars.map(b => ({time: at(b[0]), value: b[4]})));
        const close = rng === '1D' && data.prevClose ? data.prevClose : line[0].value;
        series = baseline(ch.c, line, close);
        lastBar = line[line.length - 1];
      } else {
        const ohlc = rising(bars.map(b => ({time: at(b[0]), open: b[1], high: b[2], low: b[3], close: b[4]})));
        volume(ch.c, rising(bars.map(b => ({time: at(b[0]), value: b[5] ?? 0, color: b[4] >= b[1] ? '#1d8f8044' : '#c2552e44'}))));
        series = candle(ch.c, ohlc);
        lastBar = ohlc[ohlc.length - 1];
      }
      ch.c.priceScale('right').applyOptions({mode: log ? 1 : 0});
      ch.c.timeScale().fitContent();
      const s0 = series;
      ch.c.subscribeCrosshairMove(e => {
        const v = e.seriesData?.get(s0);
        if (!v) { tip.textContent = day0(); return; }
        const w = new Date(e.time * 1000).toLocaleString('en-US', {timeZone: 'UTC', month: 'short', day: 'numeric', ...(daily ? {year: 'numeric'} : {hour: 'numeric', minute: '2-digit'})});
        tip.textContent = v.open == null ? `${w}  ${price(v.value, d.cur)}` : `${w}  O ${price(v.open, d.cur)}  H ${price(v.high, d.cur)}  L ${price(v.low, d.cur)}  C ${price(v.close, d.cur)}`;
      });
      tip.textContent = day0();
    } catch (e) { if (e.name !== 'AbortError' && mine === run) blank(esc(e.message)); }
  }

  onSeg(main, 'kind', v => { kind = v; bar(); draw(); });
  $('#log', main).onclick = e => { log = !log; e.currentTarget.setAttribute('aria-pressed', log); ch?.c.priceScale('right').applyOptions({mode: log ? 1 : 0}); };
  bar(); draw();
  const timer = setInterval(() => { if (!document.hidden && kind === 'line' && rng === '1D') draw(); }, 120000);
  signal.addEventListener('abort', () => { clearInterval(timer); ch?.end(); ch = null; });

  live([d.tv], t => {
    if (t.s !== d.tv || t.p == null) return;
    last = t.p; title();
    if (document.activeElement !== c1 && document.activeElement !== c2) toCur();
    if (!series || !lastBar) return;
    if (kind === 'line') { lastBar = {...lastBar, value: t.p}; series.update(lastBar); }
    else { lastBar = {...lastBar, close: t.p, high: Math.max(lastBar.high, t.p), low: Math.min(lastBar.low, t.p)}; series.update(lastBar); }
  });

  // Live TradingView news in .feed
  const feed = $('#feed', main);
  try {
    const {items = []} = await api(base + 'news', signal);
    if (signal.aborted) return;
    feed.innerHTML = items.slice(0, 8).map(n => {
      const u = safeUrl(n.url);
      return `<article class="post"><header><b>${esc(n.source)}</b><span class="mute" style="margin-left:auto">${ago(n.time)}</span></header><p>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="color:var(--text)">${esc(n.title)}</a>` : esc(n.title)}</p></article>`;
    }).join('') || '<p class="mute">No recent headlines for this stock.</p>';
  } catch (e) { if (e.name !== 'AbortError') feed.innerHTML = `<p class="mute">${esc(e.message)}</p>`; }
}
