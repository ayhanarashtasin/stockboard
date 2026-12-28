import { $, esc, icon, price, store, table, toast, ago, logo } from '../lib.js';
import {
  assets,
  assetLabel,
  assetField,
  fieldError,
  watchPrices,
  dayMove,
  livePrice,
  companyLink,
  usdPrice,
} from './assets.js';
import { modal } from '../markets/ui.js';

const toolsNav = (tab) => `<nav class="tool-nav" aria-label="Stock tools">
  ${[
    ['compare', 'Compare', 'compare'],
    ['convert', 'Converter', 'calc'],
    ['alerts', 'Price Alerts', 'bell'],
    ['portfolio', 'Portfolio', 'portfolio'],
  ]
    .map(
      ([id, label, symbol]) =>
        `<a href="/${id}" ${tab === id ? 'aria-current="page"' : ''}>${icon(symbol)}${label}</a>`
    )
    .join('')}
</nav>`;
export { toolsNav };

function convert(main, a, params, signal) {
  const read = (k) => a.byTv.get(params.get(k));
  const from = read('from') || a.byTv.get('NASDAQ:NVDA') || a.list[1] || a.list[0],
    to = read('to') || a.byTv.get('USD');
  main.innerHTML = `<div class="wrap tool-page">${toolsNav('convert')}
    <header class="pagehead"><h1>Stock Price Converter</h1>
    <p>Convert shares to US dollars or compare the value of two stocks.</p></header>
    <div class="convert-layout"><section class="panel converter">
      <form class="form"><label>Amount<input class="f" name="amt" id="amt" type="number" min="0" step="any" value="1" required></label>
        <div class="convert-pair">${assetField('from', 'From', from)}<button class="iconbtn" title="Swap stocks" aria-label="Swap" type="button" id="swap">${icon('compare')}</button>
          ${assetField('to', 'To', to)}</div></form>
      <div class="conversion"><span class="mute" id="convert-amount"></span><div class="answer" role="status"></div><div class="mute" id="rate"></div></div>
      <p class="note">Conversions use the latest available prices and exchange rates. Share prices may be delayed.</p>
      </section>
      <section class="panel popular"><h2>Popular conversions</h2>${a.list
        .filter((r) => r.tv !== 'USD' && usdPrice(r) > 0)
        .slice(0, 7)
        .map(
          (r) =>
            `<button class="conversion-choice" data-tv="${esc(r.tv)}">${logo(r.logo, r.sym)}${esc(r.sym)} to USD <b>${price(usdPrice(r))}</b> ${icon('chev-right')}</button>`
        )
        .join('')}</section>
    </div></div>`;
  const form = $('form', main),
    out = $('.answer', main),
    rate = $('#rate', main),
    label = $('#convert-amount', main);
  const { from: src, to: dest, amt } = form.elements;
  form.onsubmit = (e) => e.preventDefault();
  a.suggest(src);
  a.suggest(dest);
  const show = (v) => v.toLocaleString('en-US', { maximumSignificantDigits: 9 });
  let x, y;
  const paint = () => {
    if (signal.aborted) return;
    label.textContent = out.textContent = rate.textContent = '';
    if (!x || !y || !amt.value || +amt.value < 0) {
      label.textContent = 'Choose two assets and enter a positive amount.';
      return;
    }
    const u = usdPrice(x),
      v = usdPrice(y);
    if (!(u > 0) || !(v > 0)) {
      label.textContent = 'Currency conversion is unavailable for this pair.';
      return;
    }
    label.textContent = show(+amt.value) + ' ' + x.sym + ' =';
    out.textContent = show((+amt.value * u) / v) + ' ' + y.sym;
    rate.textContent = `1 ${x.sym} = ${show(u / v)} ${y.sym}`;
  };
  const run = () => {
    x = a.read(src.value);
    y = a.read(dest.value);
    if (x && y) {
      const next = `/convert?from=${encodeURIComponent(x.tv)}&to=${encodeURIComponent(y.tv)}`;
      if (location.pathname + location.search !== next) history.replaceState(null, '', next);
      watchPrices(a, [x.tv, y.tv], paint);
    }
    paint();
  };
  form.oninput = run;
  $('#swap', main).onclick = () => {
    [src.value, dest.value] = [dest.value, src.value];
    run();
  };
  $('.popular', main).onclick = (e) => {
    const key = e.target.closest('[data-tv]')?.dataset.tv;
    if (!key) return;
    src.value = assetLabel(a.byTv.get(key));
    dest.value = assetLabel(a.byTv.get('USD'));
    run();
  };
  run();
}

