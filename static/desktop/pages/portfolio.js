import {
  $,
  esc,
  store,
  icon,
  price,
  chg,
  toUsd,
  toast,
  table,
  download,
  logo,
  stockUrl,
  loadSparklines,
  sparkSvg,
  dash,
  seg,
  onSeg,
  failed,
} from '../lib.js';
import {
  assets,
  assetField,
  fieldError,
  livePrice,
  dayMove,
  companyLink,
  usdPrice,
  watchPrices,
} from './assets.js';
import { modal } from '../markets/ui.js';
import { marketBrief } from '../brief.js';

const key = 'cmc_portfolio';
const colors = ['#3861fb', '#16bf82', '#9a62fa', '#ffb332', '#ff5661', '#18a8ee', '#8690a6'];
const shares = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 8 });

function welcome(rows) {
  return `<section class="portfolio-welcome">
    <div class="portfolio-intro"><span>StockMarketCap</span><h1>Stock Portfolio Tracker</h1>
    <p>Track the value of your holdings, daily price changes, and gains or losses in one place.</p>
    <button class="primary" data-add>Add your first stock</button>
    <a href="/watchlist">View watchlist</a></div>
    <aside class="panel sample-quotes">
      <header><strong>Market snapshot</strong><a href="/">All stocks ${icon('chev-right')}</a></header>
      ${rows
        .map(
          (r) => `<div class="sample-item"><a href="${stockUrl(r)}">${logo(r.logo, r.sym)}${esc(r.sym)}</a>
        <b>${livePrice(r)}</b>${dayMove(r)}
        <span data-spark="${esc(r.tv)}">${sparkSvg([], r.chg7d)}</span>
        <button class="iconbtn" aria-label="Add ${esc(r.sym)}" data-add="${esc(r.tv)}">${icon('plus')}</button></div>`
        )
        .join('')}
    </aside>
    </section><section class="portfolio-features">
    ${[
      ['line', 'Latest prices', 'Use the latest available stock quotes to value each position.'],
      ['portfolio', 'Portfolio allocation', 'See how much each stock contributes to your holdings.'],
      ['globe', 'Global holdings', 'View shares in their trading currency and portfolio totals in USD.'],
    ]
      .map(([ic, title, text]) => `<div>${icon(ic)}<h2>${title}</h2><p>${text}</p></div>`)
      .join('')}
    </section>`;
}

function lotForm(a, stock, lot, save) {
  const d = modal(
    lot ? 'Edit holding' : 'Add holding',
    `<div class="entry-fields">
    ${assetField('asset', 'Stock', stock)}
    <div class="selected-asset" aria-live="polite"></div>
    <label>Shares<input type="number" name="qty" value="${esc(lot?.qty ?? '')}" min="0" step="any" required placeholder="0"></label>
    <label>Average cost per share <span class="asset-cur"></span>
    <input type="number" name="cost" min="0" step="any" value="${esc(lot?.cost ?? '')}" placeholder="Optional"></label>
    <div class="entry-total"></div></div>`,
    `<button type="button" data-close>Cancel</button><button type="submit" class="primary">${lot ? 'Save changes' : 'Add holding'}</button>`,
    'small-modal'
  );
  const form = $('form', d),
    { asset, qty, cost } = form.elements;
  a.suggest(asset);
  const describe = () => {
    const r = a.read(asset.value);
    $('.selected-asset', d).innerHTML = r
      ? `${logo(r.logo, r.sym)}<b>${esc(r.sym)}</b>${livePrice(r)} ${dayMove(r)}`
      : 'Search for a company or ticker.';
    $('.asset-cur', d).textContent = r ? '(' + r.cur + ')' : '';
    $('.entry-total', d).textContent =
      r && +qty.value > 0 && r.price > 0 ? 'Current value ' + price(+qty.value * r.price, r.cur) : '';
  };
  form.oninput = describe;
  describe();
  if (stock) qty.focus();
  form.onsubmit = (e) => {
    e.preventDefault();
    const r = a.read(asset.value);
    if (!r) return fieldError(asset, 'Choose a stock from the list.');
    if (!(+qty.value > 0)) return fieldError(qty, 'Enter more than zero shares.');
    const next = {
      ...lot,
      id: lot?.id || Date.now().toString(36),
      tv: r.tv,
      qty: +qty.value,
      cost: cost.value === '' ? null : +cost.value,
    };
    const existing = store.get(key);
    const items = lot ? existing.map((x) => (x.id === lot.id ? next : x)) : [...existing, next];
    if (store.set(key, items)) {
      d.close();
      save();
      toast((lot ? 'Updated ' : 'Added ') + r.sym);
    }
  };
}

