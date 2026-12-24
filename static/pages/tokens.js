import {$, esc, api, table, logo, price, short, chg, dash, icon, download} from '../lib.js';
export default async function (main, _, signal) {
  document.title = 'Tokenized Stocks | StockBoard';
  const d = await api('tokens', signal), uniq = k => [...new Set(d.rows.map(r => r[k]).filter(Boolean))].sort();
  main.innerHTML = `<div class="wrap"><div class="pagehead"><h1>Tokenized Stocks</h1><p>Tokens that follow the price of a listed company. Tokens for funds and commodities are left out.</p></div>
  <form class="filters"><input class="f" type="search" name="q" placeholder="Filter by token or company" aria-label="Filter by token or company"><select class="f" name="issuer" aria-label="Issuer"><option value="">All issuers</option>${uniq('issuer').map(x => `<option>${esc(x)}</option>`).join('')}</select><select class="f" name="chain" aria-label="Network"><option value="">All networks</option>${uniq('chain').map(x => `<option>${esc(x)}</option>`).join('')}</select><button type="reset" class="btn">Clear</button><button type="button" class="btn end" id="csv">${icon('down')}Download CSV</button></form><div id="list"></div></div>`;
  const form = $('form', main); form.onsubmit = e => e.preventDefault();
  const pick = () => { const f = Object.fromEntries(new FormData(form)), q = f.q.trim().toLowerCase(); return d.rows.filter(r => (!f.issuer || r.issuer === f.issuer) && (!f.chain || r.chain === f.chain) && (!q || `${r.name} ${r.sym} ${r.stock}`.toLowerCase().includes(q))); };
  const t = table($('#list', main), {caption: 'Tokenized stocks', rows: pick(), sort: 'mcap', desc: true, size: 50, empty: 'No token matches these filters.', cols: [
    {label: '#', html: (r, n) => `<span class="mute">${n + 1}</span>`},
    {key: 'name', label: 'Token', pin: true, val: r => r.name, html: r => `<div class="co">${logo('coins', r.id, r.sym)}<span title="${esc(r.name)}">${esc(r.name)}</span><small>${esc(r.sym)}</small></div>`},
    {key: 'stock', label: 'Stock', val: r => r.stock, html: r => r.slug ? `<a href="/stocks/${encodeURIComponent(r.slug)}" style="color:var(--blue)">${esc(r.stock)}</a>` : dash},
    {key: 'issuer', label: 'Issuer', val: r => r.issuer, html: r => r.issuer ? `<div class="co">${logo('issuer', r.issuerId, r.issuer, 20)}<span>${esc(r.issuer)}</span></div>` : dash},
    {key: 'chain', label: 'Network', val: r => r.chain, html: r => esc(r.chain?.replace(/ \(BEP20\)/, '') || '--')},
    {key: 'price', label: 'Price', num: true, val: r => r.price, html: r => price(r.price)},
    {key: 'chg1h', label: '1h %', num: true, val: r => r.chg1h, html: r => chg(r.chg1h)}, {key: 'chg', label: '24h %', num: true, val: r => r.chg, html: r => chg(r.chg)}, {key: 'chg7d', label: '7d %', num: true, val: r => r.chg7d, html: r => chg(r.chg7d)},
    {key: 'mcap', label: 'Market Cap', num: true, val: r => r.mcap || null, html: r => r.mcap ? short(r.mcap) : dash}, {key: 'vol', label: 'Volume (24h)', num: true, val: r => r.vol, html: r => short(r.vol)},
    {key: 'pairs', label: 'Markets', num: true, val: r => r.pairs, html: r => r.pairs ?? '--'}]});
  form.oninput = () => t.set(pick()); form.onreset = () => setTimeout(() => t.set(pick()));
  $('#csv', main).onclick = () => download('tokenized-stocks.csv', ['Token', 'Symbol', 'Stock', 'Issuer', 'Network', 'Address', 'Price', '24h %', '7d %', 'Market cap', 'Volume 24h'], t.rows.map(r => [r.name, r.sym, r.stock, r.issuer, r.chain, r.address, r.price, r.chg, r.chg7d, r.mcap, r.vol]));
}
