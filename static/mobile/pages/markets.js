import {
  $, $$, esc, api, board, addRows, toUsd, live, logo, icon, price, short, chg, chgPill, dir,
  sessTag, sessPill, sparkSvg, loadSparklines, watchlists, prefs, ago,
  openSheet, closeSheet, safeUrl, toast,
} from '../lib.js';
import {defaultAppBar, go} from '../app.js';
import {make, baseline, local, rising} from '../chart.js';
import {swipeRow, closeRemoved} from '../swipe.js';

const SUBTABS = [
  ['top', '/', 'Top'],
  ['trending', '/trending', 'Trending'],
  ['watchlists', '/watchlists', 'Watchlists'],
  ['gainers', '/gainers', 'Gainers'],
  ['losers', '/losers', 'Losers'],
  ['overview', '/overview', 'Overview'],
  ['exchanges', '/exchanges', 'Exchanges'],
];

const TF_OPTS = [
  ['chg1h', '1h %', '1 hour'],
  ['chg', '24h %', '24 hours'],
  ['chg7d', '7d %', '7 days'],
  ['chg30d', '30d %', '30 days'],
  ['chg90d', '90d %', '90 days'],
  ['chg1y', '1y %', '1 year'],
  ['chgYtd', 'YTD %', 'Year to date'],
];

const RANK_OPTS = [
  [100, 'Top 100'],
  [200, 'Top 200'],
  [500, 'Top 500'],
  [0, 'All Stocks'],
];

const CAPS = {
  '': 'Any',
  mega: 'Over $200B',
  large: '$10B – $200B',
  mid: '$2B – $10B',
  small: '$300M – $2B',
  micro: 'Under $300M',
};

// Shared filter state across tabs during session
const state = {
  rankLimit: 100,
  tf: 'chg',
  exchange: '',
  region: '', // '' | 'us' | 'global'
  sector: '',
  cap: '',
  mv: '',
  extOnly: false,
  sort: 'rank',
  desc: false,
  pageSize: 50,
};

function breadthGauge(score, large = false) {
  const pct = Math.max(0, Math.min(100, score ?? 50));
  const ang = Math.PI * (1 - pct / 100);
  const cx = 50, cy = 46, r = 34;
  const dx = cx + r * Math.cos(ang), dy = cy - r * Math.sin(ang);
  const w = large ? 148 : 64, h = large ? 92 : 40;
  const label = pct >= 65 ? 'Bullish' : pct >= 55 ? 'Greed' : pct >= 45 ? 'Neutral' : pct >= 35 ? 'Caution' : 'Fear';
  return `<svg width="${w}" height="${h}" viewBox="0 0 100 62" aria-hidden="true">
    <defs><linearGradient id="bg-arc" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ea3943"/><stop offset="30%" stop-color="#f59e0b"/>
      <stop offset="60%" stop-color="#eab308"/><stop offset="100%" stop-color="#16c784"/>
    </linearGradient></defs>
    <path d="M 16 46 A 34 34 0 0 1 84 46" fill="none" stroke="url(#bg-arc)" stroke-width="${large ? 8 : 9}" stroke-linecap="round"/>
    <circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${large ? 5.5 : 6}" fill="var(--card)" stroke="var(--text)" stroke-width="2.5"/>
    <text x="50" y="${large ? 38 : 44}" text-anchor="middle" fill="var(--text)" font-size="${large ? 22 : 22}" font-weight="700" font-family="Inter,sans-serif">${pct}</text>
    ${large ? `<text x="50" y="55" text-anchor="middle" fill="var(--mute)" font-size="10.5" font-weight="600" font-family="Inter,sans-serif">${label}</text>` : ''}
  </svg>`;
}

function kpiStrip(s) {
  const spx = (s.indices || []).find(i => i.tv === 'SP:SPX') || (s.indices || [])[0];
  const b = s.breadth ?? 50;
  const sent = b >= 60 ? 'Bullish' : b <= 40 ? 'Bearish' : 'Neutral';
  const segIdx = b >= 70 ? 4 : b >= 56 ? 3 : b >= 44 ? 2 : b >= 30 ? 1 : 0;
  const segCls = i => i !== segIdx ? '' : i >= 3 ? 'on-up' : i <= 1 ? 'on-down' : 'on-mid';
  return `<div class="kpi-wrap"><div class="kpi-strip">
    <a href="/overview" class="kpi">
      <div class="kpi-label">Market Cap</div>
      <div class="kpi-val">${short(s.totalMcap)}</div>
      <div class="kpi-chg">${chg(s.totalMcapChg)}</div>
    </a>
    <a href="/overview" class="kpi">
      <div class="kpi-label">${esc(spx?.name || 'S&P 500')}</div>
      <div class="kpi-val">${spx?.price != null ? spx.price.toLocaleString('en-US', {maximumFractionDigits: 2}) : '--'}</div>
      <div class="kpi-chg">${chg(spx?.chg)}</div>
    </a>
    <a href="/overview" class="kpi">
      <div class="kpi-label">Sentiment</div>
      <div class="kpi-val" style="color:${b >= 60 ? 'var(--up)' : b <= 40 ? 'var(--down)' : 'var(--mute)'}">${sent}</div>
      <div class="kpi-bars">${[0, 1, 2, 3, 4].map(i => `<i class="${segCls(i)}"></i>`).join('')}</div>
    </a>
    <a href="/overview" class="kpi">
      <div class="kpi-label">Advancing %</div>
      <div class="gauge-box">${breadthGauge(b)}</div>
    </a>
  </div></div>`;
}

