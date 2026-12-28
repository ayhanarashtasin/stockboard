import { $, api, price, chg, toUsd, download, seg, onSeg, failed, icon } from '../lib.js';
import { make, baseline, rangeBars } from '../chart.js';

const label = (t) =>
  new Date(t * 1000).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

// This is a valuation of the shares held now, not a trade ledger. Group lots
// of the same security and fetch its daily prices just once.
async function history(rows, signal, progress) {
  const holdings = new Map();
  for (const { r, qty } of rows) {
    const unit = r && toUsd(1, r.cur);
    if (!unit) throw new Error('A quote or exchange rate is missing for one of these holdings.');
    holdings.set(r.tv, (holdings.get(r.tv) || 0) + qty * unit);
  }
  const positions = [...holdings];
  const series = [];
  for (let i = 0; i < positions.length; i += 4) {
    signal.throwIfAborted();
    const batch = await Promise.all(
      positions.slice(i, i + 4).map(async ([tv, units]) => {
        const { bars } = await api('stock/' + encodeURIComponent(tv) + '/chart?range=1Y', signal);
        const values = new Map();
        for (const bar of bars || []) {
          if (Number.isFinite(bar[0]) && bar[4] > 0)
            values.set(Math.floor(bar[0] / 86400) * 86400, bar[4] * units);
        }
        if (values.size < 2) throw new Error('Daily price history is unavailable for ' + tv + '.');
        return values;
      })
    );
    signal.throwIfAborted();
    series.push(...batch);
    progress(series.length, positions.length);
  }

  // Markets observe different holidays. Carry forward the most recent close
  // for closed markets and start only once every symbol has a quote.
  const dates = [...new Set(series.flatMap((values) => [...values.keys()]))].sort((a, b) => a - b);
  const last = new Array(series.length).fill(null);
  const result = [];
  for (const t of dates) {
    series.forEach((values, i) => {
      if (values.has(t)) last[i] = values.get(t);
    });
    if (last.includes(null)) continue;
    const v = last.reduce((total, value) => total + value, 0);
    result.push([t, null, null, null, v]);
  }
  if (result.length < 2) throw new Error('These holdings have no overlapping daily price history.');
  return result;
}

export async function portfolioTrend(host, rows, signal, range, onRange) {
  let chart;
  const load = async () => {
    host.innerHTML = '<div class="msg" role="status">Loading daily prices…</div>';
    try {
      const data = await history(rows, signal, (n, total) => {
        $('.msg', host).textContent = `Loaded ${n} of ${total} stocks…`;
      });
      if (signal.aborted) return;
      host.innerHTML = `<div class="valuation-tools">
        <div class="valuation-value" aria-live="off"></div>
        ${seg(
          'history',
          ['7D', '1M', '3M', '1Y'].map((k) => [k, k]),
          range
        )}
        <button class="iconbtn" title="Download daily values" aria-label="Download daily values">${icon('down')}</button></div>
        <div class="valuation-chart"></div>
        <p class="note">Daily value of today’s shares at current exchange rates. Closed markets use their last price. Purchases and sales are excluded.</p>`;
      const hostChart = $('.valuation-chart', host),
        title = $('.valuation-value', host);
      const save = $('.iconbtn', host);
      const render = () => {
        chart?.end();
        chart = null;
        const values = rangeBars(data, range).map((b) => ({ time: b[0], value: b[4] }));
        hostChart.replaceChildren();
        title.textContent = '';
        save.disabled = values.length < 2;
        if (values.length < 2) {
          hostChart.innerHTML = '<p class="msg">Too few daily prices in this range.</p>';
          return;
        }
        const start = values[0].value,
          end = values.at(-1);
        chart = make(hostChart, { timeScale: { timeVisible: false } });
        const line = baseline(chart.c, values, start);
        chart.c.timeScale().fitContent();
        const show = (p) => {
          title.innerHTML = `<span>${label(p.time)}</span> <b>${price(p.value)}</b> ${chg((p.value / start - 1) * 100)}`;
        };
        show(end);
        chart.c.subscribeCrosshairMove((e) => show(e.seriesData?.get(line) || end));
        save.onclick = () =>
          download(
            'portfolio-prices-' + range + '.csv',
            ['Date', 'Value of current holdings (USD)'],
            values.map((v) => [new Date(v.time * 1000).toISOString().slice(0, 10), v.value.toFixed(2)])
          );
      };
      onSeg(host, 'history', (r) => {
        range = r;
        onRange(r);
        render();
      });
      render();
    } catch (e) {
      if (!signal.aborted) failed(host, e, load);
    }
  };
  signal.addEventListener('abort', () => chart?.end(), { once: true });
  await load();
}