function summarize(items, a) {
  const allocation = new Map();
  let value = 0,
    gain = 0,
    known = 0,
    was = 0,
    today = 0,
    priced = 0;
  const rows = items.map((h) => {
    const r = a.byTv.get(h.tv),
      px = r && usdPrice(r);
    const cost = h.cost == null || !r ? null : toUsd(h.cost, r.cur);
    const total = px > 0 ? h.qty * px : null;
    const profit = cost != null && total != null ? total - cost * h.qty : null;
    if (total != null) {
      value += total;
      priced++;
      allocation.set(h.tv, (allocation.get(h.tv) || 0) + total);
      if (r.chg != null && r.chg > -100) {
        today += total;
        was += total / (1 + r.chg / 100);
      }
    }
    if (profit != null) {
      gain += profit;
      known++;
    }
    return { ...h, r, value: total, gain: profit, costUsd: cost };
  });
  return {
    rows,
    value,
    gain,
    known,
    was,
    today,
    priced,
    weights: [...allocation].sort((x, y) => y[1] - x[1]),
  };
}

function totals(s) {
  return `<div class="portfolio-totals"><span>Current Balance</span>
    <strong>${s.priced ? price(s.value) : '—'}</strong>
    <div class="portfolio-change">
      <div>Day change<b>${s.was ? price(s.today - s.was) : '—'} ${s.was ? chg((s.today / s.was - 1) * 100) : ''}</b></div>
      <div>Unrealized gain<b class="${s.gain >= 0 ? 'up' : 'down'}">${s.known ? price(s.gain) : '—'}</b></div>
      <div>Holdings<b>${s.rows.length}</b></div>
    </div></div>`;
}

function allocation(s, a) {
  const pieces = s.weights.slice(0, 6);
  if (s.weights.length > 6) pieces.push(['Other', s.weights.slice(6).reduce((sum, [, v]) => sum + v, 0)]);
  let last = 0;
  const stops = pieces.map(([, v], i) => {
    const start = last;
    last += (v * 100) / s.value;
    return `${colors[i]} ${start}% ${last}%`;
  });
  return `<div class="allocation">
      <div class="allocation-chart" style="background:${stops.length ? 'conic-gradient(' + stops.join(',') + ')' : 'var(--soft)'}"><b>${s.weights.length}<small>Stocks</small></b></div>
      <div><h2>Allocation</h2>
        ${pieces.map(([k, v], i) => `<span><i style="background:${colors[i]}"></i>${esc(a.byTv.get(k)?.sym || k)} <b>${((v / s.value) * 100).toFixed(2)}%</b></span>`).join('')}</div>
    </div>`;
}

function statistics(s) {
  const movers = new Map(s.rows.filter((h) => h.r?.chg != null).map((h) => [h.tv, h.r]));
  const ranked = [...movers.values()].sort((a, b) => b.chg - a.chg);
  const quote = (r) => (r ? `<a href="${stockUrl(r)}">${esc(r.sym)} ${dayMove(r)}</a>` : '—');
  const up = ranked.filter((r) => r.chg > 0).length,
    down = ranked.filter((r) => r.chg < 0).length;
  const cost = s.rows.reduce((v, h) => v + (h.gain == null ? 0 : h.costUsd * h.qty), 0);
  return `<div class="portfolio-stats">
    <div>Advancing / declining<b><span class="up">${up}</span> / <span class="down">${down}</span></b></div>
    <div>Best today<b>${quote(ranked[0])}</b></div>
    <div>Worst today<b>${quote(ranked.at(-1))}</b></div>
    <div>Cost basis entered<b>${s.known ? price(cost) : '—'}</b></div>
    <div>Gain on known cost<b>${cost ? chg((s.gain / cost) * 100) : '—'}</b></div>
    <div>Priced holdings<b>${s.priced} / ${s.rows.length}</b></div>
    </div>`;
}

