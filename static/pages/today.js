import {$, esc, api, board, live, logo, price, short, chg} from '../lib.js';
const row = (r, extra) => `<a href="/stocks/${encodeURIComponent(r.slug)}">${logo('rwa', r.id, r.sym)}<span><b>${esc(r.sym)}</b> <span class="mute">${esc(r.name)}</span></span><span class="r">${extra || `<span data-p="${r.iid}" data-v="${r.price ?? ''}">${price(r.price)}</span>`} ${chg(r.chg, `data-c="${r.iid}"`)}</span></a>`;
const card = (title, rows, href, more, extra) => `<section class="card rowlist"><h2>${title}</h2>${rows.map(r => row(r, extra?.(r))).join('') || '<div class="mute">Nothing to show yet.</div>'}<div><a href="${href}" style="color:var(--blue);padding:0;border:0">${more}</a></div></section>`;

export default async function (main, _, signal) {
  document.title = 'Today | StockBoard';
  const paint = async () => {
    const [b, s] = await Promise.all([board(true), api('summary', signal)]); if (signal.aborted) return;
    const n = s.up + s.down + s.flat || 1, count = v => v.toLocaleString('en-US'), sum = k => b.rows.reduce((t, r) => t + (r[k] || 0), 0);
    const big = b.rows.filter(r => r.mcap > 0).sort((x, y) => y.mcap - x.mcap), active = b.rows.filter(r => r.vol > 0).sort((x, y) => y.vol - x.vol);
    const up100 = big.slice(0, 100).filter(r => r.chg > 0).length;
    const lists = [big.slice(0, 7), active.slice(0, 7), s.gainers, s.losers];
    main.innerHTML = `<div class="wrap"><h1 class="sr">Stocks today</h1><p class="lede"><b>${count(s.up)}</b> stocks are up today and <b>${count(s.down)}</b> are down. Of the 100 largest companies, <b>${up100}</b> are higher.</p>
    <div class="breadth" aria-hidden="true"><i style="flex:${s.up / n}"></i><i style="flex:${s.flat / n}"></i><i style="flex:${s.down / n}"></i></div>
    <div class="strip"><div>Stocks tracked<b>${count(b.rows.length)}</b></div><div>Combined value<b>${short(sum('mcap'))}</b></div><div>Traded, 24h<b>${short(sum('vol'))}</b></div><div>Tokenized stocks<b>${short(s.tokenMcap)}</b>${chg(s.tokenMcapChg)}</div></div>
    <div class="two">${card('Largest', lists[0], '/stocks', 'All stocks')}${card('Most traded', lists[1], '/active', 'More active stocks', r => `<span class="mute">${short(r.vol)}</span>`)}${card('Rising', lists[2], '/gainers', 'More risers')}${card('Falling', lists[3], '/losers', 'More fallers')}</div>
    <p class="note">Rising and falling stocks are worth over $2B with at least $5M traded. Nothing here is financial advice.</p></div>`;
    live(lists.flat().map(r => r.iid));
  };
  await paint();
  const t = setInterval(() => document.hidden || paint().catch(() => {}), 120000); signal.addEventListener('abort', () => clearInterval(t));
}
