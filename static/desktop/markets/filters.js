import { $, $$, esc, icon } from '../core.js';
import { modal, options, popup } from './ui.js';
import { filterMetrics } from './data.js';

const quick = {
  mcap: [
    ['Mega cap', 2e11, ''],
    ['Large cap', 1e10, 2e11],
    ['Mid cap', 2e9, 1e10],
    ['Small cap', 3e8, 2e9],
    ['Micro cap', '', 3e8],
  ],
  vol: [
    ['Over $1B', 1e9, ''],
    ['$100M to $1B', 1e8, 1e9],
    ['$10M to $100M', 1e7, 1e8],
    ['Under $10M', '', 1e7],
  ],
};
export const unique = (rows, key) =>
  [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en'));
export const sizeOptions = [20, 50, 100];

export function editFilters(rows, current, size, apply) {
  const field = (name, label, items, all, v = current[name]) =>
    `<label class="form-line"><span>${label}</span><select name="${name}">${options(items, v, all)}</select></label>`;
  const endpoint = (key, name, label, unit) =>
    `<label class="value-box"><input type="number" name="${key + name}" aria-label="${label} ${name}" step="any" ${['mcap', 'price', 'vol'].includes(key) ? 'min="0"' : ''} value="${esc(current[key + name] ?? '')}" placeholder="${name}"><span>${unit}</span></label>`;
  const dlg = modal(
    'Filters',
    `
    ${field(
      'size',
      'Visible Stock Range',
      sizeOptions.map((n) => [n, 'Show ' + n]),
      '',
      size
    )}
    <label class="form-line"><span>Name or Symbol</span><input name="q" placeholder="All stocks" value="${esc(current.q || '')}" type="search"></label>
    ${field(
      'region',
      'Region',
      [
        ['us', 'United States'],
        ['global', 'Outside the US'],
      ],
      'All regions'
    )}
    ${field('sector', 'Sector', unique(rows, 'sector'), 'All sectors')}
    ${field('exchange', 'Exchange', unique(rows, 'ex'), 'All exchanges')}
    ${field(
      'session',
      'Session',
      [
        ['open', 'Market open'],
        ['extended', 'Extended hours'],
        ['pre_market', 'Pre-market'],
        ['post_market', 'After hours'],
        ['closed', 'Closed'],
      ],
      'All sessions'
    )}
    ${filterMetrics.map(([k, l, unit]) => `<div class="form-line"><span>${l}</span><div class="endpoints">${endpoint(k, 'Min', l, unit)}<span>–</span>${endpoint(k, 'Max', l, unit)}</div></div>`).join('')}
    <label class="form-line"><span>Liquidity</span><span class="liquid-check"><input type="checkbox" name="liquid" ${current.liquid ? 'checked' : ''}>$300M+ market cap and $1M+ volume</span></label>`,
    `<button type="button" class="reset" id="reset-filters">${icon('reset')}Reset</button><button type="submit" class="primary">Apply</button>`,
    'filter-modal'
  );
  const form = $('form', dlg);
  $('#reset-filters', dlg).onclick = () => {
    for (const el of $$('input,select', form)) {
      if (el.type === 'checkbox') el.checked = false;
      else el.value = el.name === 'size' ? '100' : '';
      el.setCustomValidity('');
    }
  };
  form.oninput = () => $$('input', form).forEach((input) => input.setCustomValidity(''));
  form.onsubmit = (e) => {
    e.preventDefault();
    const next = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ''));
    for (const [k] of filterMetrics) {
      if (+next[k + 'Min'] > +next[k + 'Max']) {
        const input = form.elements.namedItem(k + 'Max');
        input.setCustomValidity('Maximum must be greater than or equal to the minimum.');
        return input.reportValidity();
      }
    }
    const limit = +next.size;
    delete next.size;
    dlg.close();
    apply(next, limit);
  };
}

export function quickRange(button, key, state, apply) {
  const items = quick[key],
    label = key === 'mcap' ? 'Market Cap' : 'Volume';
  const list = popup(
    button,
    `<h3>${label}</h3><button data-range="-1">Any ${label.toLowerCase()}</button>${items.map(([name], i) => `<button data-range="${i}">${name}</button>`).join('')}<button data-range="-2">Custom range…</button>`
  );
  if (list)
    list.onclick = (e) => {
      const n = e.target.closest('button')?.dataset.range;
      if (n == null) return;
      if (+n === -2) return $('#filters').click();
      const selected = items[+n],
        f = { ...state };
      delete f[key + 'Min'];
      delete f[key + 'Max'];
      if (selected?.[1]) f[key + 'Min'] = selected[1];
      if (selected?.[2]) f[key + 'Max'] = selected[2] - 0.01;
      apply(f);
    };
}

export function pickExchange(button, rows, filters, apply) {
  const choices = unique(rows, 'ex');
  const list = popup(
    button,
    `<input type="search" aria-label="Find exchange" placeholder="Find exchange">
    <button data-ex="">All Exchanges</button>${choices.map((ex) => `<button data-ex="${esc(ex)}">${esc(ex)}${filters.exchange === ex ? icon('check') : ''}</button>`).join('')}`
  );
  if (!list) return;
  const q = $('input', list);
  q.focus({ preventScroll: true });
  q.oninput = () =>
    $$('[data-ex]', list).forEach((b) => {
      b.hidden = !b.dataset.ex.includes(q.value.trim().toUpperCase());
    });
  list.onclick = (e) => {
    const b = e.target.closest('[data-ex]');
    if (b) apply(b.dataset.ex);
  };
}

export function activeFilters(f) {
  return Object.entries(f).filter(([, v]) => v !== '' && v != null && v !== false);
}

export function filterChips(f) {
  return activeFilters(f)
    .map(([key, value]) => {
      const measure = filterMetrics.find(([id]) => [id + 'Min', id + 'Max'].includes(key));
      const text = measure
        ? `${measure[1]} ${key.endsWith('Max') ? '≤' : '≥'} ${measure[2] === '$' ? '$' : ''}${(+value).toLocaleString('en-US')}${measure[2] !== '$' ? measure[2] : ''}`
        : key === 'liquid'
          ? 'Liquid stocks'
          : key === 'region'
            ? value === 'us'
              ? 'United States'
              : 'Outside the US'
            : String(value).replace('_', ' ');
      return `<button data-clear="${esc(key)}" aria-label="Remove ${esc(text)} filter">${esc(text)}${icon('x')}</button>`;
    })
    .join('');
}