function portfolioPicks(details, a) {
  return [
    [
      'How is my portfolio doing today?',
      () => {
        const s = details();
        if (!s.rows.length)
          return 'Add a stock and the number of shares you own. This brief will show how the value of your holdings changes during the day.';
        if (!s.was) return 'There are no daily price changes available for your holdings.';
        const delta = s.today - s.was;
        return `Your holdings with daily quotes changed by ${price(delta)} (${((100 * delta) / s.was).toFixed(2)}%) since their previous closes. Your current priced holdings total ${price(s.value)}.`;
      },
      '/overview',
      'Explore market performance',
    ],
    [
      'What are my largest positions?',
      () => {
        const s = details();
        if (!s.priced)
          return 'Add a holding to see its share of your portfolio. You can also follow stocks on a watchlist.';
        return (
          'The largest positions by current market value are ' +
          s.weights
            .slice(0, 3)
            .map(([tv, v]) => `${a.byTv.get(tv).sym} (${((100 * v) / s.value).toFixed(1)}%)`)
            .join(', ') +
          '.'
        );
      },
      '/watchlist',
      'View watchlist',
    ],
    [
      'How are my gains calculated?',
      () => {
        const s = details();
        return (
          (s.known ? `Unrealized gains total ${price(s.gain)} across ${s.known} entries with a cost. ` : '') +
          'Each gain is the share price less your average cost, multiplied by shares held. USD totals use current exchange rates.'
        );
      },
      '/convert',
      'Convert share values',
    ],
    [
      'Can I track a target price?',
      'Choose a stock, a price and a direction. Your browser checks active alerts while this site is open.',
      '/alerts',
      'Set a price alert',
    ],
  ];
}

