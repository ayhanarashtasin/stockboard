// Shared helpers: TradingView logos, currency formatting,
// SVG sparklines, localStorage watchlists/portfolio/alerts, live SSE prices.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
export const icon = (n, c = '') =>
  `<svg class="i ${c}" aria-hidden="true"><use href="/desktop/icons.svg?v=2#${n}"/></svg>`;
export const safeUrl = (u) => {
  try {
    const x = new URL(u);
    return /^https?:$/.test(x.protocol) ? x.href : '';
  } catch {
    return '';
  }
};

const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);

// Currency display preference: 'usd' (convert all via FX) or 'native'
export const prefs = {
  currency() {
    try {
      return localStorage.getItem('desktop-currency') === 'native' ? 'native' : 'usd';
    } catch {
      return 'usd';
    }
  },
  setCurrency(v) {
    try {
      localStorage.setItem('desktop-currency', v);
    } catch {}
    document.dispatchEvent(new Event('currency'));
  },
};

// Prices in search and secondary panels can be outside the current page's render loop.
document.addEventListener('currency', () => {
  for (const el of $$('[data-p][data-convert]')) el.textContent = fmtMoney(el.dataset.v, el.dataset.cur);
});

const CUR_SYM = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  GBX: 'p',
  JPY: '¥',
  HKD: 'HK$',
  CAD: 'CA$',
  AUD: 'A$',
  CHF: 'CHF ',
  CNY: '¥',
  TWD: 'NT$',
  KRW: '₩',
  INR: '₹',
  SAR: 'SAR ',
  SEK: 'kr',
  DKK: 'kr',
  NOK: 'kr',
  BRL: 'R$',
  ZAR: 'R',
  SGD: 'S$',
  PLN: 'zł',
  MXN: 'MX$',
  MYR: 'RM',
  IDR: 'Rp',
  THB: '฿',
  AED: 'AED ',
  ILS: '₪',
  NZD: 'NZ$',
  TRY: '₺',
};

let fxRates = { USD: 1 };
export function setFx(fx) {
  if (fx && typeof fx === 'object') fxRates = { ...fxRates, ...fx };
}
export function toUsd(v, cur = 'USD') {
  if (!has(v)) return null;
  if (!cur || cur === 'USD') return +v;
  const rate = fxRates[cur];
  return rate > 0 ? +v * rate : null;
}

export function fmtMoney(v, cur = 'USD', convert = true) {
  if (!has(v)) return '--';
  const useUsd = convert && prefs.currency() === 'usd' && cur !== 'USD' && fxRates[cur];
  const val = useUsd ? +v * fxRates[cur] : +v;
  const code = useUsd ? 'USD' : cur || 'USD';
  const a = Math.abs(val);
  const d = a === 0 || a >= 100 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  const num = a.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
  if (code === 'GBX') return (val < 0 ? '-' : '') + num + 'p';
  const sym = CUR_SYM[code] ?? code + ' ';
  return (val < 0 ? '-' : '') + sym + num;
}

export function price(v, cur = 'USD') {
  return fmtMoney(v, cur, false);
}

export function short(v, sign = '$') {
  if (!has(v)) return '--';
  v = +v;
  const a = Math.abs(v),
    p = (v < 0 ? '-' : '') + sign;
  for (const [n, u] of [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]) {
    if (a >= n * 0.99995) return p + (a / n).toFixed(2).replace(/\.?0+$/, '') + u;
  }
  return p + a.toFixed(2).replace(/\.00$/, '');
}

export const pctNum = (v) => (has(v) ? Math.abs(+v).toFixed(2) + '%' : '--');
export const dir = (v) => (!has(v) || Math.abs(+v) < 0.005 ? 'flat' : +v > 0 ? 'up' : 'down');
const changeLabel = (v) => (dir(v) === 'down' ? 'Down ' : dir(v) === 'up' ? 'Up ' : 'Unchanged ') + pctNum(v);
export const chg = (v, attrs = '') =>
  has(v)
    ? `<span class="chg ${dir(v)}" role="img" aria-label="${changeLabel(v)}" ${attrs}>${pctNum(v)}</span>`
    : `<span class="chg mute" role="img" aria-label="Change unavailable" ${attrs}>--</span>`;
