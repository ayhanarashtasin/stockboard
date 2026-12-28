import { $, esc, icon, board, live, addRows, watchlists, store, toast, short, chg } from '../core.js';
import { marketNav, bindNav, names, snapshotNote, exchangeMark } from './ui.js';
import { baseSort, rankRows, overview, summary, filterMetrics } from './data.js';
import { chosen, columnEditor } from './columns.js';
import { activeFilters, editFilters, pickExchange, quickRange, filterChips, sizeOptions } from './filters.js';
import { highlights, stories, paintTile } from './highlights.js';
import { mountTable, exportTable } from './table.js';
import { methodology } from '../footer.js';
import { watchControls, emptyWatch } from './watch.js';

const exchanges = [
  ['', 'All Exchanges'],
  ['NASDAQ', 'Nasdaq'],
  ['NYSE', 'NYSE'],
  ['LSE', 'LSE'],
  ['TSE', 'Tokyo'],
];
function toolbar(filters, watch) {
  const selected = filters.exchange || '',
    other = !exchanges.some(([x]) => x === selected);
  const total = activeFilters(filters).length;
  return `<div class="rank-toolbar">
    ${
      watch
        ? ''
        : `<div class="exchange-buttons"  role="group" aria-label="Exchange">
      ${exchanges.map(([ex, name]) => `<button data-exchange="${ex}" aria-pressed="${ex === selected}">${exchangeMark(ex)}${name}</button>`).join('')}
      <button id="more-ex" aria-label="More exchanges" aria-pressed="${other}">${other ? esc(selected) : 'More'} ${icon('chev-down')}</button>
    </div>`
    }
    <div class="screener-buttons">
      ${
        watch
          ? ''
          : `<button class="range-trigger" data-range-key="mcap">${icon('filter')}Market Cap</button>
      <button class="range-trigger" data-range-key="vol">${icon('filter')}Volume (1d)</button>`
      }
      <button id="filters" class="chip-action">${icon('filter')} Filters ${total ? `<b>${total}</b>` : ''}</button>
      <button id="columns" class="chip-action">${icon('columns')} ${watch ? 'Customize' : 'Columns'}</button>
    </div>
  </div>${total ? `<div class="applied">${filterChips(filters)}<button data-clear="all">Clear all</button></div>` : ''}`;
}
const descriptions = {
  trending:
    'Ranked by absolute daily move weighted by the square root of dollar volume. Includes stocks with at least $1B in market cap and $2M traded.',
  recent: 'Stocks opened in this browser, most recent first.',
  highs: 'Stocks that reached a 52-week high in their latest session.',
  lows: 'Stocks that reached a 52-week low in their latest session.',
  extended: 'Stocks with a reported pre-market or after-hours price.',
};