function newsRow(s) {
  const top = (s.news || [])[0];
  const title = top?.title || 'Live US & global stock markets · Extended hours enabled';
  return `<div class="news-row">
    <button type="button" class="news-ticker" id="open-top-news">${icon('flame')}<span>${esc(title)}</span></button>
    <button type="button" class="top-news-btn" id="open-news-sheet">${icon('news')}Top News</button>
  </div>`;
}

function showNewsSheet(items) {
  openSheet(`
    <div class="sheet-title">Top Market News</div>
    <div class="news-list" style="padding-top:2px">
      ${(items || []).map(n => {
        const u = safeUrl(n.url);
        return `<a class="news-item" ${u ? `href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : ''}>
          <h3>${esc(n.title)}</h3>
          <div class="news-meta"><b>${esc(n.source)}</b><span>·</span><span>${ago(n.time)}</span>${(n.symbols || []).length ? `<span>·</span><span>${esc(n.symbols.slice(0, 2).join(', '))}</span>` : ''}</div>
        </a>`;
      }).join('') || '<div class="msg">No headlines right now.</div>'}
    </div>
  `);
}

function activeFilterCount() {
  return [state.exchange, state.region, state.sector, state.cap, state.mv, state.extOnly ? '1' : ''].filter(Boolean).length;
}

function applyFilters(rows, tab) {
  let list = rows;
  if (tab === 'watchlists') {
    const wl = new Set(watchlists.active().items);
    list = list.filter(r => wl.has(r.tv));
  } else if (tab === 'trending') {
    list = list.filter(r => (r.vol || 0) >= 1e7 && r.chg != null);
  } else if (tab === 'gainers') {
    list = list.filter(r => (r.chg || 0) > 0 && (r.mcap || 0) >= 3e8 && (r.vol || 0) >= 1e6);
  } else if (tab === 'losers') {
    list = list.filter(r => (r.chg || 0) < 0 && (r.mcap || 0) >= 3e8 && (r.vol || 0) >= 1e6);
  }

  if (state.region === 'us') list = list.filter(r => r.isUs);
  else if (state.region === 'global') list = list.filter(r => !r.isUs);
  if (state.exchange) list = list.filter(r => r.ex === state.exchange);
  if (state.sector) list = list.filter(r => r.sector === state.sector);
  if (state.extOnly) list = list.filter(r => r.status === 'pre_market' || r.status === 'post_market');
  if (state.cap) {
    const bounds = {mega: [2e11, Infinity], large: [1e10, 2e11], mid: [2e9, 1e10], small: [3e8, 2e9], micro: [0, 3e8]}[state.cap];
    if (bounds) list = list.filter(r => r.mcap != null && r.mcap >= bounds[0] && r.mcap < bounds[1]);
  }
  if (state.mv) {
    const fn = {u5: c => c > 5, u: c => c > 0, d: c => c < 0, d5: c => c < -5}[state.mv];
    if (fn) list = list.filter(r => r[state.tf] != null && fn(r[state.tf]));
  }
  if (tab === 'top' && state.rankLimit && !activeFilterCount()) {
    list = list.slice(0, state.rankLimit);
  }

  const key = state.sort === 'tf' ? state.tf : state.sort;
  const mul = state.desc ? -1 : 1;
  const usd = key === 'price' && prefs.currency() === 'usd'; // shown in dollars, so sorted in dollars
  const val = r => usd ? toUsd(r.price, r.cur) : r[key];
  return [...list].sort((a, b) => {
    const av = val(a), bv = val(b);
    const ax = av == null, bx = bv == null;
    if (ax || bx) return ax - bx;
    return typeof av === 'string' ? mul * av.localeCompare(bv) : mul * (av - bv);
  });
}

function stockRowHtml(r) {
  const tfVal = r[state.tf];
  const isExt = r.status === 'pre_market' || r.status === 'post_market';
  const extMicro = isExt
    ? `<span class="mkt-ext-sub">${sessTag(r.status)}${r.regPrice != null ? `<span>${price(r.regPrice, r.cur)}</span>` : ''}</span>`
    : (r.status === 'open' ? `<span class="mkt-ext-sub">${sessTag('open')}</span>` : '');
  const liveChgAttr = state.tf === 'chg' ? `data-c="${esc(r.tv)}"` : '';
  return swipeRow(r, `<a href="/stocks/${encodeURIComponent(r.tv)}" class="mkt-row">
    <span class="mkt-rank">${r.rank ?? '--'}</span>
    <div class="mkt-asset">
      ${logo(r.logo, r.sym)}
      <div class="mkt-meta">
        <div class="mkt-sym-line">
          <span class="mkt-sym">${esc(r.sym)}</span>
        </div>
        <div class="mkt-sub">${short(r.mcap)}${!r.isUs ? ` · ${esc(r.ex)}` : ''}</div>
      </div>
    </div>
    <span class="desk-only mute">${esc(r.ex)}</span>
    <div class="mkt-price-col">
      <span class="mkt-price" data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</span>
      ${extMicro}
    </div>
    <span class="desk-only">${chg(r.chg1h)}</span>
    <span class="desk-only">${chg(r.chg7d)}</span>
    <span class="desk-only">${short(r.mcap)}</span>
    <span class="desk-only">${short(r.vol)}</span>
    <div class="mkt-spark-col">
      <span data-spark="${esc(r.tv)}">${sparkSvg(null, tfVal)}</span>
      <span class="mkt-chg">${chg(tfVal, liveChgAttr)}</span>
    </div>
  </a>`);
}

// ---- Overview Tab (exact match to CMC Overview screenshot)
async function renderOverview(host, b, s, signal) {
  const spx = (s.indices || []).find(i => i.tv === 'SP:SPX');
  const ndx = (s.indices || []).find(i => i.tv === 'NASDAQ:NDX');
  const dji = (s.indices || []).find(i => i.tv === 'DJ:DJI');
  const vix = (s.indices || []).find(i => i.tv === 'TVC:VIX');
  host.innerHTML = `<div class="ov-wrap">
    <div class="ov-ticker-bar">
      <div class="ov-ticker-pill">
        ${[spx, ndx, dji].filter(Boolean).map(i => `<div class="ov-ticker-item"><span class="mute" style="font-size:12px">${esc(i.sym)}</span><span>${i.price?.toLocaleString('en-US', {maximumFractionDigits: 2}) ?? '--'}</span>${chg(i.chg)}</div>`).join('')}
      </div>
    </div>

    <section class="ov-card">
      <div class="ov-card-head"><h2>S&amp;P 500 · Intraday Trend</h2><span class="sess-tag open">TradingView</span></div>
      <div class="ov-big"><b>${spx?.price?.toLocaleString('en-US', {maximumFractionDigits: 2}) ?? '--'}</b>${chgPill(spx?.chg, 'soft')}</div>
      <div id="ov-spx-chart" style="height:190px;position:relative"></div>
    </section>

    <div class="ov-grid2">
      <section class="ov-card" style="text-align:center">
        <div class="ov-card-head"><h2>Market Breadth</h2></div>
        ${breadthGauge(s.breadth, true)}
        <div style="display:flex;justify-content:space-around;font-size:12px;margin-top:6px">
          <span class="up"><b>${(s.up || 0).toLocaleString('en-US')}</b> up</span>
          <span class="down"><b>${(s.down || 0).toLocaleString('en-US')}</b> down</span>
        </div>
      </section>
      <section class="ov-card">
        <div class="ov-card-head"><h2>Global Market Cap</h2></div>
        <div style="font-size:22px;font-weight:700;margin-top:4px">${short(s.totalMcap)}</div>
        <div style="margin:4px 0 12px">${chg(s.totalMcapChg)}</div>
        <div class="mute" style="font-size:11.5px">24h Value Traded</div>
        <div style="font-size:15px;font-weight:700;margin-top:2px">${short(s.totalVol)}</div>
        <div class="mute" style="font-size:11.5px;margin-top:8px">VIX Volatility: <b style="color:var(--text)">${vix?.price?.toFixed(2) ?? '--'}</b></div>
      </section>
    </div>

    <section class="ov-card">
      <div class="ov-card-head"><h2>World Indices</h2><span class="mute" style="font-size:12px">Real-time</span></div>
      <div class="dl-list">
        ${(s.indices || []).map(i => `<div class="dl-row">
          <div><b>${esc(i.name)}</b> <span class="mute" style="font-size:12px">${esc(i.sym)}</span></div>
          <div style="text-align:right"><b>${i.price?.toLocaleString('en-US', {maximumFractionDigits: 2}) ?? '--'}</b> <span>${chg(i.chg)}</span></div>
        </div>`).join('')}
      </div>
    </section>

    <section class="ov-card">
      <div class="ov-card-head"><h2>Top Sectors</h2><span class="mute" style="font-size:12px">By market cap</span></div>
      <div class="dl-list">
        ${(s.sectors || []).slice(0, 8).map(sec => {
          const pct = Math.round(100 * sec.up / Math.max(1, sec.up + sec.down));
          return `<div class="dl-row">
            <div><b>${esc(sec.name)}</b> <span class="mute" style="font-size:12px">(${sec.count})</span></div>
            <div style="text-align:right"><b>${short(sec.mcap)}</b> <span class="${pct >= 50 ? 'up' : 'down'}" style="font-size:12px;font-weight:600">${pct}% up</span></div>
          </div>`;
        }).join('')}
      </div>
    </section>

    <div class="ov-grid2">
      <section class="ov-card">
        <div class="ov-card-head"><h2>Top Gainers</h2><a href="/gainers" style="color:var(--blue);font-size:12px;font-weight:600">See All</a></div>
        ${(s.gainers || []).slice(0, 5).map(r => `<a href="/stocks/${encodeURIComponent(r.tv)}" class="dl-row" style="padding:7px 0">
          <div style="display:flex;align-items:center;gap:7px;min-width:0">${logo(r.logo, r.sym, 'sm')}<b style="overflow:hidden;text-overflow:ellipsis">${esc(r.sym)}</b></div>
          ${chg(r.chg)}
        </a>`).join('')}
      </section>
      <section class="ov-card">
        <div class="ov-card-head"><h2>Top Losers</h2><a href="/losers" style="color:var(--blue);font-size:12px;font-weight:600">See All</a></div>
        ${(s.losers || []).slice(0, 5).map(r => `<a href="/stocks/${encodeURIComponent(r.tv)}" class="dl-row" style="padding:7px 0">
          <div style="display:flex;align-items:center;gap:7px;min-width:0">${logo(r.logo, r.sym, 'sm')}<b style="overflow:hidden;text-overflow:ellipsis">${esc(r.sym)}</b></div>
          ${chg(r.chg)}
        </a>`).join('')}
      </section>
    </div>
  </div>`;

  // Load real S&P 500 TradingView intraday chart
  try {
    const chData = await api('index/SP%3ASPX/chart?range=1D', signal);
    if (signal.aborted || !chData.bars?.length) return;
    const el = $('#ov-spx-chart', host);
    const ch = make(el, {timeScale: {timeVisible: true, secondsVisible: false}}, 'USD');
    const pts = rising(chData.bars.map(x => ({time: local(x[0]), value: x[4]})));
    if (pts.length >= 2) {
      baseline(ch.c, pts, pts[0].value);
      ch.c.timeScale().fitContent();
    }
    signal.addEventListener('abort', () => ch.end());
  } catch {}
}

// ---- Exchanges Directory Tab (60 real stock exchanges, zero crypto)
function renderExchanges(host, s) {
  let scope = 'all';
  const draw = () => {
    const list = (s.exchanges || []).filter(e => scope === 'all' || (scope === 'us' ? e.isUs : !e.isUs));
    host.innerHTML = `<div class="ov-wrap">
      <div class="pill-bar" style="padding:0">
        <button type="button" class="pill ${scope === 'all' ? 'active' : ''}" data-sc="all">All Real Exchanges (${(s.exchanges || []).length})</button>
        <button type="button" class="pill ${scope === 'us' ? 'active' : ''}" data-sc="us">US (NASDAQ, NYSE, AMEX)</button>
        <button type="button" class="pill ${scope === 'global' ? 'active' : ''}" data-sc="global">Global</button>
      </div>
      <div class="search-card" style="margin:0">
        <div class="search-card-head"><span>Exchange</span><span style="text-align:right">Stocks</span><span style="text-align:right">Market Cap</span></div>
        ${list.map(e => `<button type="button" class="search-row" data-ex="${esc(e.ex)}" style="width:100%;text-align:left">
          <div style="min-width:0">
            <div style="font-size:14.5px;font-weight:700">${esc(e.name)} <span class="ex-chip">${esc(e.ex)}</span></div>
            <div class="mute" style="font-size:12px;margin-top:2px">${esc(e.country || 'Global')}</div>
          </div>
          <span style="font-weight:600;text-align:right">${e.count.toLocaleString('en-US')}</span>
          <span style="font-weight:700;text-align:right">${short(e.mcap)}</span>
        </button>`).join('')}
      </div>
    </div>`;
    $$('[data-sc]', host).forEach(btn => btn.onclick = () => { scope = btn.dataset.sc; draw(); });
    $$('[data-ex]', host).forEach(btn => btn.onclick = () => {
      state.exchange = btn.dataset.ex;
      state.region = '';
      state.rankLimit = 0;
      go('/');
    });
  };
  draw();
}

// ---- Filter Sheets (exact CMC Rank, Price Change, and Full Filters modals!)
function openRankSheet(onChange) {
  openSheet(`
    <div class="sheet-title">Rank</div>
    ${RANK_OPTS.map(([val, label]) => `<button type="button" class="sheet-opt" data-v="${val}">
      <span>${label}</span>
      ${state.rankLimit === val ? `<span class="sheet-check">${icon('check')}</span>` : ''}
    </button>`).join('')}
  `, {
    onMount(body, close) {
      $$('.sheet-opt', body).forEach(b => b.onclick = () => {
        state.rankLimit = +b.dataset.v;
        close(); onChange();
      });
    },
  });
}

function openTfSheet(onChange) {
  openSheet(`
    <div class="sheet-title">Price Change</div>
    ${TF_OPTS.map(([k, , label]) => `<button type="button" class="sheet-opt" data-v="${k}">
      <span>${label}</span>
      ${state.tf === k ? `<span class="sheet-check">${icon('check')}</span>` : ''}
    </button>`).join('')}
  `, {
    onMount(body, close) {
      $$('.sheet-opt', body).forEach(b => b.onclick = () => {
        state.tf = b.dataset.v;
        close(); onChange();
      });
    },
  });
}

function openFullFilters(b, onChange) {
  const draft = {...state};
  const exchanges = [...new Set(b.rows.map(r => r.ex))].sort();
  const sectors = [...new Set(b.rows.map(r => r.sector).filter(Boolean))].sort();

  const renderMain = (body, close) => {
    const cnt = [draft.exchange, draft.region, draft.sector, draft.cap, draft.mv, draft.extOnly ? '1' : ''].filter(Boolean).length;
    body.innerHTML = `
      <div class="sheet-head">
        <button type="button" class="icon-hit" id="f-back">${icon('back')}</button>
        <b>Filters</b>
        <span style="width:36px"></span>
      </div>
      <div style="padding:14px 16px">
        <div style="font-size:13.5px;font-weight:700;margin-bottom:10px">Quick Filters</div>
        <div class="chips">
          <button type="button" class="pill ${draft.region === 'us' && !draft.exchange ? 'active' : ''}" data-q="us">US Stocks</button>
          <button type="button" class="pill ${draft.exchange === 'NASDAQ' ? 'active' : ''}" data-q="NASDAQ">NASDAQ</button>
          <button type="button" class="pill ${draft.exchange === 'NYSE' ? 'active' : ''}" data-q="NYSE">NYSE</button>
          <button type="button" class="pill ${draft.region === 'global' ? 'active' : ''}" data-q="global">Global</button>
          <button type="button" class="pill ${draft.extOnly ? 'active' : ''}" data-q="ext">Pre / After Hours</button>
          <button type="button" class="pill ${draft.cap === 'mega' ? 'active' : ''}" data-q="mega">Mega Cap ($200B+)</button>
        </div>
      </div>
      <button type="button" class="sheet-opt" data-pick="ex"><span>Exchange</span><span style="color:${draft.exchange ? 'var(--blue)' : 'var(--mute)'};display:inline-flex;align-items:center;gap:4px">${esc(draft.exchange || 'All')} ${icon('chev-right')}</span></button>
      <button type="button" class="sheet-opt" data-pick="sec"><span>Sector</span><span style="color:${draft.sector ? 'var(--blue)' : 'var(--mute)'};display:inline-flex;align-items:center;gap:4px">${esc(draft.sector || 'All')} ${icon('chev-right')}</span></button>
      <button type="button" class="sheet-opt" data-pick="cap"><span>Market Cap</span><span style="color:${draft.cap ? 'var(--blue)' : 'var(--mute)'};display:inline-flex;align-items:center;gap:4px">${esc(CAPS[draft.cap] || 'Any')} ${icon('chev-right')}</span></button>
      <button type="button" class="sheet-opt" data-pick="mv"><span>% Change</span><span style="color:${draft.mv ? 'var(--blue)' : 'var(--mute)'};display:inline-flex;align-items:center;gap:4px">${esc({u5: 'Up > 5%', u: 'Up', d: 'Down', d5: 'Down > 5%'}[draft.mv] || 'Any')} ${icon('chev-right')}</span></button>
      <div class="sheet-foot">
        <button type="button" class="btn-outline" id="f-reset">Reset</button>
        <button type="button" class="btn-primary" id="f-apply" style="flex:1">Apply${cnt ? ` (${cnt})` : ''}</button>
      </div>
    `;
    $('#f-back', body).onclick = close;
    $('#f-reset', body).onclick = () => {
      draft.exchange = ''; draft.region = ''; draft.sector = ''; draft.cap = ''; draft.mv = ''; draft.extOnly = false;
      renderMain(body, close);
    };
    $('#f-apply', body).onclick = () => {
      Object.assign(state, draft);
      close(); onChange();
    };
    $$('[data-q]', body).forEach(btn => btn.onclick = () => {
      const q = btn.dataset.q;
      if (q === 'us') { draft.region = draft.region === 'us' ? '' : 'us'; draft.exchange = ''; }
      else if (q === 'global') { draft.region = draft.region === 'global' ? '' : 'global'; draft.exchange = ''; }
      else if (q === 'NASDAQ' || q === 'NYSE') { draft.exchange = draft.exchange === q ? '' : q; draft.region = ''; }
      else if (q === 'ext') draft.extOnly = !draft.extOnly;
      else if (q === 'mega') draft.cap = draft.cap === 'mega' ? '' : 'mega';
      renderMain(body, close);
    });
    $$('[data-pick]', body).forEach(btn => btn.onclick = () => {
      const p = btn.dataset.pick;
      const items = p === 'ex' ? [['', 'All Exchanges'], ...exchanges.map(x => [x, x])]
        : p === 'sec' ? [['', 'All Sectors'], ...sectors.map(x => [x, x])]
        : p === 'cap' ? Object.entries(CAPS)
        : [['', 'Any'], ['u5', 'Up over 5%'], ['u', 'Up'], ['d', 'Down'], ['d5', 'Down over 5%']];
      const curKey = p === 'ex' ? 'exchange' : p === 'sec' ? 'sector' : p;
      const title = {ex: 'Exchange', sec: 'Sector', cap: 'Market Cap', mv: '% Change'}[p];
      body.innerHTML = `
        <div class="sheet-head">
          <button type="button" class="icon-hit" id="sub-back">${icon('back')}</button>
          <b>${title}</b>
          <button type="button" style="color:var(--blue);font-weight:600" id="sub-clr">Clear</button>
        </div>
        ${p === 'ex' ? `<div style="padding:10px 16px"><div class="search-input-box" style="height:38px">${icon('search')}<input id="ex-q" placeholder="Search exchange..."></div></div>` : ''}
        <div id="sub-list"></div>
      `;
      const drawOpts = (q = '') => {
        const ql = q.trim().toLowerCase();
        $('#sub-list', body).innerHTML = items.filter(([, l]) => !ql || l.toLowerCase().includes(ql)).map(([v, l]) => `
          <button type="button" class="sheet-opt" data-v="${esc(v)}">
            <span>${esc(l)}</span>
            ${draft[curKey] === v ? `<span class="sheet-check">${icon('check')}</span>` : ''}
          </button>`).join('');
        $$('#sub-list .sheet-opt', body).forEach(o => o.onclick = () => {
          draft[curKey] = o.dataset.v;
          if (curKey === 'exchange' && draft.exchange) draft.region = '';
          renderMain(body, close);
        });
      };
      drawOpts();
      $('#ex-q', body)?.addEventListener('input', e => drawOpts(e.target.value));
      $('#sub-back', body).onclick = () => renderMain(body, close);
      $('#sub-clr', body).onclick = () => { draft[curKey] = ''; renderMain(body, close); };
    });
  };

  openSheet('', {full: true, onMount: renderMain});
}

// ---- Watchlist Sheets (exact CMC Watchlists selector & options!)
function openWatchlistPicker() {
  const all = watchlists.all(), cur = watchlists.active();
  openSheet(`
    <div class="sheet-title">My Watchlists</div>
    ${all.map(w => `<button type="button" class="sheet-opt" data-wl="${esc(w.id)}">
      <div><div>${esc(w.name)}</div><div class="mute" style="font-size:12px">${w.items.length} stocks</div></div>
      ${w.id === cur.id ? `<span class="sheet-check">${icon('check')}</span>` : ''}
    </button>`).join('')}
    <div style="padding:14px 16px">
      <button type="button" class="btn-soft" id="new-wl" style="width:100%;height:44px">${icon('plus')} Add New Watchlist</button>
    </div>
  `, {
    onMount(body, close) {
      $$('[data-wl]', body).forEach(b => b.onclick = () => { watchlists.setActive(b.dataset.wl); close(); });
      $('#new-wl', body).onclick = () => {
        const name = prompt('Watchlist name:', 'Tech Watchlist');
        if (name) { watchlists.create(name); close(); }
      };
    },
  });
}

function openWatchlistMore() {
  const cur = watchlists.active();
  openSheet(`
    <div class="sheet-title">More options</div>
    <button type="button" class="sheet-opt" id="wl-ren"><span>Rename Watchlist</span>${icon('chev-right')}</button>
    <button type="button" class="sheet-opt" id="wl-dup"><span>Duplicate Watchlist</span>${icon('chev-right')}</button>
    <button type="button" class="sheet-opt" id="wl-del" style="color:var(--down)"><span>Delete / Clear Watchlist</span>${icon('trash')}</button>
  `, {
    onMount(body, close) {
      $('#wl-ren', body).onclick = () => { const n = prompt('Rename watchlist:', cur.name); if (n) watchlists.rename(cur.id, n); close(); };
      $('#wl-dup', body).onclick = () => { watchlists.duplicate(cur.id); toast('Watchlist duplicated'); close(); };
      $('#wl-del', body).onclick = () => { watchlists.remove(cur.id); toast('Watchlist updated'); close(); };
    },
  });
}

// ---- Main Markets Entry Point
export default async function (main, {tab = 'top'}, signal) {
  const tabMeta = SUBTABS.find(t => t[0] === tab) || SUBTABS[0];
  document.title = `${tabMeta[2]} Stocks | StockBoard`;
  defaultAppBar('Markets');

  // Default sort per tab
  if (tab === 'gainers') { state.sort = 'tf'; state.desc = true; }
  else if (tab === 'losers') { state.sort = 'tf'; state.desc = false; }
  else if (tab === 'trending') { state.sort = 'vol'; state.desc = true; }
  else { state.sort = 'rank'; state.desc = false; }
  state.pageSize = 50;

  const [b, s] = await Promise.all([board(), api('summary', signal)]);
  if (tab === 'watchlists') await addRows(b, watchlists.active().items);
  if (signal.aborted) return;

  main.innerHTML = `
    <nav class="subtabs" aria-label="Markets sections">
      ${SUBTABS.map(([k, h, l]) => `<a href="${h}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
    </nav>
    <div class="container" id="mkt-body"></div>
  `;
  $('.subtabs [aria-current="page"]', main)?.scrollIntoView({inline: 'center', block: 'nearest'});

  const host = $('#mkt-body', main);
  if (tab === 'overview') return renderOverview(host, b, s, signal);
  if (tab === 'exchanges') return renderExchanges(host, s);

  const renderList = () => {
    const rows = applyFilters(tab === 'watchlists' ? [...b.byTv.values()] : b.rows, tab);
    const bare = tab === 'watchlists' && !watchlists.active().items.length;
    const shown = rows.slice(0, state.pageSize);
    const tfLabel = TF_OPTS.find(t => t[0] === state.tf)?.[1] || '24h %';
    const rankLabel = RANK_OPTS.find(r => r[0] === state.rankLimit)?.[1] || 'Top 100';
    const fCnt = activeFilterCount();
    const curMode = prefs.currency();
    const sortCls = k => state.sort === k ? `sorted ${state.desc ? '' : 'asc'}` : '';

    host.innerHTML = `
      ${kpiStrip(s)}
      ${newsRow(s)}
      ${tab === 'watchlists' ? `
        <div class="wl-bar">
          <button type="button" class="wl-pick" id="wl-pick">${esc(watchlists.active().name)} ${icon('chev-down')}</button>
          <div class="wl-actions">
            <a href="/search" class="icon-hit" aria-label="Add stocks">${icon('plus')}</a>
            <button type="button" class="icon-hit" id="wl-more" aria-label="More options">${icon('more')}</button>
          </div>
        </div>` : ''}
      <div class="pill-bar">
        ${tab === 'top' ? `<button type="button" class="pill" id="p-rank">${esc(rankLabel)} ${icon('chev-down')}</button>` : ''}
        <button type="button" class="pill" id="p-tf">${esc(tfLabel)} ${icon('chev-down')}</button>
        ${state.exchange ? `<button type="button" class="pill active" id="p-clr-ex">${esc(state.exchange)} ×</button>` : ''}
        ${state.region ? `<button type="button" class="pill active" id="p-clr-reg">${state.region === 'us' ? 'US Only' : 'Global'} ×</button>` : ''}
        ${state.extOnly ? `<button type="button" class="pill active" id="p-clr-ext">Extended ×</button>` : ''}
        <span class="spacer"></span>
        <button type="button" class="pill pill-icon ${curMode === 'usd' ? '' : 'active'}" id="p-cur" title="Switch USD / Native currency">${curMode === 'usd' ? '$' : 'FX'}</button>
        <button type="button" class="pill ${fCnt ? 'active' : 'pill-icon'}" id="p-filter" aria-label="Filters">${icon('filter')}${fCnt ? `<span class="filter-cnt">${fCnt}</span>` : ''}</button>
      </div>

      <div class="mkt-head">
        <button type="button" data-s="rank" class="${sortCls('rank')}">#</button>
        <button type="button" data-s="mcap" class="${sortCls('mcap')}">Market Cap</button>
        <span class="desk-only">Exchange</span>
        <button type="button" data-s="price" class="num ${sortCls('price')}">Price</button>
        <button type="button" data-s="chg1h" class="desk-only ${sortCls('chg1h')}">1h %</button>
        <button type="button" data-s="chg7d" class="desk-only ${sortCls('chg7d')}">7d %</button>
        <button type="button" data-s="mcap" class="desk-only ${sortCls('mcap')}">MCap</button>
        <button type="button" data-s="vol" class="desk-only ${sortCls('vol')}">24h Vol</button>
        <button type="button" data-s="tf" class="num ${sortCls('tf')}">${esc(tfLabel)}</button>
      </div>

      <div id="rows">${shown.map(stockRowHtml).join('') || `
        <div class="msg">
          <h2>${bare ? 'Watchlist is empty' : 'No matching stocks'}</h2>
          <p>${bare ? 'Swipe left on any stock to add it here, or tap the star on its page.' : 'Try clearing one of your active filters.'}</p>
          <br>
          ${bare ? '<a href="/search" class="btn-soft">Add Stocks</a>' : '<button type="button" class="btn-soft" id="clear-all-f">Reset Filters</button>'}
        </div>`}</div>

      ${rows.length > shown.length ? `<div class="loadmore"><button type="button" class="btn-soft" id="more-rows" style="width:100%;max-width:340px">Show more (${shown.length} of ${rows.length.toLocaleString('en-US')})</button></div>` : ''}
    `;

    // Bind controls
    $('#open-top-news', host)?.addEventListener('click', () => showNewsSheet(s.news));
    $('#open-news-sheet', host)?.addEventListener('click', () => showNewsSheet(s.news));
    $('#wl-pick', host)?.addEventListener('click', openWatchlistPicker);
    $('#wl-more', host)?.addEventListener('click', openWatchlistMore);
    $('#p-rank', host)?.addEventListener('click', () => openRankSheet(renderList));
    $('#p-tf', host)?.addEventListener('click', () => openTfSheet(renderList));
    $('#p-filter', host)?.addEventListener('click', () => openFullFilters(b, renderList));
    $('#p-cur', host)?.addEventListener('click', () => {
      const next = prefs.currency() === 'usd' ? 'native' : 'usd';
      prefs.setCurrency(next);
      toast(next === 'usd' ? 'Prices in USD' : 'Native exchange currencies');
    });
    $('#p-clr-ex', host)?.addEventListener('click', () => { state.exchange = ''; renderList(); });
    $('#p-clr-reg', host)?.addEventListener('click', () => { state.region = ''; renderList(); });
    $('#p-clr-ext', host)?.addEventListener('click', () => { state.extOnly = false; renderList(); });
    $('#clear-all-f', host)?.addEventListener('click', () => {
      state.exchange = ''; state.region = ''; state.sector = ''; state.cap = ''; state.mv = ''; state.extOnly = false;
      renderList();
    });
    $('#more-rows', host)?.addEventListener('click', () => { state.pageSize += 50; renderList(); });

    $$('.mkt-head [data-s]', host).forEach(btn => btn.onclick = () => {
      const k = btn.dataset.s;
      if (state.sort === k) state.desc = !state.desc;
      else { state.sort = k; state.desc = k !== 'rank'; }
      renderList();
    });

    // Subscribe visible stocks to true live TradingView WebSocket stream + fetch real TradingView sparklines!
    const syms = shown.map(r => r.tv);
    live(syms);
    loadSparklines(syms, (tvSym, pts) => {
      if (signal.aborted || !pts?.length) return;
      const slot = $(`[data-spark="${CSS.escape(tvSym)}"]`, host);
      const row = b.byTv.get(tvSym);
      if (slot && row) slot.innerHTML = sparkSvg(pts, row[state.tf]);
    });
  };

  renderList();
  const onChange = () => !signal.aborted && renderList();
  document.addEventListener('currency', onChange, {signal});
  if (tab === 'watchlists') document.addEventListener('watchlist', async () => {
    await closeRemoved(host);
    onChange();
    if (await addRows(b, watchlists.active().items)) onChange();
  }, {signal});
}