export default async function portfolio(main, _, signal) {
  document.title = 'Stock Portfolio Tracker | StockMarketCap';
  const params = new URLSearchParams(location.search),
    prefill = params.get('stock');
  const a = await assets([...store.get(key).map((h) => h.tv), prefill]);
  if (signal.aborted) return;
  main.innerHTML = '<div class="wrap portfolio"></div>';
  const host = $('.portfolio', main);
  let grid, updateTimer, state, chartEvents;
  let view = 'allocation',
    range = '1M';
  const details = () => summarize(store.get(key), a);
  const updateBrief = marketBrief(main, portfolioPicks(details, a), signal);
  const cols = [
    {
      label: 'Stock',
      pin: true,
      key: 'name',
      val: (h) => h.r?.name || h.tv,
      html: (h) => (h.r ? companyLink(h.r) : esc(h.tv)),
    },
    {
      label: 'Price',
      num: true,
      key: 'px',
      val: (h) => h.r && usdPrice(h.r),
      html: (h) => (h.r ? livePrice(h.r) : dash),
    },
    { label: '1d %', num: true, key: 'chg', val: (h) => h.r?.chg, html: (h) => (h.r ? dayMove(h.r) : dash) },
    { label: 'Shares', num: true, key: 'qty', val: (h) => h.qty, html: (h) => shares(h.qty) },
    {
      label: 'Value (USD)',
      num: true,
      key: 'value',
      val: (h) => h.value,
      html: (h) => `<strong>${price(h.value)}</strong>`,
    },
    {
      label: 'Avg. cost',
      num: true,
      key: 'cost',
      val: (h) => h.costUsd,
      html: (h) => (h.r && h.cost != null ? price(h.cost, h.r.cur) : dash),
    },
    {
      label: 'Gain (USD)',
      num: true,
      key: 'gain',
      val: (h) => h.gain,
      html: (h) =>
        h.gain == null
          ? dash
          : `<span class="${h.gain >= 0 ? 'up' : 'down'}">${price(h.gain)}</span> ${h.costUsd ? chg((h.gain / (h.qty * h.costUsd)) * 100) : ''}`,
    },
    {
      label: 'Actions',
      num: true,
      html: (h) => `<div class="lot-buttons"><button class="btn" data-edit="${esc(h.id)}">Edit</button>
      <button class="iconbtn" aria-label="Remove ${esc(h.tv)}" data-del="${esc(h.id)}">${icon('trash')}</button></div>`,
    },
  ];
  const refresh = () => {
    state = details();
    if (!grid) return;
    $('.balance-summary', host).innerHTML = totals(state);
    if (view !== 'history')
      $('.portfolio-visual', host).innerHTML =
        view === 'allocation' ? allocation(state, a) : statistics(state);
    $('.portfolio-note', host).textContent =
      (state.priced < state.rows.length
        ? 'Some quotes or exchange rates are unavailable. Totals exclude unpriced holdings. '
        : '') +
      'Gains include only entries with a cost. USD amounts use the latest available exchange rates. Holdings are saved in this browser.';
    grid.set(state.rows, true);
  };
  const schedule = () => {
    if (!updateTimer)
      updateTimer = setTimeout(() => {
        updateTimer = null;
        if (signal.aborted || !grid) return;
        if ($('#holdings:focus-within', host)) {
          schedule();
          return;
        }
        refresh();
      }, 2200);
  };
  async function renderView() {
    chartEvents?.abort();
    const panel = $('.portfolio-visual', host);
    $('.balance', host).dataset.view = view;
    if (view !== 'history') {
      panel.innerHTML = view === 'allocation' ? allocation(state, a) : statistics(state);
      return;
    }
    chartEvents = new AbortController();
    const active = chartEvents.signal;
    panel.innerHTML = '<div class="msg">Loading daily prices…</div>';
    try {
      const { portfolioTrend } = await import('./portfolio-trend.js');
      if (!active.aborted)
        await portfolioTrend(panel, state.rows, active, range, (r) => {
          range = r;
        });
    } catch (error) {
      if (!active.aborted) failed(panel, error, renderView);
    }
  }
  function draw() {
    if (signal.aborted) return;
    state = details();
    updateBrief();
    if (!state.rows.length) {
      chartEvents?.abort();
      grid = null;
      const rows = a.list.slice(0, 5);
      host.innerHTML = welcome(rows);
      const ids = rows.map((r) => r.tv);
      watchPrices(a, ids);
      void loadSparklines(
        ids,
        (tv, pts) => {
          const slot = $(`[data-spark="${CSS.escape(tv)}"]`, host);
          if (slot) slot.innerHTML = sparkSvg(pts, a.byTv.get(tv).chg7d);
        },
        signal
      );
      return;
    }
    if (!grid) {
      host.innerHTML = `<header class="pagehead"><h1>My Portfolio</h1>
        <button data-export class="btn">${icon('down')} Export</button>
        <button class="primary" data-add>${icon('plus')} Add holding</button></header>
        <section class="balance panel"><div class="balance-summary"></div>
          <div class="balance-panes">
            ${seg(
              'portfolio-view',
              [
                ['allocation', 'Allocation'],
                ['history', 'Line Chart'],
                ['statistics', 'Statistics'],
              ],
              view
            )}
            <div class="portfolio-visual"></div>
          </div>
        </section>
        <h2>Your Holdings</h2><div id="holdings"></div>
        <p class="portfolio-note note"></p>`;
      onSeg(host, 'portfolio-view', (v) => {
        if (view !== v) {
          view = v;
          void renderView();
        }
      });
      grid = table($('#holdings', host), {
        caption: 'Your holdings',
        rows: [],
        cols,
        sort: 'value',
        desc: true,
      });
    }
    watchPrices(
      a,
      state.rows.map((r) => r.tv),
      schedule
    );
    refresh();
    if (view === 'history') void renderView();
    else $('.balance', host).dataset.view = view;
  }
  host.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const { add, edit, del } = button.dataset;
    if (add != null) return lotForm(a, a.byTv.get(add), null, draw);
    if (edit || del) {
      const lot = store.get(key).find((x) => x.id === (edit || del));
      if (!lot) return draw();
      if (edit) return lotForm(a, a.byTv.get(lot.tv), lot, draw);
      const d = modal(
        'Remove holding',
        `<p>Remove ${shares(lot.qty)} shares of <b>${esc(lot.tv)}</b> from your portfolio?</p>`,
        '<button type="button" data-close>Cancel</button><button class="primary" type="submit">Remove</button>',
        'small-modal'
      );
      $('form', d).onsubmit = (event) => {
        event.preventDefault();
        if (
          store.set(
            key,
            store.get(key).filter((x) => x.id !== del)
          )
        ) {
          d.close();
          draw();
        }
      };
    }
    if (button.hasAttribute('data-export'))
      download(
        'portfolio.csv',
        ['Stock', 'Shares', 'Currency', 'Price', 'Unit cost', 'Value (USD)', 'Gain (USD)'],
        details().rows.map((h) => [h.tv, h.qty, h.r?.cur, h.r?.price, h.cost, h.value, h.gain])
      );
  };
  draw();
  if (prefill) {
    lotForm(a, a.byTv.get(prefill), null, draw);
    history.replaceState(null, '', '/portfolio');
  }
  window.addEventListener(
    'storage',
    (e) => {
      if (e.key === key) draw();
    },
    { signal }
  );
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(updateTimer);
      chartEvents?.abort();
    },
    { once: true }
  );
}