export default async function markets(main, { tab }, signal) {
  const params = new URLSearchParams(location.search);
  const title = tab === 'top' ? 'Stock Prices, Charts and Market Capitalization' : names[tab];
  document.title = title + ' | StockMarketCap';
  const watch = tab === 'watchlist',
    recent = tab === 'recent';
  const pageSize = +params.get('rows') || store.get('desktop-rows', 100);
  const [defaultSort, defaultDesc] = baseSort[tab] || baseSort.top;
  const cols = chosen(tab);
  const sort = [defaultSort, 'name', 'rank', 'price', ...cols.filter((k) => k !== 'chart')].includes(
    params.get('sort')
  )
    ? params.get('sort')
    : defaultSort;
  const desc = params.has('sort') ? params.get('order') === 'desc' : defaultDesc;
  const page = Math.max(0, Math.floor(Number(params.get('page')) || 1) - 1);
  const state = {
    sort,
    desc,
    page,
    cols,
    size: sizeOptions.includes(pageSize) ? pageSize : 100,
    filters: {},
  };
  for (const k of ['exchange', 'sector', 'region', 'q', 'session'])
    if (params.get(k)) state.filters[k] = params.get(k);
  const defaultLiquid = tab === 'gainers' || tab === 'losers';
  if ((defaultLiquid && params.get('liquid') !== 'off') || params.get('liquid') === 'on')
    state.filters.liquid = 'on';
  for (const [id] of filterMetrics) {
    for (const k of [id + 'Min', id + 'Max']) {
      if (params.get(k) && Number.isFinite(Number(params.get(k)))) state.filters[k] = params.get(k);
    }
  }
  function saveView() {
    const query = new URLSearchParams(activeFilters(state.filters));
    if (defaultLiquid) {
      if (state.filters.liquid) query.delete('liquid');
      else query.set('liquid', 'off');
    }
    if (state.sort !== defaultSort || state.desc !== defaultDesc) {
      query.set('sort', state.sort);
      query.set('order', state.desc ? 'desc' : 'asc');
    }
    if (state.size !== 100) query.set('rows', state.size);
    if (state.page) query.set('page', state.page + 1);
    const next = location.pathname + (query.size ? '?' + query : '');
    if (next !== location.pathname + location.search) history.replaceState(history.state, '', next);
  }
  const recentIds = store.get('stock-recent');
  const selectedIds = () => (watch ? watchlists.active().items : recent ? recentIds : []);
  const briefing = summary().catch(() => null);
  let b = await board();
  if (signal.aborted) return;
  if (watch || recent) await addRows(b, selectedIds());
  if (signal.aborted) return;

  main.innerHTML = `<div class="market">
    <h1 class="sr">${title}</h1>${marketNav(tab)}
    <div class="highlights"></div>
    <section class="topics" aria-label="Topics and news"></section>
    ${descriptions[tab] ? `<p class="list-description">${descriptions[tab]}${recent ? ' <button id="clear-recent">Clear history</button>' : ''}</p>` : ''}
    <div class="${watch ? 'watch-tools' : 'rank-tools'}">${watch ? '<div class="watch-controls"></div>' : ''}<div class="screen-tools"></div></div>
    <div id="ranking"></div>
    <section class="market-description">
      <h2>${tab === 'top' ? 'Today’s Stock Prices by Market Cap' : esc(names[tab])}</h2>
      <p><span id="market-total"></span> <button id="market-explain">Read more</button></p>
    </section>
    <div class="rank-bottom"><span>Stock quotes provided by TradingView. Exchange delays may apply. <span id="asof">${snapshotNote(b)}</span></span>
      <button id="export-csv">${icon('down')}Download CSV</button></div>
    </div>`;
  bindNav(main, signal);
  if (watch) watchControls($('.watch-controls', main), b, signal);
  if (recent)
    $('#clear-recent', main).onclick = () => {
      store.set('stock-recent', []);
      recentIds.length = 0;
      draw();
    };
  const tools = $('.screen-tools', main);
  const cards = $('.highlights', main),
    news = $('.topics', main);
  let list, snapshot, cardEvents, newsEvents, pinned, refreshBrief;
  const savedStocks = watch
    ? () =>
        selectedIds()
          .map((id) => b.byTv.get(id))
          .filter(Boolean)
    : null;
  function showHighlights(load) {
    cardEvents?.abort();
    cardEvents = new AbortController();
    const event = cardEvents.signal;
    snapshot = overview(b);
    $('#market-total', main).innerHTML =
      `The combined market cap of ${snapshot.stocks.toLocaleString('en-US')} tracked stocks is <b>${short(snapshot.totalMcap)}</b>, ${chg(snapshot.totalMcapChg)} over the last trading day.`;
    $('#market-explain', main).onclick = methodology;
    pinned = [...snapshot.active, ...snapshot.trending, ...b.rows.slice(0, 14)].map((r) => r.tv);
    const update = highlights(cards, b, snapshot, event, watch);
    const showTopics = (s) => {
      newsEvents?.abort();
      newsEvents = new AbortController();
      refreshBrief = stories(news, s, newsEvents.signal, savedStocks);
    };
    showTopics(snapshot);
    load.then((data) => {
      if (signal.aborted || event.aborted || !data) return;
      const s = { ...snapshot, indices: data.indices || [], news: data.news || [] };
      update(s);
      if (!news.matches(':focus-within') && !news.querySelector('.read-brief[aria-expanded=true]'))
        showTopics(s);
    });
  }
  showHighlights(briefing);
  const table = mountTable($('#ranking', main), state, signal, draw);
  function draw(reason) {
    if (signal.aborted) return;
    if (reason === 'reset') return changeFilters({});
    const rows = watch || recent ? selectedIds().map((id) => b.byTv.get(id)) : b.rows;
    list = rankRows(rows, tab, state.filters, state.sort, state.desc, recentIds);
    const empty =
      (watch || recent) && !rows.length
        ? `<h2>${watch ? 'Your watchlist is empty' : 'No recently viewed stocks'}</h2><p>${watch ? 'Select a star beside a stock to save it here.' : 'Open a company to see its stock here.'}</p><a href="/">Browse stocks</a>`
        : b.rows.length
          ? '<h2>No stocks match</h2><p>Change the current filters or view all stocks.</p><button data-reset>Reset filters</button> <a href="/">All stocks</a>'
          : '<h2>Retrieving the stock list…</h2><p>Rankings refresh automatically.</p>';
    const visible = table.render(list, title, empty);
    if (watch && !rows.length) emptyWatch($('.table-empty', main), b, signal);
    live([...visible.map((r) => r.tv), ...pinned], (t, r) => {
      table.update(t, r);
      paintTile(t, cards);
    });
    saveView();
    store.set('desktop-rows', state.size);
    $('#export-csv', main).disabled = !list.length;
  }
  function changeFilters(filters, size) {
    state.filters = filters;
    state.page = 0;
    if (size) state.size = size;
    tools.innerHTML = toolbar(state.filters, watch);
    draw();
  }
  const exchange = (ex) => {
    const next = { ...state.filters };
    if (ex) next.exchange = ex;
    else delete next.exchange;
    changeFilters(next);
  };
  const filterDialog = () => editFilters(b.rows, state.filters, state.size, changeFilters);
  tools.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const { clear, exchange: ex, rangeKey } = button.dataset;
    if (clear) {
      const next = { ...state.filters };
      delete next[clear];
      return changeFilters(clear === 'all' ? {} : next);
    }
    if (ex != null) return exchange(ex);
    if (rangeKey) return quickRange(button, rangeKey, state.filters, changeFilters);
    if (button.id === 'more-ex') return pickExchange(button, b.rows, state.filters, exchange);
    if (button.id === 'filters') return filterDialog();
    if (button.id === 'columns')
      columnEditor(tab, state.cols, (selected) => {
        state.cols = selected;
        if (![...selected, 'name', 'rank', 'price'].includes(state.sort))
          [state.sort, state.desc] = baseSort[tab];
        state.page = 0;
        draw();
      });
  };
  $('#export-csv', main).onclick = () => exportTable(list, state.cols);
  tools.innerHTML = toolbar(state.filters, watch);
  draw();
  if (params.get('filters') === 'open') filterDialog();
  if (watch)
    document.addEventListener(
      'watchlist',
      async () => {
        await addRows(b, selectedIds());
        draw();
        if (!signal.aborted) refreshBrief?.();
      },
      { signal }
    );
  document.addEventListener(
    'currency',
    () => {
      draw();
      showHighlights(summary().catch(() => null));
    },
    { signal }
  );

  let timer;
  async function refresh() {
    try {
      if (document.hidden) return;
      const next = await board(true);
      if (signal.aborted) return;
      if (watch || recent) await addRows(next, selectedIds());
      if (signal.aborted) return;
      b = next;
      $('#asof', main).innerHTML = snapshotNote(b);
      if (!cards.matches(':hover,:focus-within') && !news.querySelector('.read-brief[aria-expanded=true]'))
        showHighlights(summary().catch(() => null));
      draw();
    } catch {
      if (!signal.aborted) toast('Could not refresh rankings. Showing the last available data.');
    } finally {
      if (!signal.aborted) timer = setTimeout(refresh, b.complete ? 120000 : 5000);
    }
  }
  timer = setTimeout(refresh, b.complete ? 120000 : 5000);
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer);
      cardEvents.abort();
      newsEvents.abort();
    },
    { once: true }
  );
}
