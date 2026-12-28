import { esc, price, fmtMoney, short, chg, logo } from '../core.js';
import { position, ratio } from './data.js';

const number = (n) => (n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 0 }));
const pct = (n) => (n == null ? '—' : n.toFixed(2) + '%');
const turnover = (r) => (r.shares > 0 && r.sharesVol != null ? (r.sharesVol * 100) / r.shares : null);
const meter = (value) =>
  value == null
    ? ''
    : `<span class="figure-meter"><i style="width:${Math.max(0, Math.min(100, value))}%"></i></span>`;
const pair = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;

export function shareCount(r) {
  if (!r.shares) return '—';
  return `<div class="share-count">${short(r.shares, '')} ${esc(r.sym)}${meter(turnover(r))}</div>`;
}

const detail = {
  shares: (r) =>
    pair('Daily share turnover', pct(turnover(r))) +
    meter(turnover(r)) +
    pair('Shares traded', number(r.sharesVol)) +
    pair('Shares outstanding', number(r.shares) + ' ' + esc(r.sym)),
  range: (r) =>
    pair('Position in 52-week range', pct(position(r))) +
    meter(position(r)) +
    pair('52-week low', fmtMoney(r.low52w, r.cur)) +
    pair('52-week high', fmtMoney(r.high52w, r.cur)),
  mcap: (r) =>
    pair('Market cap', r.mcap == null ? '—' : '$' + number(r.mcap)) +
    pair('Market cap rank', r.rank ? '#' + r.rank : '—') +
    pair('Shares outstanding', number(r.shares)),
  vol: (r) =>
    pair('Daily volume', r.vol == null ? '—' : '$' + number(r.vol)) +
    pair('Shares traded', number(r.sharesVol)) +
    pair('Volume / market cap', pct(ratio(r))),
  price: (r) =>
    pair('Share price', price(r.price, r.cur) + ' ' + esc(r.cur)) +
    pair('Day low', price(r.low, r.cur)) +
    pair('Day high', price(r.high, r.cur)),
  chart: (r) =>
    pair(`${logo(r.logo, r.sym)} ${esc(r.sym)} · 7 days`, chg(r.chg7d)) +
    pair('Price', fmtMoney(r.price, r.cur)),
};

// Use one tooltip for the table. Delegation keeps it working across pagination
// and avoids recreating hundreds of individual handlers on each live refresh.
export function bindDetails(host, getRow, signal) {
  const tip = document.createElement('aside');
  tip.className = 'quote-details';
  tip.id = 'quote-details';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  let active, timer;
  function hide() {
    clearTimeout(timer);
    tip.hidden = true;
    active?.removeAttribute('aria-describedby');
    active = null;
  }
  function show(el) {
    if (!el || el === active) return;
    hide();
    const row = getRow(el.closest('[data-stock]')?.dataset.stock);
    const text = el.dataset.explain;
    const name = el.className.match(/\bcol-(\w+)/)?.[1];
    if (!text && !(row && Object.hasOwn(detail, name))) return;
    active = el;
    timer = setTimeout(
      () => {
        if (!el.isConnected) return hide();
        tip.classList.toggle('explain', !!text);
        tip.innerHTML = text ? esc(text) : detail[name](row);
        const r = el.getBoundingClientRect();
        tip.hidden = false;
        const left = Math.max(
          10,
          Math.min(innerWidth - tip.offsetWidth - 10, r.x + r.width / 2 - tip.offsetWidth / 2)
        );
        const below = r.top < tip.offsetHeight + 12;
        tip.classList.toggle('below', below);
        tip.style.left = left + 'px';
        tip.style.top = (below ? r.bottom + 6 : r.top - tip.offsetHeight - 6) + 'px';
        tip.style.setProperty(
          '--arrow',
          Math.min(tip.offsetWidth - 16, Math.max(16, r.x + r.width / 2 - left)) + 'px'
        );
        active.setAttribute('aria-describedby', tip.id);
      },
      text ? 150 : 240
    );
  }
  const find = (e) => {
    const cell = e.target.closest('td,[data-explain]');
    if (!cell) {
      hide();
      return;
    }
    show(cell);
  };
  host.addEventListener('pointerover', find, { signal });
  host.addEventListener('pointerleave', hide, { signal });
  host.addEventListener('focusin', find, { signal });
  host.addEventListener('focusout', hide, { signal });
  host.addEventListener('pointerdown', hide, { signal });
  window.addEventListener('scroll', hide, { signal, capture: true, passive: true });
  window.addEventListener('resize', hide, { signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') hide();
    },
    { signal }
  );
  signal.addEventListener(
    'abort',
    () => {
      hide();
      tip.remove();
    },
    { once: true }
  );
  return hide;
}
