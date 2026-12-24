import {
  $, $$, esc, api, live, logo, icon, price, short, chg, chgPill, dir,
  sessPill, watchlists, store, ago, safeUrl, openSheet, toast,
} from '../lib.js';
import {setAppBar} from '../app.js';
import {make, baseline, candle, volume, shade, local, rising} from '../chart.js';

const RANGES = [['1D', '1D'], ['7D', '7D'], ['1M', '1M'], ['3M', '3M'], ['1Y', '1Y'], ['All', 'All']];
const CANDLES = [['5m', '5m'], ['15m', '15m'], ['1h', '1h'], ['4h', '4h'], ['1d', '1D'], ['1w', '1W']];

function rangeBar(label, lo, hi, now, cur) {
  const p = lo != null && hi != null && hi > lo ? Math.max(0, Math.min(100, ((now - lo) / (hi - lo)) * 100)) : null;
  return `<div class="range-card">
    <div class="mute" style="font-size:12px;font-weight:600">${label}</div>
    <div class="range-labels"><span>${price(lo, cur)}</span><span>${price(hi, cur)}</span></div>
    <div class="range-track"><div class="range-fill"></div>${p != null ? `<i class="range-dot" style="left:${p}%"></i>` : ''}</div>
  </div>`;
}

function openQuickAlert(d) {
  openSheet(`
    <div class="sheet-title">Price Alert · ${esc(d.sym)}</div>
    <form id="qa-form" style="padding:4px 18px 10px">
      <div class="field"><label>Notify when ${esc(d.sym)} (${esc(d.ex)}) is</label>
        <select class="input" name="dir"><option value="above">Above</option><option value="below">Below</option></select>
      </div>
      <div class="field"><label>Target price (${esc(d.cur)})</label>
        <input class="input" name="at" type="number" step="any" min="0" value="${d.price != null ? +Number(d.price).toPrecision(6) : ''}" required>
      </div>
      <button class="btn-primary">Create Alert</button>
    </form>
  `, {
    onMount(body, close) {
      $('#qa-form', body).onsubmit = e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const at = +fd.get('at');
        if (!(at > 0)) return toast('Enter a valid price');
        const list = store.get('alerts');
        list.push({id: Date.now().toString(36), tv: d.tv, sym: d.sym, name: d.name, ex: d.ex, cur: d.cur, dir: fd.get('dir'), at});
        store.set('alerts', list);
        toast(`Alert set for ${d.sym} ${fd.get('dir')} ${price(at, d.cur)}`);
        close();
      };
    },
  });
}

function openQuickConverter(d) {
  openSheet(`
    <div class="sheet-title">${esc(d.sym)} Converter</div>
    <div style="padding:4px 18px 14px">
      <div class="field"><label>${esc(d.sym)} Shares</label><input class="input" id="qc-sh" type="number" step="any" min="0" value="1"></div>
      <div class="field"><label>Value (${esc(d.cur)})</label><input class="input" id="qc-val" type="number" step="any" min="0" value="${d.price != null ? (+d.price).toFixed(2) : ''}"></div>
    </div>
  `, {
    onMount(body) {
      const a = $('#qc-sh', body), b = $('#qc-val', body), p = d.price || 0;
      a.oninput = () => { b.value = a.value === '' || !p ? '' : (+a.value * p).toFixed(2); };
      b.oninput = () => { a.value = b.value === '' || !p ? '' : (+b.value / p).toFixed(6); };
    },
  });
}

// Identify pre-market / after-hours time-of-day shading for US extended hours bars (04:00-09:30 & 16:00-20:00 ET)
function etHourMin(epochSec) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(new Date(epochSec * 1000));
    const h = +parts.find(p => p.type === 'hour').value % 24;
    const m = +parts.find(p => p.type === 'minute').value;
    return h * 60 + m;
  } catch {
    return 720;
  }
}

