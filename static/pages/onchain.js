import {$, esc, api, table, logo, price, short, dash, dir, icon, seg, onSeg, failed, statusIcon} from '../lib.js';
export const CHAINS = {14: ['BSC', 1839], 300: ['Robinhood', null], 16: ['Solana', 5426]};
const cut = a => a && a.length > 12 ? a.slice(0, 5) + '...' + a.slice(-4) : a;
export default async function (main, _, signal) {
  document.title = 'On-chain Stock Tokens | StockBoard';
  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>On-chain Stock Tokens</h1><p>Stock tokens trading in on-chain pools, and how far each one is from the real share price.</p></div><div class="filters">${seg('net', [['0', 'All Networks'], ['14', 'BSC'], ['300', 'Robinhood'], ['16', 'Solana']], '0')}</div><div id="list"></div></div>`;
  let t = null, net = '0'; const host = $('#list', main);
  const load = async quiet => {
    const mine = net; if (!quiet) { t = null; host.innerHTML = '<div class="msg">Loading…</div>'; }
    try {
      const {rows} = await api('onchain?network=' + mine, signal); if (mine !== net || signal.aborted) return;
      if (t) return t.set(rows, true);
      t = table(host, {caption: 'On-chain stock tokens', rows, sort: 'vol', desc: true, size: 50, empty: 'No stock tokens on this network right now.', cols: [
        {label: '#', html: (r, n) => `<span class="mute">${n + 1}</span>`},
        {key: 'sym', label: 'Stock Token', pin: true, val: r => r.sym, html: r => `<div class="co">${logo('rwa', r.stockId, r.sym, 32)}<div><a href="/stocks/${encodeURIComponent(r.slug)}">${esc(r.sym)}</a><div class="mute" style="font-size:12px;display:flex;gap:4px;align-items:center">${esc(cut(r.address))}<button type="button" class="starbtn" style="width:24px;height:24px" data-copy="${esc(r.address)}" aria-label="Copy ${esc(r.sym)} address">${icon('copy')}</button></div></div></div>`},
        {key: 'net', label: 'Network', val: r => CHAINS[r.chainId]?.[0], html: r => esc(CHAINS[r.chainId]?.[0] || '--')},
        {key: 'price', label: 'Token Price', num: true, val: r => r.price, html: r => price(r.price)},
        {key: 'stockPrice', label: 'Stock Price', num: true, val: r => r.stockPrice, html: r => `<span class="pricebox">${statusIcon(r.status)}<b>${price(r.stockPrice)}</b></span>`},
        {key: 'premium', label: 'Premium', num: true, tip: 'How far the token price is above or below the stock price', val: r => r.premium, html: r => r.premium == null ? dash : `<span class="pill ${dir(r.premium)}">${dir(r.premium) ? (r.premium > 0 ? '+' : '') + r.premium.toFixed(2) : '0.00'}%</span>`},
        {key: 'poolPct', label: 'Stock in Pools', num: true, tip: 'Share of all tokens held in trading pools', val: r => r.poolPct, html: r => r.poolPct == null ? dash : `${short(r.poolUsd)}<br><span class="meter"><i style="width:${Math.min(100, r.poolPct)}%"></i></span><span class="mute" style="font-size:12px">${r.poolPct.toFixed(2)}%</span>`},
        {key: 'fdv', label: 'FDV', num: true, tip: 'Value of all tokens issued', val: r => r.fdv, html: r => short(r.fdv)}, {key: 'vol', label: '24h Vol', num: true, val: r => r.vol, html: r => short(r.vol)}]});
    } catch (e) { if (e.name !== 'AbortError' && !quiet) failed(host, e, () => load()); }
  };
  onSeg(main, 'net', v => { net = v; load(); });
  const timer = setInterval(() => document.hidden || load(true), 60000); signal.addEventListener('abort', () => clearInterval(timer));
  await load();
}