function alerts(main, a, params, signal) {
  const prefill = params.get('stock'),
    initial = a.byTv.get(prefill);
  main.innerHTML = `<div class="wrap tool-page">
    ${toolsNav('alerts')}<header class="pagehead"><h1>Price Alerts</h1>
    <p>Check stock prices every minute while this site is open. Alerts are saved in this browser.</p></header>
    <section class="panel alert-panel">
      <form class="form">
        ${assetField('asset', 'Stock', initial)}
        <label>Condition<select class="f" name="direction"><option value="above">At or above</option><option value="below">At or below</option></select></label>
        <label>Target price <span id="alert-cur"></span>
          <input type="number" class="f" name="at" min="0" step="any" placeholder="Enter a price" required></label>
        <button type="submit" class="btn go">Create alert</button>
      </form>
      <div class="alert-preview"></div>
    </section>
    <div class="alert-heading"><h2>My Alerts</h2><button type="button" id="cancel-edit" class="btn" hidden>Cancel edit</button>
      ${window.Notification?.permission === 'default' ? `<button type="button" id="ask" class="btn">${icon('bell')}Enable browser notifications</button>` : ''}</div>
    <div id="list"></div>
    <p class="note">Alerts use prices in the stock’s trading currency. Quotes may be delayed. A triggered alert can be reactivated from this page.</p>
    </div>`;
  const form = $('form', main),
    { asset, direction, at } = form.elements;
  const preview = $('.alert-preview', main);
  let edit;
  a.suggest(asset);
  const cols = [
    {
      label: 'Stock',
      pin: true,
      key: 'name',
      val: (x) => x.r?.name || x.tv,
      html: (x) => (x.r ? companyLink(x.r) : esc(x.tv)),
    },
    {
      label: 'Condition',
      key: 'dir',
      val: (x) => x.dir,
      html: (x) => (x.dir === 'above' ? 'At or above' : 'At or below'),
    },
    { label: 'Target', num: true, key: 'at', val: (x) => x.at, html: (x) => price(x.at, x.cur) },
    {
      label: 'Price',
      num: true,
      key: 'price',
      val: (x) => x.r?.price,
      html: (x) => (x.r ? livePrice(x.r) : '—'),
    },
    {
      label: 'Status',
      key: 'status',
      val: (x) => x.hit || 0,
      html: (x) =>
        x.hit
          ? `<span class="pill up" title="${esc(new Date(x.hit).toLocaleString())}">Reached ${ago(x.hit)}</span>`
          : 'Watching',
    },
    {
      label: 'Actions',
      num: true,
      html: (x) => `<div class="lot-buttons">
      ${x.hit ? `<button type="button" class="btn" data-action="reset" data-id="${esc(x.id)}">Reactivate</button>` : ''}
      <button type="button" class="btn" data-action="edit" data-id="${esc(x.id)}">Edit</button>
      <button type="button" class="iconbtn" data-action="remove" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.tv)} alert">${icon('trash')}</button></div>`,
    },
  ];
  const t = table($('#list', main), {
    caption: 'Price alerts',
    rows: [],
    cols,
    empty: 'No alerts yet. Choose a stock and enter a target price above.',
  });
  function update() {
    const r = a.read(asset.value);
    $('#alert-cur', main).textContent = r ? '(' + r.cur + ')' : '';
    preview.innerHTML = r
      ? `${companyLink(r)} ${livePrice(r)} ${dayMove(r)}`
      : 'Select a stock to see its latest price.';
    watchPrices(a, [...store.get('alerts').map((x) => x.tv), r?.tv].filter(Boolean));
  }
  const clear = () => {
    edit = null;
    asset.value = '';
    direction.value = 'above';
    at.value = '';
    $('#cancel-edit', main).hidden = true;
    $('button[type=submit]', form).textContent = 'Create alert';
    update();
  };
  function draw() {
    t.set(
      store.get('alerts').map((x) => ({ ...x, r: a.byTv.get(x.tv) })),
      true
    );
    update();
  }
  asset.addEventListener('input', update);
  $('#cancel-edit', main).onclick = clear;
  form.onsubmit = (e) => {
    e.preventDefault();
    const r = a.read(asset.value);
    if (!r) return fieldError(asset, 'Choose a stock from the list.');
    if (!(at.valueAsNumber > 0)) return fieldError(at, 'Enter a price above zero.');
    const item = {
      id: edit || Date.now().toString(36),
      tv: r.tv,
      sym: r.sym,
      name: r.name,
      ex: r.ex,
      cur: r.cur,
      dir: direction.value,
      at: at.valueAsNumber,
    };
    const list = store.get('alerts');
    if (store.set('alerts', edit ? list.map((x) => (x.id === edit ? item : x)) : [...list, item])) {
      toast(edit ? 'Alert updated' : 'Alert added');
      clear();
      document.dispatchEvent(new Event('alerts'));
    }
  };
  $('#list', main).onclick = (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const { action, id } = b.dataset,
      list = store.get('alerts'),
      item = list.find((x) => x.id === id);
    if (!item) return draw();
    if (action === 'edit') {
      edit = id;
      const r = a.byTv.get(item.tv);
      asset.value = r ? assetLabel(r) : item.tv;
      direction.value = item.dir;
      at.value = item.at;
      $('button[type=submit]', form).textContent = 'Update alert';
      $('#cancel-edit', main).hidden = false;
      update();
      at.focus();
      at.select();
    } else if (action === 'reset') {
      delete item.hit;
      delete item.seen;
      store.set('alerts', list);
      document.dispatchEvent(new Event('alerts'));
    } else {
      const d = modal(
        'Remove alert',
        `<p>Remove the alert for <b>${esc(item.tv)}</b> at ${price(item.at, item.cur)}?</p>`,
        '<button type="button" data-close>Cancel</button><button type="submit" class="primary">Remove</button>',
        'small-modal'
      );
      $('form', d).onsubmit = (event) => {
        event.preventDefault();
        if (
          store.set(
            'alerts',
            store.get('alerts').filter((x) => x.id !== id)
          )
        ) {
          if (edit === id) clear();
          d.close();
          document.dispatchEvent(new Event('alerts'));
        }
      };
    }
  };
  $('#ask', main)?.addEventListener('click', async (e) => {
    const button = e.currentTarget;
    try {
      const status = await Notification.requestPermission();
      if (status !== 'default') button.remove();
      toast(
        status === 'granted' ? 'Browser notifications enabled' : 'Alerts will still appear on this page.'
      );
    } catch {
      toast('Browser notifications are unavailable.');
    }
  });
  document.addEventListener('alerts', draw, { signal });
  window.addEventListener(
    'storage',
    (e) => {
      if (e.key === 'alerts') draw();
    },
    { signal }
  );
  draw();
  if (initial) at.focus();
}

export default async function yours(main, { tab }, signal) {
  const params = new URLSearchParams(location.search);
  const isAlert = tab === 'alerts';
  document.title = (isAlert ? 'Stock Price Alerts' : 'Stock Price Converter') + ' | StockMarketCap';
  const ids = isAlert
    ? [params.get('stock'), ...store.get('alerts').map((x) => x.tv)]
    : [params.get('from'), params.get('to')];
  const a = await assets(ids, !isAlert);
  if (signal.aborted) return;
  if (isAlert) alerts(main, a, params, signal);
  else convert(main, a, params, signal);
}
