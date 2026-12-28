import { board, addRows, esc, stockUrl, logo, price, chg, toUsd, live } from '../lib.js';

const usd = { tv: 'USD', sym: 'USD', name: 'US Dollar', ex: 'Currency', cur: 'USD', price: 1, chg: 0 };
export const assetLabel = (r) => `${r.sym} · ${r.name} (${r.ex})`;
export const usdPrice = (r) => toUsd(r.price, r.cur);
export const livePrice = (r) =>
  `<span data-p="${esc(r.tv)}" data-v="${r.price ?? ''}" data-cur="${esc(r.cur)}">${price(r.price, r.cur)}</span>`;
export const dayMove = (r) => chg(r.chg, `data-c="${esc(r.tv)}"`);
export const companyLink = (r) =>
  `<a class="co" href="${stockUrl(r)}">${logo(r.logo, r.sym)}<span>${esc(r.name)}</span><small>${esc(r.sym)}</small></a>`;
export const assetField = (
  id,
  label,
  r
) => `<label>${esc(label)}<input id="${id}" class="f" name="${id}" list="${id}-choices" value="${esc(r ? assetLabel(r) : '')}" type="search" autocomplete="off" required placeholder="Name or ticker">
  <datalist id="${id}-choices"></datalist></label>`;

export async function assets(extra = [], includeUSD = false) {
  const b = await board();
  const ids = extra.filter((tv) => tv && tv.includes(':'));
  if (ids.length) await addRows(b, ids);
  const list = [...b.byTv.values()];
  if (includeUSD) list.unshift(usd);
  const byTv = new Map(),
    labels = new Map(),
    exact = new Map();
  for (const r of list) {
    byTv.set(r.tv, r);
    labels.set(assetLabel(r), r);
    for (const v of [r.tv, r.sym, r.name]) {
      const k = v.toUpperCase();
      if (!exact.has(k)) exact.set(k, r);
    }
  }
  const match = (v) => {
    const q = v.trim().toUpperCase();
    if (!q) return list.slice(0, 10);
    const matches = [];
    for (const r of list) {
      const s = r.sym.toUpperCase(),
        n = r.name.toUpperCase();
      const rank =
        s === q || r.tv === q ? 0 : s.startsWith(q) ? 1 : n.startsWith(q) ? 2 : n.includes(q) ? 3 : -1;
      if (rank >= 0) matches.push({ r, rank });
    }
    return matches
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 12)
      .map((x) => x.r);
  };
  function read(v) {
    return labels.get(v) || exact.get(v.trim().toUpperCase());
  }
  function suggest(input) {
    const dl = input.list;
    const fill = () => {
      input.setCustomValidity('');
      dl.innerHTML = labels.has(input.value)
        ? ''
        : match(input.value)
            .map((r) => `<option value="${esc(assetLabel(r))}"></option>`)
            .join('');
    };
    input.addEventListener('input', fill);
    input.addEventListener('focus', () => {
      input.select();
      fill();
    });
    input.addEventListener('change', () => {
      const r = read(input.value);
      if (r) input.value = assetLabel(r);
    });
    fill();
  }
  return { list, byTv, read, suggest, match };
}

export function fieldError(input, msg) {
  input.setCustomValidity(msg);
  input.reportValidity();
  input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
}

// Bind the current view's displayed stock prices to the existing shared stream.
// Some background consumers may have refreshed the board since this view opened.
export function watchPrices(assets, ids, callback) {
  live(
    ids.filter((id) => id !== 'USD'),
    (tick) => {
      const r = assets.byTv.get(tick.s);
      if (!r) return;
      if (tick.p != null) r.price = tick.p;
      if (tick.c != null) r.chg = tick.c;
      callback?.(tick);
    }
  );
}