export const ago = (sec) => {
  if (!sec) return '';
  const ms = sec > 1e12 ? sec : sec * 1000;
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${(s / 60) | 0}m ago`;
  if (s < 86400) return `${(s / 3600) | 0}h ago`;
  if (s < 7 * 86400) return `${(s / 86400) | 0}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// TradingView SVG company logos
const LOGO_CDN = 'https://s3-symbol-logo.tradingview.com/';
export const logo = (logoid, sym, size = '') => {
  const cls = size ? `logo ${size}` : 'logo';
  const init = esc(
    String(sym || '?')
      .replace(/[^A-Z0-9]/gi, '')
      .slice(0, 3)
      .toUpperCase() || '?'
  );
  if (!logoid) return `<span class="${cls} none">${init}</span>`;
  return `<img class="${cls}" src="${LOGO_CDN}${encodeURIComponent(logoid)}--big.svg" alt="" loading="lazy" data-t="${init}">`;
};
document.addEventListener(
  'error',
  (e) => {
    const im = e.target;
    if (im.tagName !== 'IMG' || !im.classList.contains('logo')) return;
    const s = document.createElement('span');
    s.className = im.className + ' none';
    s.textContent = im.dataset.t || '?';
    im.replaceWith(s);
  },
  true
);

// Inline SVG sparkline from real TradingView bars
export function sparkSvg(pts, chgVal) {
  const isUp = (chgVal ?? 0) >= 0;
  const stroke = isUp ? 'var(--up)' : 'var(--down)';
  if (!pts || pts.length < 2) {
    return `<svg class="spark-svg" preserveAspectRatio="none" viewBox="0 0 76 24" aria-hidden="true"><line x1="2" y1="12" x2="74" y2="12" stroke="var(--line2)" stroke-width="1.5" stroke-dasharray="2 3"/></svg>`;
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const v of pts) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  const step = 74 / (pts.length - 1);
  const d = pts
    .map((v, i) => `${i ? 'L' : 'M'}${(1 + i * step).toFixed(1)},${(22 - ((v - lo) / span) * 19).toFixed(1)}`)
    .join(' ');
  return `<svg class="spark-svg" preserveAspectRatio="none" viewBox="0 0 76 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// Batch sparkline loader with client cache
const sparkCache = new Map();
export async function loadSparklines(syms, onEach, signal) {
  const need = [];
  for (const s of syms) {
    if (sparkCache.get(s)?.expiry > Date.now()) onEach(s, sparkCache.get(s).points);
    else need.push(s);
  }
  if (!need.length) return;
  for (let i = 0; i < need.length; i += 25) {
    if (signal?.aborted) return;
    const chunk = need.slice(i, i + 25);
    try {
      const { items = {} } = await api(
        'sparklines?view=desktop&s=' + chunk.map(encodeURIComponent).join(','),
        signal
      );
      for (const s of chunk) {
        const pts = items[s] || [];
        sparkCache.set(s, { points: pts, expiry: Date.now() + (pts.length >= 2 ? 900000 : 45000) });
        onEach(s, pts);
      }
    } catch {}
  }
}

// API & Board cache
export async function api(path, signal) {
  const timeout = AbortSignal.timeout(25000);
  const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const r = await fetch('/api/' + path, { signal: active });
    const j = await r.json().catch(() => null);
    active.throwIfAborted();
    if (!r.ok || !j)
      throw Object.assign(new Error(j?.error || 'Could not load market data.'), { status: r.status });
    return j;
  } catch (error) {
    if (active.reason?.name === 'TimeoutError')
      throw new Error('The market data request timed out. Please try again.');
    if (!active.aborted && error instanceof TypeError)
      throw new Error('Could not reach the stock data service. Check your connection and try again.');
    throw error;
  }
}

// All routes share a single snapshot, including concurrent search and page loads.
let boardCache, pendingBoard;
export async function board(force = false) {
  if (!force && boardCache?.complete && Date.now() - boardCache.at < 60000) return boardCache;
  if (!pendingBoard)
    pendingBoard = api('board?view=desktop')
      .then((b) => {
        if (!Array.isArray(b.rows)) throw new Error('The stock list is unavailable. Please try again.');
        b.at = Date.now();
        setFx(b.fx);
        b.byTv = new Map(b.rows.map((r) => [r.tv, r]));
        b.bySym = new Map();
        for (const r of b.rows) if (!b.bySym.has(r.sym)) b.bySym.set(r.sym, r);
        boardCache = b;
        document.dispatchEvent(new CustomEvent('board-ready', { detail: b }));
        return b;
      })
      .finally(() => {
        pendingBoard = null;
      });
  return pendingBoard;
}

// The board holds only the largest stocks. Look up any other saved stock (search finds them) and keep it with the board.
export async function addRows(b, tvs) {
  const miss = [...new Set(tvs)].filter((tv) => !b.byTv.has(tv));
  const got = await Promise.all(
    miss.map((tv) => api('stock/' + encodeURIComponent(tv), AbortSignal.timeout(5000)).catch(() => null))
  );
  got.forEach((d, i) => {
    if (d?.detail) {
      setFx(d.fx);
      b.byTv.set(miss[i], d.detail);
    }
  });
  return got.some((d) => d?.detail);
}

// Local storage helpers
export const store = {
  get(k, def = []) {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v ?? def;
    } catch {
      return def;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      toast('Storage blocked by browser');
      return false;
    }
  },
};

// Multi-watchlist store
export const watchlists = {
  all() {
    let list = store.get('cmc_watchlists', null);
    if (!Array.isArray(list) || !list.length) {
      list = [
        {
          id: 'main',
          name: 'My Stock Watchlist',
          items: ['NASDAQ:AAPL', 'NASDAQ:NVDA', 'NASDAQ:MSFT', 'NASDAQ:GOOGL', 'NASDAQ:TSLA'],
        },
      ];
      store.set('cmc_watchlists', list);
    }
    return list;
  },
  activeId() {
    try {
      return localStorage.getItem('cmc_wl_active');
    } catch {
      return null;
    }
  },
  setActive(id) {
    try {
      localStorage.setItem('cmc_wl_active', id);
    } catch {}
    document.dispatchEvent(new Event('watchlist'));
  },
  active() {
    const l = this.all();
    return l.find((w) => w.id === this.activeId()) || l[0];
  },
  has(tv) {
    return this.active().items.includes(tv);
  },
  toggle(tv, name = tv) {
    const l = this.all();
    const w = l.find((x) => x.id === this.activeId()) || l[0];
    const on = !w.items.includes(tv);
    w.items = on ? [...w.items, tv] : w.items.filter((x) => x !== tv);
    if (!store.set('cmc_watchlists', l)) return !on;
    toast(on ? `Added ${name} to ${w.name}` : `Removed ${name}`);
    document.dispatchEvent(new Event('watchlist'));
    return on;
  },
  create(name) {
    const l = this.all();
    const id = 'wl_' + Date.now().toString(36);
    l.push({ id, name: name.trim() || 'New Watchlist', items: [] });
    store.set('cmc_watchlists', l);
    this.setActive(id);
    return id;
  },
  rename(id, name) {
    const l = this.all();
    const w = l.find((x) => x.id === id);
    if (w && name.trim()) {
      w.name = name.trim();
      store.set('cmc_watchlists', l);
      document.dispatchEvent(new Event('watchlist'));
    }
  },
  duplicate(id) {
    const l = this.all();
    const w = l.find((x) => x.id === id);
    if (!w) return;
    const nid = 'wl_' + Date.now().toString(36);
    l.push({ id: nid, name: w.name + ' (Copy)', items: [...w.items] });
    store.set('cmc_watchlists', l);
    this.setActive(nid);
  },
  remove(id) {
    const l = this.all();
    if (l.length <= 1) {
      l[0].items = [];
      store.set('cmc_watchlists', l);
      document.dispatchEvent(new Event('watchlist'));
      return;
    }
    const next = l.filter((x) => x.id !== id);
    store.set('cmc_watchlists', next);
    this.setActive(next[0].id);
  },
};

// Toast & Live announcements
export const say = (t) => {
  const e = $('#say');
  if (e) e.textContent = t;
};
export function toast(t) {
  const e = $('#toast');
  if (!e) return;
  e.textContent = t;
  say(t);
  e.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => e.classList.remove('on'), 2000);
}

// Live TradingView WebSocket -> SSE stream
let es = null,
  wantKey = '',
  onTickCb = null;
export let receivingTicks = false;
const setLiveDot = (on) => {
  receivingTicks = on;
  for (const d of $$('#live-dot')) d.classList.toggle('on', on);
};

// A background alert check can refresh the board while an older snapshot
// remains on screen. Keep both the displayed row and cached quote current.
export function mergeQuote(r, t) {
  if (t.p != null) r.price = t.p;
  if (t.c != null) r.chg = t.c;
  if (t.ca != null) r.chgAbs = t.ca;
  if (t.h != null) r.high = t.h;
  if (t.l != null) r.low = t.l;
  if (t.o != null) r.open = t.o;
  if (t.pc != null) r.prevClose = t.pc;
  if (t.v != null) r.sharesVol = t.v;
  if (t.rp != null) r.regPrice = t.rp;
  if (t.rc != null) r.regChg = t.rc;
  r.extPrice = t.ep;
  r.extChg = t.ec;
  if (t.st) r.status = t.st;
}

function connectLive() {
  es?.close();
  es = null;
  setLiveDot(false);
  if (!wantKey || document.hidden) return;
  es = new EventSource('/api/live?s=' + wantKey);
  es.onopen = () => setLiveDot(false);
  es.onerror = () => {
    setLiveDot(false);
    if (es?.readyState === 2) {
      es = null;
      setTimeout(() => {
        if (!es && wantKey) connectLive();
      }, 4000);
    }
  };
  es.onmessage = (ev) => {
    let list;
    try {
      list = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (list.length) setLiveDot(true);
    for (const t of list) {
      const r = boardCache?.byTv.get(t.s);
      if (r) mergeQuote(r, t);
      paintTick(t, r?.cur || 'USD');
      onTickCb?.(t, r);
    }
  };
}

export function live(syms, cb) {
  const w = [...new Set((syms || []).filter(Boolean))].slice(0, 120).map(encodeURIComponent).join(',');
  onTickCb = cb || null;
  if (w !== wantKey) {
    wantKey = w;
    connectLive();
  }
}
document.addEventListener('visibilitychange', connectLive);

function paintTick(t, cur) {
  const k = CSS.escape(t.s);
  if (t.p != null) {
    for (const el of $$(`[data-p="${k}"]`)) {
      const prev = parseFloat(el.dataset.v);
      const txt = el.hasAttribute('data-index')
        ? indexPrice(t.p)
        : (el.hasAttribute('data-convert') ? fmtMoney : price)(t.p, el.dataset.cur || cur);
      if (el.textContent !== txt) {
        el.textContent = txt;
        if (Number.isFinite(prev) && prev !== t.p) {
          el.classList.remove('tick-up', 'tick-down');
          void el.offsetWidth;
          el.classList.add(t.p > prev ? 'tick-up' : 'tick-down');
        }
      }
      el.dataset.v = t.p;
    }
  }
  if (t.c != null) {
    for (const el of $$(`[data-c="${k}"]`)) {
      const label = pctNum(t.c),
        direction = dir(t.c);
      if (el.textContent !== label || !el.classList.contains(direction)) {
        el.className = 'chg ' + direction;
        el.textContent = label;
        el.setAttribute('aria-label', changeLabel(t.c));
      }
    }
  }
}

export const indexPrice = (v) =>
  has(v) ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '--';
export const stockUrl = (r) => '/stocks/' + encodeURIComponent(r.tv);
export const starBtn = (r) =>
  `<button type="button" class="starbtn" data-star="${esc(r.tv)}" aria-pressed="${watchlists.has(r.tv)}" aria-label="Watch ${esc(r.name)}" title="Add or remove from watchlist">${icon('star')}</button>`;
document.addEventListener('click', (e) => {
  const star = e.target.closest('[data-star]');
  if (star) watchlists.toggle(star.dataset.star);
});
document.addEventListener('watchlist', () => {
  const saved = new Set(watchlists.active().items);
  for (const star of $$('[data-star]')) star.setAttribute('aria-pressed', saved.has(star.dataset.star));
});

export function recordVisit(tv) {
  const recent = store.get('stock-recent', []);
  store.set('stock-recent', [tv, ...recent.filter((s) => s !== tv)].slice(0, 50));
}

export function download(name, head, rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t]/.test(s) && !Number.isFinite(+s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(['\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], {
      type: 'text/csv',
    })
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
