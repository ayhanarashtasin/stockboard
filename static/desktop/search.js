import { $, $$, api, board, esc, icon, logo, short, stockUrl, starBtn, store, say } from './core.js';
import { overview, stockLabel } from './markets/data.js';
import { stockChange, stockPrice } from './markets/highlights.js';
import { closeMenus } from './header.js';

function matches(rows, text) {
  const scores = [];
  for (const r of rows) {
    const s = r.sym.toLowerCase(),
      n = r.name.toLowerCase();
    const score =
      s === text || n === text || r.tv.toLowerCase() === text
        ? 0
        : s.startsWith(text)
          ? 1
          : n.startsWith(text)
            ? 2
            : n.includes(' ' + text)
              ? 3
              : n.includes(text) || s.includes(text)
                ? 4
                : -1;
    if (score >= 0) scores.push({ score, r });
  }
  return scores
    .sort((a, b) => a.score - b.score || (a.r.rank || 1e9) - (b.r.rank || 1e9))
    .slice(0, 16)
    .map((x) => x.r);
}

const quoteCard = (r) => `<a class="query-card" href="${stockUrl(r)}" title="${esc(r.name)}">
  ${logo(r.logo, r.sym)}<span><b>${esc(r.sym)}</b> ${stockChange(r)}<br>${stockPrice(r)}</span></a>`;
const quote = (r) => `<div class="query-result">
  <a href="${stockUrl(r)}">${logo(r.logo, r.sym)}
    <span class="query-label"><strong>${esc(stockLabel(r))}</strong> ${r.rank ? `<small>#${r.rank}</small>` : ''}
      <span>${esc(r.sym)} · ${esc(r.ex)}</span></span>
    <span class="query-facts">Market cap <b>${short(r.mcap)}</b><br>Volume <b>${short(r.vol)}</b></span>
    <span class="query-quote">${stockPrice(r)}<br>${stockChange(r)}</span>
  </a>${starBtn(r)}</div>`;

export function setupSearch() {
  const dialog = $('#search'),
    input = $('#search-q'),
    host = $('#search-r');
  let generation = 0,
    current = 0,
    timeout,
    pending;
  const cancel = () => {
    ++generation;
    clearTimeout(timeout);
    pending?.abort();
  };
  function message(text) {
    const box = document.createElement('div');
    box.className = 'msg';
    box.textContent = text;
    host.replaceChildren(box);
    host.scrollTop = 0;
    current = 0;
    say(text);
  }
  function paint(html, keep = false) {
    const focused = keep && $('a.on', host)?.getAttribute('href');
    const y = keep ? host.scrollTop : 0;
    host.innerHTML = html;
    const links = $$('a', host);
    current = Math.max(
      0,
      links.findIndex((el) => el.getAttribute('href') === focused)
    );
    links[current]?.classList.add('on');
    host.scrollTop = y;
    say(links.length + ' search results');
  }
  function suggestions(b) {
    const s = overview(b);
    const recent = store
      .get('stock-recent')
      .map((tv) => b.byTv.get(tv))
      .filter(Boolean)
      .slice(0, 5);
    const top = recent.length ? recent : s.active.slice(0, 5);
    paint(`<h3>${recent.length ? 'Recently Viewed' : 'Most Active'} ${icon(recent.length ? 'clock' : 'info')}</h3>
      <div class="query-cards">${top.map(quoteCard).join('')}</div>
      <h3>Trending Stocks ${icon('flame')}</h3>
      <a class="query-topic" href="/overview"><b>Market</b> ${s.up.toLocaleString('en-US')} stocks advancing, ${s.down.toLocaleString('en-US')} declining. Explore today's market. ${icon('chev-right')}</a>
      ${s.trending.slice(0, 4).map(quote).join('')}`);
  }
  async function find() {
    cancel();
    const own = generation;
    const query = input.value.trim();
    const text = query.toLowerCase();
    let b;
    try {
      b = await board();
    } catch (e) {
      if (own === generation) message(e.message);
      return;
    }
    if (own !== generation || !dialog.open) return;
    if (!text) return suggestions(b);
    const rows = matches(b.rows, text);
    let categories = '';
    for (const [key, label, name] of [
      ['ex', 'Exchange', 'exchange'],
      ['sector', 'Sector', 'sector'],
    ]) {
      const found = [...new Set(b.rows.map((r) => r[key]).filter((v) => v?.toLowerCase().includes(text)))];
      categories += found
        .slice(0, 3)
        .map(
          (v) =>
            `<a class="query-group" href="/?${name}=${encodeURIComponent(v)}">${icon(key === 'ex' ? 'globe' : 'tools')}${esc(v)} <small>${label}</small></a>`
        )
        .join('');
    }
    const render = (waiting = false, keep = false) => {
      const stocks = rows.length ? `<h3>Stocks</h3>${rows.map(quote).join('')}` : '';
      const searching = waiting ? '<p class="search-hint">Searching all stocks…</p>' : '';
      if (!categories && !stocks && !waiting) {
        message(`No stocks, exchanges or sectors match “${query}”.`);
        return;
      }
      const groups = categories ? `<div class="query-groups">${categories}</div>` : '';
      paint(groups + stocks + searching, keep);
    };
    const remote = rows.length < 6 && text.length > 1;
    render(remote);
    if (!remote) return;
    timeout = setTimeout(async () => {
      pending = new AbortController();
      try {
        const result = await api('search?q=' + encodeURIComponent(text), pending.signal);
        if (own !== generation) return;
        for (const r of result.rows) if (!rows.some((x) => x.tv === r.tv)) rows.push(r);
      } catch {
        /* The local matches stay available when the provider is offline. */
      }
      if (own === generation && dialog.open) render(false, true);
    }, 220);
  }
  const open = () => {
    closeMenus();
    if (dialog.open) return;
    input.value = '';
    host.innerHTML = '<div class="shine"></div>';
    dialog.showModal();
    input.focus();
    void find();
  };
  $('#open-search').onclick = open;
  $('#close-search').onclick = () => dialog.close();
  dialog.addEventListener('close', cancel);
  input.oninput = find;
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    const links = $$('a', host);
    if (!links.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      links[current]?.classList.remove('on');
      current = (current + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      const a = links[current];
      a.classList.add('on');
      a.scrollIntoView({ block: 'nearest' });
      say(a.textContent.trim());
    } else if (e.key === 'Enter') {
      e.preventDefault();
      links[current]?.click();
    }
  };
  if (!('closedBy' in HTMLDialogElement.prototype))
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)
        dialog.close();
    });
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || $('dialog[open]')) return;
    const hotkey = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
    const slash =
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.target.closest('input,textarea,select,[contenteditable]');
    if (hotkey || slash) {
      e.preventDefault();
      open();
    }
  });
  return open;
}
