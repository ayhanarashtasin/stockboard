export * from './core.js';
import { $, $$, esc, icon, say, logo } from './core.js';
export const dash = '<span class="mute">--</span>';

export const STATUS = {
  open: 'Market open',
  closed: 'Market closed',
  pre_market: 'Pre-market',
  post_market: 'After hours',
};
export const statusIcon = (s) => icon(s === 'open' ? 'play' : 'moon', s === 'open' ? 'open' : '');
export const extTag = (s) =>
  s === 'pre_market'
    ? '<span style="font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:var(--bluebg);color:var(--blue)">PRE</span>'
    : s === 'post_market'
      ? '<span style="font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:var(--bluebg);color:var(--blue)">AH</span>'
      : '';

// ---- sortable paginated table
const coll = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
let tid = 0;
export function table(
  host,
  {
    cols,
    rows,
    caption,
    sort,
    desc = false,
    size = 100,
    sizes = [20, 50, 100],
    onPage,
    empty = 'Nothing to show.',
  }
) {
  const id = 't' + ++tid;
  let page = 0,
    list = [];
  host.innerHTML = `<div class="tw" tabindex="0" role="region" aria-labelledby="${id}"><table><caption class="sr" id="${id}">${esc(caption)}</caption><thead><tr>${cols.map((c, i) => `<th scope="col" class="${c.num ? 'num' : ''} ${c.pin ? 'pin' : ''}" ${c.tip ? `title="${esc(c.tip)}"` : ''}>${c.val ? `<button type="button" data-i="${i}" aria-description="Sortable">${c.label}</button>` : c.label}</th>`).join('')}</tr></thead><tbody></tbody></table></div><div class="pager"></div>`;
  const body = $('tbody', host),
    pager = $('.pager', host),
    ths = $$('th', host);
  const order = () => {
    const c = cols.find((c) => c.key === sort);
    ths.forEach((h, i) =>
      cols[i] === c
        ? h.setAttribute('aria-sort', desc ? 'descending' : 'ascending')
        : h.removeAttribute('aria-sort')
    );
    if (!c?.val) {
      list = rows;
      return;
    }
    const f = desc ? -1 : 1;
    list = rows
      .map((r) => [c.val(r), r])
      .sort(([a], [b]) => {
        const x = a == null || a === '',
          y = b == null || b === '';
        return x || y ? x - y : f * (typeof a === 'string' ? coll.compare(a, b) : a - b);
      })
      .map((x) => x[1]);
  };
  const draw = () => {
    const pages = Math.max(1, Math.ceil(list.length / size));
    page = Math.min(page, pages - 1);
    const part = list.slice(page * size, (page + 1) * size);
    body.innerHTML = part.length
      ? part
          .map(
            (r, n) =>
              `<tr>${cols.map((c) => `<td class="${c.num ? 'num' : ''} ${c.pin ? 'pin' : ''}">${c.html(r, page * size + n)}</td>`).join('')}</tr>`
          )
          .join('')
      : `<tr><td colspan="${cols.length}"><div class="msg">${esc(empty)}</div></td></tr>`;
    const nums = [...new Set([0, page - 1, page, page + 1, pages - 1])].filter((p) => p >= 0 && p < pages);
    pager.innerHTML =
      list.length <= sizes[0]
        ? list.length
          ? `<span>${list.length} ${list.length === 1 ? 'result' : 'results'}</span>`
          : ''
        : `<span>Showing ${page * size + 1} - ${Math.min(list.length, (page + 1) * size)} out of ${list.length.toLocaleString('en-US')}</span><nav aria-label="Pages"><button data-p="${page - 1}" ${page ? '' : 'disabled'} aria-label="Previous page">‹</button>${nums.map((p, i) => `${i && p - nums[i - 1] > 1 ? '<span>…</span>' : ''}<button data-p="${p}" ${p === page ? 'aria-current="page"' : ''}>${p + 1}</button>`).join('')}<button data-p="${page + 1}" ${page < pages - 1 ? '' : 'disabled'} aria-label="Next page">›</button></nav><label>Show rows <select class="f">${sizes.map((s) => `<option ${s === size ? 'selected' : ''}>${s}</option>`).join('')}</select></label>`;
    onPage?.(part);
  };
  $('thead', host).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const c = cols[b.dataset.i];
    if (sort === c.key) desc = !desc;
    else {
      sort = c.key;
      desc = !!c.num && c.key !== 'rank';
    }
    page = 0;
    order();
    draw();
    say(`Sorted by ${b.textContent.trim()}`);
  });
  pager.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]');
    if (!b) return;
    page = +b.dataset.p;
    draw();
    host.scrollIntoView({ block: 'start' });
  });
  pager.addEventListener('change', (e) => {
    size = +e.target.value;
    page = 0;
    draw();
  });
  order();
  draw();
  return {
    set(r, keep) {
      rows = r;
      if (!keep) page = 0;
      order();
      draw();
    },
    get rows() {
      return list;
    },
  };
}

export const seg = (name, items, cur) =>
  `<div class="seg" role="group" data-seg="${name}">${items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
export const onSeg = (root, name, cb) =>
  $(`[data-seg="${name}"]`, root)?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('button', b.parentNode).forEach((x) => x.setAttribute('aria-pressed', x === b));
    cb(b.dataset.v);
  });
export const failed = (host, e, retry) => {
  host.innerHTML = `<div class="msg"><h2>${e.status === 404 ? 'Not found' : 'Could not load this'}</h2><p>${esc(e.message)}</p>${retry ? '<button type="button" class="btn">Try again</button>' : ''}</div>`;
  $('.btn', host)?.addEventListener('click', retry);
};
export const company = (r, link = true) =>
  `<${link ? `a href="/stocks/${encodeURIComponent(r.tv)}"` : 'div'} class="co">${logo(r.logo, r.sym)}<span title="${esc(r.name)}">${esc(r.name)}</span><small>${esc(r.sym)}</small></${link ? 'a' : 'div'}>`;
