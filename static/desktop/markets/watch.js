import {
  $,
  icon,
  esc,
  fmtMoney,
  logo,
  watchlists,
  toast,
  stockUrl,
  starBtn,
  sparkSvg,
  loadSparklines,
} from '../core.js';
import { stockChange, stockPrice } from './highlights.js';
import { stockLabel } from './data.js';
import { modal, popup, options } from './ui.js';

export function watchControls(host, board, signal) {
  const render = () => {
    const active = watchlists.active();
    host.innerHTML = `<div class="watch-switch">
      <select class="watch-picker" aria-label="Active watchlist">${options(
        watchlists.all().map((w) => [w.id, w.name]),
        active.id
      )}</select>
      <button data-action="manage" aria-label="Manage watchlists">${icon('more')}</button></div>
      <button data-action="create" class="new-list">${icon('plus')} New Watchlist</button>
      <a class="btn" href="/alerts">${icon('bell')} Alert</a>
      <button data-action="add" class="chip-action">${icon('plus')} Add stocks</button>`;
    $('select', host).onchange = (e) => watchlists.setActive(e.target.value);
  };
  render();
  document.addEventListener('watchlist', render, { signal });
  host.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.action === 'add') return pickStocks(board);
    const active = watchlists.active();
    const manage = (mode) => {
      if (!mode) return;
      if (mode === 'duplicate') return watchlists.duplicate(active.id);
      const remove = mode === 'remove';
      const title = remove
        ? watchlists.all().length > 1
          ? 'Delete'
          : 'Clear'
        : mode === 'create'
          ? 'Create'
          : 'Rename';
      const d = modal(
        title + ' watchlist',
        remove
          ? `<p>Remove all stocks from <strong>${esc(active.name)}</strong>${watchlists.all().length > 1 ? ' and delete it' : ''}?</p>`
          : `<label>Watchlist name<input class="watch-name" name="listname" maxlength="48" required autofocus value="${mode === 'create' ? '' : esc(active.name)}" placeholder="My watchlist"></label>`,
        `<button type="button" data-close>Cancel</button><button class="primary" type="submit">${title}</button>`,
        'small-modal'
      );
      $('form', d).onsubmit = (e) => {
        e.preventDefault();
        const name = $('input', d)?.value.trim();
        if (!remove && !name) return $('input', d).focus();
        if (remove) watchlists.remove(active.id);
        else if (mode === 'create') watchlists.create(name);
        else watchlists.rename(active.id, name);
        d.close();
      };
    };
    if (button.dataset.action === 'create') return manage('create');
    const box = popup(
      button,
      `
      <button data-action="create">${icon('plus')}Create watchlist</button>
      <button data-action="rename">${icon('line')}Rename</button>
      <button data-action="duplicate">${icon('copy')}Duplicate</button>
      <button data-action="remove">${icon('trash')}${watchlists.all().length > 1 ? 'Delete' : 'Clear'} watchlist</button>`
    );
    if (box) box.onclick = (ev) => manage(ev.target.closest('button')?.dataset.action);
  };
}

function pickStocks(b) {
  const d = modal(
    'Add stocks',
    `<input type="search" placeholder="Search name or ticker" aria-label="Search for stocks to add" autofocus><div class="pick-results"></div>`,
    '<button type="button" class="primary" data-close>Done</button>',
    'small-modal'
  );
  const q = $('input', d),
    out = $('.pick-results', d);
  const find = () => {
    const t = q.value.trim().toLowerCase();
    const list = t
      ? b.rows
          .filter((r) => r.name.toLowerCase().includes(t) || r.sym.toLowerCase().includes(t))
          .sort((a, b) => (b.sym.toLowerCase() === t) - (a.sym.toLowerCase() === t))
      : b.rows;
    out.innerHTML =
      list
        .slice(0, 20)
        .map(
          (r) => `<button type="button" data-tv="${esc(r.tv)}" aria-pressed="${watchlists.has(r.tv)}">
      ${logo(r.logo, r.sym)}<strong>${esc(r.sym)}</strong><span>${esc(r.name)}</span>${icon(watchlists.has(r.tv) ? 'check' : 'plus')}</button>`
        )
        .join('') || '<p class="msg">No matching stocks</p>';
  };
  q.oninput = find;
  $('form', d).onsubmit = (e) => {
    e.preventDefault();
    $('button', out)?.click();
  };
  out.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const on = watchlists.toggle(b.dataset.tv);
    b.setAttribute('aria-pressed', on);
    $('svg', b).outerHTML = icon(on ? 'check' : 'plus');
  };
  find();
}

export function stockActions(button, r) {
  const code = encodeURIComponent(r.tv);
  const box = popup(
    button,
    `<h3>${esc(r.sym)} · ${fmtMoney(r.price, r.cur)}</h3>
    <button data-save>${icon('star')}${watchlists.has(r.tv) ? 'Remove from watchlist' : 'Add to watchlist'}</button>
    <a href="/portfolio?stock=${code}">${icon('portfolio')}Add to portfolio</a>
    <a href="/alerts?stock=${code}">${icon('bell')}Set price alert</a>
    <a href="/compare?s=${code}">${icon('compare')}Compare stocks</a>
    <a href="/convert?from=${code}">${icon('calc')}Convert shares</a>
    <button data-copy>${icon('share')}Copy stock link</button>`
  );
  if (!box) return;
  $('[data-save]', box).onclick = () => watchlists.toggle(r.tv, r.sym);
  $('[data-copy]', box).onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.origin + stockUrl(r));
      toast('Stock link copied');
    } catch {
      toast('Clipboard is unavailable');
    }
  };
}

export function emptyWatch(host, b, signal) {
  const rows = b.rows.slice(0, 6);
  host.innerHTML = `<div class="empty-watch">
    <span class="empty-star">${icon('star')}</span>
    <h2>Add stocks to your watchlist</h2>
    <div class="ideas">${rows
      .map(
        (r) => `<div class="panel">
      <div><a href="${stockUrl(r)}">${logo(r.logo, r.sym)}<span>${esc(stockLabel(r))}</span></a>${starBtn(r)}</div>
      <div>${stockPrice(r)} ${stockChange(r)}</div>
      <a class="idea-spark" href="${stockUrl(r)}?range=7D" data-tv="${esc(r.tv)}" aria-label="${esc(r.sym)} chart">${sparkSvg([], r.chg7d)}</a>
    </div>`
      )
      .join('')}</div><button data-pick>Find more stocks</button></div>`;
  $('[data-pick]', host).onclick = () => pickStocks(b);
  void loadSparklines(
    rows.map((r) => r.tv),
    (tv, points) => {
      const slot = $(`[data-tv="${CSS.escape(tv)}"]`, host);
      if (slot) slot.innerHTML = sparkSvg(points, b.byTv.get(tv)?.chg7d);
    },
    signal
  );
}