export default async function (main, {tv: ident}, signal) {
  const {detail: d} = await api('stock/' + encodeURIComponent(ident), signal);
  if (signal.aborted) return;

  let curPrice = d.price;
  const setTitle = () => { document.title = `${d.sym} ${price(curPrice, d.cur)} | ${d.name} | StockBoard`; };
  setTitle();

  // Exact CoinMarketCap Detail App Bar: < Back | Logo + Ticker + Exchange | Search · Star · Share
  const renderAppBar = () => {
    const starred = watchlists.has(d.tv);
    setAppBar(`
      <button type="button" class="icon-hit" id="dt-back" aria-label="Back">${icon('back')}</button>
      <div class="detail-head">
        ${logo(d.logo, d.sym, 'sm')}
        <b>${esc(d.sym)}</b>
        <span class="ex-chip">${esc(d.ex)}</span>
      </div>
      <div class="appbar-actions" style="margin-left:0">
        <a href="/search" class="icon-hit" aria-label="Search">${icon('search')}</a>
        <button type="button" class="icon-hit ${starred ? 'star-on' : ''}" id="dt-star" aria-label="Watchlist">${icon('star')}</button>
        <button type="button" class="icon-hit" id="dt-share" aria-label="Share">${icon('share')}</button>
      </div>
    `);
    $('#dt-back').onclick = () => history.length > 1 ? history.back() : (location.href = '/');
    $('#dt-star').onclick = () => { watchlists.toggle(d.tv, d.sym); renderAppBar(); };
    $('#dt-share').onclick = async () => {
      const url = location.href;
      try {
        if (navigator.share) await navigator.share({title: `${d.sym} · ${d.name}`, url});
        else { await navigator.clipboard.writeText(url); toast('Link copied'); }
      } catch {}
    };
  };
  renderAppBar();

  const extSummary = () => {
    const isPre = d.status === 'pre_market';
    const isAh = d.status === 'post_market';
    if (isPre) {
      return `<span class="sess-tag pre">PRE</span> <span>Prev Close <b>${price(d.regPrice, d.cur)}</b> ${chg(d.regChg)}</span>`;
    }
    if (isAh) {
      return `<span class="sess-tag ah">AH</span> <span>After-hours ${chg(d.extChg)} · Close <b>${price(d.regPrice, d.cur)}</b> ${chg(d.regChg)}</span>`;
    }
    if (d.status === 'open') {
      return `<span class="sess-tag open">LIVE</span> <span>${esc(d.exName || d.ex)} · Extended hours active</span>`;
    }
    return `<span class="sess-tag closed">CLOSED</span> <span>${esc(d.exName || d.ex)} · Latest extended close</span>`;
  };

  let subTab = 'overview';
  let kind = 'line', rng = '1D', iv = '5m', logScale = false;
  let ch = null, series = null, lastBar = null, run = 0;

  main.innerHTML = `
    <nav class="subtabs" id="dt-tabs" aria-label="Stock sections">
      <button type="button" data-t="overview" aria-selected="true">Overview</button>
      <button type="button" data-t="stats" aria-selected="false">Stats</button>
      <button type="button" data-t="news" aria-selected="false">News</button>
      <button type="button" data-t="about" aria-selected="false">About</button>
    </nav>
    <div class="dt-wrap">
      <div id="dt-news-pill" class="news-row" style="padding-top:10px;padding-bottom:2px;display:none"></div>

      <section id="pane-overview">
        <div class="dt-hero">
          <div class="dt-name-row">
            <span class="dt-name">${esc(d.name)}</span>
            ${d.rank ? `<span class="rank-badge">#${d.rank}</span>` : ''}
            <span class="rank-badge">${esc(d.ex)}</span>
            ${d.cur !== 'USD' ? `<span class="rank-badge">${esc(d.cur)}</span>` : ''}
          </div>
          <div class="dt-price-row">
            <span class="dt-price" data-p="${esc(d.tv)}" data-v="${d.price ?? ''}" data-cur="${esc(d.cur)}">${price(d.price, d.cur)}</span>
            <div class="dt-price-right">
              <button type="button" class="bell-btn" id="dt-bell" aria-label="Create price alert">${icon('bell')}</button>
              ${chgPill(d.chg, 'solid', `data-c="${esc(d.tv)}" data-pill="solid"`)}
            </div>
          </div>
          <div class="dt-ext-line" id="dt-ext-line">${extSummary()}</div>
        </div>

        <div class="tf-row">
          <div class="seg" id="tf-seg"></div>
          <button type="button" class="chart-mode-btn" id="ch-kind" aria-pressed="false" title="Candlestick chart">${icon('candle')}</button>
          <button type="button" class="chart-mode-btn" id="ch-log" aria-pressed="false" title="Log scale" style="font-size:11.5px;font-weight:700">Log</button>
        </div>

        <div class="chart-box">
          <div class="chart-sess-float" id="ch-sess">${sessPill(d.status)}</div>
          <div class="chart-tip" id="ch-tip"></div>
          <div id="cv" style="height:100%"></div>
        </div>

        <div class="dt-section">
          <div class="stat-strip-card">
            <div class="stat-strip-head">
              <h2>Statistics</h2>
              <button type="button" id="go-stats" style="color:var(--blue);font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:2px">All stats ${icon('chev-right')}</button>
            </div>
            <div class="stat-4">
              <div><label>Mkt. Cap</label><b>${short(d.mcap)}</b></div>
              <div><label>Vol 24h</label><b>${short(d.vol)}</b></div>
              <div><label>P/E (TTM)</label><b>${d.pe != null ? d.pe.toFixed(2) : '--'}</b></div>
              <div><label>YTD %</label><b>${chg(d.chgYtd)}</b></div>
            </div>
          </div>
        </div>

        <div class="action-3">
          <a href="/compare?s=${encodeURIComponent(d.tv)}" class="action-pill">${icon('compare')}Compare</a>
          <button type="button" class="action-pill" id="dt-conv">${icon('calc')}Converter</button>
          <button type="button" class="action-pill" id="dt-about-btn">${icon('info')}About</button>
        </div>

        <div class="dt-section">
          ${rangeBar('Day Range', d.low, d.high, d.price, d.cur)}
          ${rangeBar('52-Week Range', d.low52w, d.high52w, d.price, d.cur)}
        </div>
      </section>

      <section id="pane-stats" hidden class="dt-section" style="padding-top:14px">
        <div class="stat-grid">
          <div class="stat-tile"><label>Market Cap (USD)</label><b>${short(d.mcap)}</b></div>
          <div class="stat-tile"><label>24h Value Traded</label><b>${short(d.vol)}</b></div>
          <div class="stat-tile"><label>Share Volume</label><b>${short(d.sharesVol, '')}</b></div>
          <div class="stat-tile"><label>Open</label><b>${price(d.open, d.cur)}</b></div>
          <div class="stat-tile"><label>Previous Close</label><b>${price(d.prevClose ?? d.regPrice, d.cur)}</b></div>
          <div class="stat-tile"><label>P/E Ratio (TTM)</label><b>${d.pe != null ? d.pe.toFixed(2) : '--'}</b></div>
          <div class="stat-tile"><label>EPS (TTM)</label><b>${d.eps != null ? price(d.eps, d.cur) : '--'}</b></div>
          <div class="stat-tile"><label>Dividend Yield</label><b>${d.divYield != null ? d.divYield.toFixed(2) + '%' : '--'}</b></div>
          <div class="stat-tile"><label>Beta (1Y)</label><b>${d.beta != null ? d.beta.toFixed(2) : '--'}</b></div>
          <div class="stat-tile"><label>All-Time High</label><b>${price(d.ath, d.cur)}</b></div>
          <div class="stat-tile"><label>All-Time Low</label><b>${price(d.atl, d.cur)}</b></div>
          <div class="stat-tile"><label>Shares Out</label><b>${short(d.shares, '')}</b></div>
        </div>
        <div style="margin-top:14px" class="stat-strip-card">
          <h2 style="font-size:14px;font-weight:700;margin-bottom:8px">Performance</h2>
          <div class="dl-list">
            <div class="dl-row"><span>1 Hour</span><b>${chg(d.chg1h)}</b></div>
            <div class="dl-row"><span>Today (Live)</span><b>${chg(d.chg)}</b></div>
            <div class="dl-row"><span>7 Days</span><b>${chg(d.chg7d)}</b></div>
            <div class="dl-row"><span>30 Days</span><b>${chg(d.chg30d)}</b></div>
            <div class="dl-row"><span>90 Days</span><b>${chg(d.chg90d)}</b></div>
            <div class="dl-row"><span>1 Year</span><b>${chg(d.chg1y)}</b></div>
            <div class="dl-row"><span>Year to Date</span><b>${chg(d.chgYtd)}</b></div>
          </div>
        </div>
      </section>

      <section id="pane-news" hidden>
        <div id="dt-news-list" class="news-list"><div class="msg">Loading news from TradingView…</div></div>
      </section>

      <section id="pane-about" hidden class="dt-section" style="padding-top:14px">
        <div class="stat-strip-card">
          <h2 style="font-size:16px;font-weight:700;margin-bottom:10px">About ${esc(d.name)}</h2>
          <p class="mute" style="line-height:1.6;margin-bottom:14px">
            ${esc(d.name)} trades under ticker <b>${esc(d.sym)}</b> on <b>${esc(d.exName || d.ex)}</b>${d.country ? ` (${esc(d.country)})` : ''}.
            ${d.sector ? `Sector: <b>${esc(d.sector)}</b>` : ''}${d.industry ? ` · Industry: <b>${esc(d.industry)}</b>.` : ''}
            ${d.mcap ? ` Market capitalization is <b>${short(d.mcap)}</b>.` : ''}
          </p>
          <div class="dl-list">
            <div class="dl-row"><span>TradingView Symbol</span><b>${esc(d.tv)}</b></div>
            <div class="dl-row"><span>Exchange</span><b>${esc(d.exName || d.ex)} (${esc(d.ex)})</b></div>
            <div class="dl-row"><span>Currency</span><b>${esc(d.cur)}</b></div>
            ${d.sector ? `<div class="dl-row"><span>Sector</span><b>${esc(d.sector)}</b></div>` : ''}
            ${d.industry ? `<div class="dl-row"><span>Industry</span><b>${esc(d.industry)}</b></div>` : ''}
            ${d.employees ? `<div class="dl-row"><span>Employees</span><b>${Math.round(d.employees).toLocaleString('en-US')}</b></div>` : ''}
            ${d.revenue ? `<div class="dl-row"><span>Revenue (TTM)</span><b>${short(d.revenue)}</b></div>` : ''}
            ${d.netIncome ? `<div class="dl-row"><span>Net Income (TTM)</span><b>${short(d.netIncome)}</b></div>` : ''}
          </div>
          <div style="margin-top:14px">
            <a class="btn-soft" style="width:100%" href="https://www.tradingview.com/symbols/${encodeURIComponent(d.ex)}-${encodeURIComponent(d.sym)}/" target="_blank" rel="noopener noreferrer">Open on TradingView ${icon('ext')}</a>
          </div>
        </div>
      </section>
    </div>
  `;

  // Sub-tab switcher
  const switchTab = t => {
    subTab = t;
    $$('#dt-tabs button', main).forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
    ['overview', 'stats', 'news', 'about'].forEach(p => { $(`#pane-${p}`, main).hidden = p !== t; });
  };
  $$('#dt-tabs button', main).forEach(b => b.onclick = () => switchTab(b.dataset.t));
  $('#go-stats', main).onclick = () => switchTab('stats');
  $('#dt-about-btn', main).onclick = () => switchTab('about');
  $('#dt-bell', main).onclick = () => openQuickAlert(d);
  $('#dt-conv', main).onclick = () => openQuickConverter(d);

  // Chart timeframe buttons & drawing (extended hours ON by default!)
  const cv = $('#cv', main), tip = $('#ch-tip', main);
  const drawTfSeg = () => {
    const items = kind === 'line' ? RANGES : CANDLES;
    const cur = kind === 'line' ? rng : iv;
    $('#tf-seg', main).innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('');
    $$('#tf-seg button', main).forEach(b => b.onclick = () => {
      if (kind === 'line') rng = b.dataset.v; else iv = b.dataset.v;
      drawTfSeg();
      drawChart();
    });
  };

  async function drawChart() {
    const mine = ++run;
    try {
      const path = kind === 'line'
        ? `stock/${encodeURIComponent(d.tv)}/chart?range=${rng}`
        : `stock/${encodeURIComponent(d.tv)}/candles?interval=${iv}`;
      const data = await api(path, signal);
      if (mine !== run || signal.aborted) return;
      let bars = data.bars || [];
      if (bars.length < 2) {
        ch?.end(); ch = series = lastBar = null;
        cv.innerHTML = '<div class="msg">No chart bars available for this range.</div>';
        return;
      }

      // On 1D, slice to the most recent trading day (including pre-market 04:00 & after-hours 20:00!)
      const daily = kind === 'line' ? ['1Y', 'All'].includes(rng) : ['1d', '1w'].includes(iv);
      if (kind === 'line' && rng === '1D' && bars.length > 20) {
        const lastTs = bars[bars.length - 1][0];
        const cutoff = lastTs - 20 * 3600;
        const sliced = bars.filter(b => b[0] >= cutoff);
        if (sliced.length >= 6) bars = sliced;
      }

      ch?.end(); cv.innerHTML = ''; series = null;
      const at = daily ? t => t : local;
      ch = make(cv, {timeScale: {timeVisible: !daily, secondsVisible: false}}, d.cur);

      // Shade Pre-market (04:00-09:30 ET) & After-hours (16:00-20:00 ET) on 1D US charts!
      if (kind === 'line' && rng === '1D' && d.isUs) {
        const pre = [], ah = [];
        for (const b of bars) {
          const hm = etHourMin(b[0]), t = at(b[0]);
          if (hm < 570) pre.push({time: t, value: 1}); else pre.push({time: t});
          if (hm >= 960) ah.push({time: t, value: 1}); else ah.push({time: t});
        }
        if (pre.some(p => p.value)) shade(ch.c, rising(pre), 'rgba(217,119,6,0.08)');
        if (ah.some(p => p.value)) shade(ch.c, rising(ah), 'rgba(79,70,229,0.08)');
      }

      if (kind === 'line') {
        volume(ch.c, rising(bars.map(b => ({time: at(b[0]), value: b[5] ?? 0}))));
        const pts = rising(bars.map(b => ({time: at(b[0]), value: b[4]})));
        const baseVal = rng === '1D' && data.prevClose ? data.prevClose : pts[0].value;
        series = baseline(ch.c, pts, baseVal);
        lastBar = pts[pts.length - 1];
      } else {
        const ohlc = rising(bars.map(b => ({time: at(b[0]), open: b[1], high: b[2], low: b[3], close: b[4]})));
        volume(ch.c, rising(bars.map(b => ({time: at(b[0]), value: b[5] ?? 0, color: b[4] >= b[1] ? 'rgba(22,199,132,0.28)' : 'rgba(234,57,67,0.28)'}))));
        series = candle(ch.c, ohlc);
        lastBar = ohlc[ohlc.length - 1];
      }

      ch.c.priceScale('right').applyOptions({mode: logScale ? 1 : 0});
      ch.c.timeScale().fitContent();

      const s0 = series;
      ch.c.subscribeCrosshairMove(e => {
        const v = e.seriesData?.get(s0);
        if (!v) { tip.textContent = ''; return; }
        const when = new Date(e.time * 1000).toLocaleString('en-US', {timeZone: 'UTC', month: 'short', day: 'numeric', ...(daily ? {year: 'numeric'} : {hour: 'numeric', minute: '2-digit'})});
        tip.textContent = v.open == null
          ? `${when} · ${price(v.value, d.cur)}`
          : `${when} · O ${price(v.open, d.cur)} H ${price(v.high, d.cur)} L ${price(v.low, d.cur)} C ${price(v.close, d.cur)}`;
      });
    } catch (e) {
      if (e.name !== 'AbortError' && mine === run) {
        cv.innerHTML = `<div class="msg">${esc(e.message)}</div>`;
      }
    }
  }

  $('#ch-kind', main).onclick = e => {
    kind = kind === 'line' ? 'candle' : 'line';
    e.currentTarget.setAttribute('aria-pressed', kind === 'candle');
    drawTfSeg(); drawChart();
  };
  $('#ch-log', main).onclick = e => {
    logScale = !logScale;
    e.currentTarget.setAttribute('aria-pressed', logScale);
    ch?.c.priceScale('right').applyOptions({mode: logScale ? 1 : 0});
  };

  drawTfSeg();
  drawChart();
  signal.addEventListener('abort', () => { ch?.end(); ch = null; });

  // Live TradingView WebSocket ticks -> update hero price, session badge, and live chart bar!
  live([d.tv], t => {
    if (t.s !== d.tv || t.p == null) return;
    curPrice = t.p; d.price = t.p;
    if (t.c != null) d.chg = t.c;
    if (t.rp != null) d.regPrice = t.rp;
    if (t.rc != null) d.regChg = t.rc;
    if (t.ep != null) d.extPrice = t.ep;
    if (t.ec != null) d.extChg = t.ec;
    if (t.st && t.st !== d.status) {
      d.status = t.st;
      $('#ch-sess', main).innerHTML = sessPill(d.status);
    }
    $('#dt-ext-line', main).innerHTML = extSummary();
    setTitle();
    if (series && lastBar) {
      if (kind === 'line') {
        lastBar = {...lastBar, value: t.p};
        series.update(lastBar);
      } else {
        lastBar = {...lastBar, close: t.p, high: Math.max(lastBar.high, t.p), low: Math.min(lastBar.low, t.p)};
        series.update(lastBar);
      }
    }
  });

  // Load real TradingView News for this stock
  try {
    const {items = []} = await api(`stock/${encodeURIComponent(d.tv)}/news`, signal);
    if (signal.aborted) return;
    if (items.length) {
      const top = items[0];
      const pill = $('#dt-news-pill', main);
      pill.style.display = 'flex';
      pill.innerHTML = `<button type="button" class="news-ticker" id="open-s-news">${icon('flame')}<span>${esc(top.title)}</span></button>`;
      $('#open-s-news', pill).onclick = () => switchTab('news');
    }
    $('#dt-news-list', main).innerHTML = items.map(n => {
      const u = safeUrl(n.url);
      return `<a class="news-item" ${u ? `href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : ''}>
        <h3>${esc(n.title)}</h3>
        <div class="news-meta"><b>${esc(n.source)}</b><span>·</span><span>${ago(n.time)}</span></div>
      </a>`;
    }).join('') || '<div class="msg">No recent headlines for this stock.</div>';
  } catch {
    if (!signal.aborted) $('#dt-news-list', main).innerHTML = '<div class="msg">Could not load news.</div>';
  }
}
