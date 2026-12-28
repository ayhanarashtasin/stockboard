import { $, esc, api, icon, short, chg, seg, onSeg, table, toast, download, failed } from '../lib.js';
import { make, LineSeries, local, rising, rangeBars, periods } from '../chart.js';
import { assets, assetLabel, watchPrices, usdPrice, livePrice, dayMove, companyLink } from './assets.js';
import { toolsNav } from './yours.js';

const colors = ['#3861fb', '#16bf82', '#ff8b30', '#9963ed', '#ea3943'];
const max = colors.length;
const seriesLabel = (v) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';

export default async function compare(main, _, signal) {
  document.title = 'Compare Stocks | StockMarketCap';
  const params = new URLSearchParams(location.search);
  const ids = (params.get('s') ?? 'NASDAQ:NVDA,NASDAQ:AAPL,NASDAQ:MSFT')
    .toUpperCase()
    .split(',')
    .slice(0, max);
  const a = await assets(ids);
  if (signal.aborted) return;
  let picks = [...new Set(ids.map((v) => a.read(v)).filter(Boolean))];
  let range = periods.includes(params.get('range')) ? params.get('range') : '1Y';
  let chart,
    request,
    exportRows = [];
  main.innerHTML = `<div class="wrap tool-page comparison">
    ${toolsNav('compare')}
    <header class="pagehead"><h1>Compare Stocks</h1>
    <p>Compare up to ${max} stocks. Each line shows the percentage change from the start of the shared period.</p></header>
    <div class="filters">
      <div class="compare-pick"><input class="f" id="add" list="all" placeholder="Name or ticker" aria-label="Add a stock" type="search" autocomplete="off"><datalist id="all"></datalist>
        <button id="append" class="primary">${icon('plus')} Add stock</button></div>
      <div class="end">${seg(
        'rng',
        periods.map((x) => [x, x]),
        range
      )}</div>
      <button id="comparison-download" class="iconbtn" aria-label="Download comparison" title="Download comparison" disabled>${icon('down')}</button>
    </div>
    <div class="chips"></div>
    <div class="comparison-visual"><div class="tip"></div><div class="chart" id="cv"></div></div>
    <div id="tb"></div></div>`;
  const add = $('#add', main),
    cv = $('#cv', main),
    tip = $('.tip', main),
    save = $('#comparison-download', main);
  const append = $('#append', main);
  function redraw() {
    draw().catch((error) => {
      if (!signal.aborted) failed(cv, error, redraw);
    });
  }
  const addStock = () => {
    const r = a.read(add.value);
    if (!r) return toast('Select a company or enter its ticker.');
    if (picks.includes(r)) return toast('This stock is already in the chart.');
    if (picks.length >= max) return toast('You can compare up to ' + max + ' stocks.');
    picks.push(r);
    add.value = '';
    redraw();
  };
  a.suggest(add);
  add.oninput = () => {
    const r = a.read(add.value);
    if (r && assetLabel(r) === add.value) addStock();
  };
  add.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && add.value) {
      e.preventDefault();
      addStock();
    }
  };
  append.onclick = addStock;
  $('.chips', main).onclick = (e) => {
    const btn = e.target.closest('[data-x]');
    if (!btn) return;
    picks = picks.filter((r) => r.tv !== btn.dataset.x);
    redraw();
  };
  save.onclick = () =>
    download(
      'comparison-' + range + '.csv',
      ['Date (UTC)', 'Stock', 'Close (native)', 'Return (%)'],
      exportRows
    );
  onSeg(main, 'rng', (v) => {
    range = v;
    redraw();
  });
  signal.addEventListener(
    'abort',
    () => {
      request?.abort();
      chart?.end();
    },
    { once: true }
  );

  const tableView = table($('#tb', main), {
    caption: 'Stock comparison',
    rows: [],
    empty: 'Add a stock to begin.',
    cols: [
      { label: 'Name', key: 'name', val: (r) => r.name, pin: true, html: companyLink },
      { label: 'Exchange', key: 'ex', val: (r) => r.ex, html: (r) => esc(r.ex) },
      { label: 'Price', key: 'price', val: usdPrice, num: true, html: livePrice },
      { label: '1d %', key: 'chg', val: (r) => r.chg, num: true, html: dayMove },
      { label: '7d %', key: 'chg7d', val: (r) => r.chg7d, num: true, html: (r) => chg(r.chg7d) },
      { label: 'Market Cap', key: 'mcap', val: (r) => r.mcap, num: true, html: (r) => short(r.mcap) },
      { label: 'Volume (1d)', key: 'vol', val: (r) => r.vol, num: true, html: (r) => short(r.vol) },
      { label: 'P/E', key: 'pe', val: (r) => r.pe, num: true, html: (r) => r.pe?.toFixed(2) ?? '—' },
    ],
  });

  async function draw() {
    request?.abort();
    request = new AbortController();
    const current = request.signal;
    chart?.end();
    chart = null;
    tip.textContent = '';
    save.disabled = true;
    exportRows = [];
    add.disabled = append.disabled = picks.length >= max;
    const query = picks.map((r) => encodeURIComponent(r.tv)).join(',');
    history.replaceState(null, '', `/compare?s=${query}&range=${range}`);
    $('.chips', main).innerHTML = picks
      .map(
        (r, i) => `<span class="chip"><i style="background:${colors[i]}"></i>
      ${esc(r.sym)} <span id="r${i}"></span>
      <button type="button" data-x="${esc(r.tv)}" aria-label="Remove ${esc(r.name)}">${icon('x')}</button></span>`
      )
      .join('');
    watchPrices(
      a,
      picks.map((r) => r.tv)
    );
    tableView.set(picks);
    if (!picks.length) {
      cv.innerHTML = '<div class="msg">Add a stock to begin.</div>';
      return;
    }
    cv.innerHTML = '<div class="shine"></div>';
    const data = await Promise.all(
      picks.map((r) =>
        api(`stock/${encodeURIComponent(r.tv)}/chart?range=${range}`, current).then(
          (d) => rangeBars(d.bars, range),
          () => []
        )
      )
    );
    if (signal.aborted || current.aborted) return;
    cv.replaceChildren();
    const have = data.filter((points) => points.length >= 2);
    if (!have.length) {
      cv.innerHTML = '<div class="msg">No price history is available. Try a different period.</div>';
      return;
    }
    const start = Math.max(...have.map((p) => p[0][0]));
    const fine = !['1Y', 'All'].includes(range),
      at = fine ? local : (t) => t;
    const series = [];
    chart = make(cv, {
      localization: { priceFormatter: seriesLabel },
      timeScale: { timeVisible: fine, secondsVisible: false },
    });
    data.forEach((bars, i) => {
      const points = bars.filter((b) => b[0] >= start),
        label = $('#r' + i, main);
      if (points.length < 2 || !points[0][4]) {
        label.textContent = 'No data';
        return;
      }
      const base = points[0][4];
      const returns = rising(points.map((b) => ({ time: at(b[0]), value: (b[4] / base - 1) * 100 })));
      const line = chart.c.addSeries(LineSeries, {
        color: colors[i],
        lineWidth: 2,
        priceLineVisible: false,
        title: picks[i].sym,
      });
      line.setData(returns);
      series.push({ line, i });
      for (const b of points)
        exportRows.push([new Date(b[0] * 1000).toISOString(), picks[i].tv, b[4], (b[4] / base - 1) * 100]);
      label.innerHTML = chg(returns.at(-1).value);
    });
    if (!series.length) {
      chart.end();
      chart = null;
      cv.innerHTML =
        '<div class="msg">The chosen stocks have no overlapping price history for this period.</div>';
      return;
    }
    chart.c.timeScale().fitContent();
    save.disabled = false;
    chart.c.subscribeCrosshairMove((e) => {
      if (!e.time) {
        tip.textContent = '';
        return;
      }
      const when = new Date(e.time * 1000).toLocaleString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
        ...(fine ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }),
      });
      tip.innerHTML =
        esc(when) +
        series
          .map(({ line, i }) => {
            const v = e.seriesData.get(line)?.value;
            return v == null
              ? ''
              : `<b style="color:${colors[i]}">${esc(picks[i].sym)} ${seriesLabel(v)}</b>`;
          })
          .join('');
    });
  }
  await draw();
}
