import { $, $$, esc, api, icon, price, seg, onSeg, STATUS, download, store } from '../lib.js';
import { make, baseline, candle, volume, shade, local, rising, periods, rangeBars } from '../chart.js';
import { popup } from '../markets/ui.js';

const intervals = [
  ['5m', '5m'],
  ['15m', '15m'],
  ['1h', '1h'],
  ['4h', '4h'],
  ['1d', '1D'],
  ['1w', '1W'],
];
const sessionTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dateLabel = (time, daily) =>
  new Date(time * 1000).toLocaleString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(daily ? { year: 'numeric' } : { hour: 'numeric', minute: '2-digit' }),
  });

function sessionBands(chart, bars, at) {
  const pre = [],
    after = [];
  for (const b of bars) {
    const time = at(b[0]),
      hm = sessionTime.format(new Date(b[0] * 1000));
    pre.push(hm < '09:30' ? { time, value: 1 } : { time });
    after.push(hm >= '16:00' ? { time, value: 1 } : { time });
  }
  if (pre.some((p) => p.value)) shade(chart, rising(pre), '#925bff12');
  if (after.some((p) => p.value)) shade(chart, rising(after), '#ff911f14');
}

// The navigator selects a subrange of the same bars as the main chart. Both
// handles work with pointer or keyboard, and follow zooming and panning.
function navigator(host, chart, points, daily) {
  const last = points.length - 1;
  const values = points.map((p) => p.value ?? p.close),
    lo = Math.min(...values),
    hi = Math.max(...values);
  const path = values
    .map(
      (v, i) =>
        `${i ? 'L' : 'M'}${((i / last) * 1000).toFixed(2)},${(38 - (36 * (v - lo)) / (hi - lo || 1)).toFixed(2)}`
    )
    .join(' ');
  host.innerHTML = `<div class="mini-selector">
    <svg aria-hidden="true" viewBox="0 0 1000 40" preserveAspectRatio="none"><path d="${path}L1000,40H0Z"/></svg>
    <div class="visible-window"></div>
    <input type="range" aria-label="Start of visible period" min="0" max="${last}" value="0">
    <input type="range" aria-label="End of visible period" min="0" max="${last}" value="${last}">
    </div>
    <div class="time-labels">${[0, 0.25, 0.5, 0.75, 1].map((t) => `<span>${dateLabel(points[Math.round(last * t)].time, daily)}</span>`).join('')}</div>`;
  const [from, to] = $$('input', host),
    bar = $('.visible-window', host);
  const paint = () => {
    bar.style.left = (from.value / last) * 100 + '%';
    bar.style.right = (1 - to.value / last) * 100 + '%';
    for (const el of [from, to]) el.setAttribute('aria-valuetext', dateLabel(points[+el.value].time, daily));
  };
  const scale = chart.timeScale();
  const change = (e) => {
    const minimum = Math.min(3, last);
    if (e.target === from) from.value = Math.min(+from.value, +to.value - minimum);
    else to.value = Math.max(+to.value, +from.value + minimum);
    paint();
    scale.setVisibleLogicalRange({ from: +from.value, to: +to.value });
  };
  from.oninput = to.oninput = change;
  scale.subscribeVisibleLogicalRangeChange((r) => {
    if (!r) return;
    from.value = Math.floor(r.from);
    to.value = Math.ceil(r.to);
    paint();
  });
  paint();
}

export function stockChart(host, d, signal) {
  const path = 'stock/' + encodeURIComponent(d.tv) + '/';
  const params = new URLSearchParams(location.search);
  let range = periods.includes(params.get('range')) ? params.get('range') : '1D';
  let kind = 'line',
    interval = '15m',
    log = false,
    ch,
    series,
    lastBar,
    request,
    displayed = [],
    timer;
  const settings = { volume: true, sessions: true, ...store.get('desktop-chart', {}) };
  host.innerHTML = `<div class="chartbar">
    ${seg(
      'kind',
      [
        ['line', icon('line') + '<span class="sr">Line</span>'],
        ['candle', icon('candle') + '<span>Candles</span>'],
      ],
      kind
    )}
    <div class="end" id="rng"></div>
    <div class="chart-options"><button type="button" class="btn" id="log" aria-pressed="false" title="Logarithmic price scale">Log</button>
    <button type="button" class="iconbtn" id="chart-settings" aria-label="Chart settings" title="Chart settings">${icon('sliders')}</button>
    <button type="button" class="iconbtn" id="expand-chart" aria-label="Expand chart" title="Expand chart">${icon('expand')}</button></div></div>
    <div class="chart"><div class="tip"></div><div id="cv"></div></div>
    <div class="chart-navigator"></div>`;
  const cv = $('#cv', host),
    tip = $('.tip', host),
    nav = $('.chart-navigator', host);
  const controls = () => {
    $('#rng', host).innerHTML =
      kind === 'line'
        ? seg(
            'rng',
            periods.map((k) => [k, k]),
            range
          )
        : seg('iv', intervals, interval);
    onSeg(host, 'rng', (v) => {
      range = v;
      void draw();
    });
    onSeg(host, 'iv', (v) => {
      interval = v;
      void draw();
    });
  };
  const idleTip = () => {
    tip.classList.toggle('session-tip', kind === 'line' && range === '1D');
    tip.classList.toggle('open', d.status === 'open');
    tip.textContent = kind === 'line' && range === '1D' ? STATUS[d.status] || '' : '';
  };
  const end = () => {
    ch?.end();
    ch = series = lastBar = null;
  };
  const blank = (msg) => {
    end();
    tip.textContent = '';
    nav.replaceChildren();
    cv.innerHTML = `<div class="msg">${esc(msg)}<br><button class="btn">Try again</button></div>`;
    $('button', cv).onclick = () => draw();
  };
  async function draw(silent = false) {
    request?.abort();
    request = new AbortController();
    const current = request.signal;
    if (!silent) {
      end();
      cv.innerHTML = '<div class="shine"></div>';
      tip.textContent = '';
      nav.replaceChildren();
      displayed = [];
    }
    try {
      const query = kind === 'line' ? 'chart?range=' + range : 'candles?interval=' + interval;
      const data = await api(path + query, current);
      if (current.aborted || signal.aborted) return;
      const daily = kind === 'line' ? ['1Y', 'All'].includes(range) : ['1d', '1w'].includes(interval);
      const bars = rangeBars(data.bars, kind === 'line' ? range : 'All');
      if (bars.length < 2) return blank('No price history for this period.');
      end();
      cv.replaceChildren();
      displayed = bars;
      const at = daily ? (t) => t : local;
      ch = make(cv, { timeScale: { timeVisible: !daily, secondsVisible: false } }, d.cur);
      if (kind === 'line' && range === '1D' && d.isUs && settings.sessions) sessionBands(ch.c, bars, at);
      if (settings.volume)
        volume(
          ch.c,
          rising(
            bars.map((b) => ({
              time: at(b[0]),
              value: b[5] ?? 0,
              ...(kind === 'candle' ? { color: b[4] >= b[1] ? '#16c78455' : '#ea394355' } : {}),
            }))
          )
        );
      let points;
      if (kind === 'line') {
        points = rising(bars.map((b) => ({ time: at(b[0]), value: b[4] })));
        const close = range === '1D' && data.prevClose ? data.prevClose : points[0].value;
        series = baseline(ch.c, points, close);
      } else {
        points = rising(
          bars.map((b) => ({ time: at(b[0]), open: b[1], high: b[2], low: b[3], close: b[4] }))
        );
        series = candle(ch.c, points);
      }
      if (points.length < 2) return blank('No price history for this period.');
      lastBar = points.at(-1);
      ch.c.priceScale('right').applyOptions({ mode: log ? 1 : 0 });
      ch.c.timeScale().fitContent();
      navigator(nav, ch.c, points, daily);
      const active = series;
      ch.c.subscribeCrosshairMove((e) => {
        const v = e.seriesData?.get(active);
        if (!v) return idleTip();
        tip.classList.remove('session-tip');
        const w = dateLabel(e.time, daily);
        tip.textContent =
          v.open == null
            ? `${w}  ·  ${price(v.value, d.cur)}`
            : `${w}  O ${price(v.open, d.cur)}  H ${price(v.high, d.cur)}  L ${price(v.low, d.cur)}  C ${price(v.close, d.cur)}`;
      });
      idleTip();
    } catch (e) {
      if (!current.aborted && !signal.aborted && !(silent && ch)) blank(e.message);
    }
  }
  onSeg(host, 'kind', (v) => {
    kind = v;
    controls();
    void draw();
  });
  $('#log', host).onclick = (e) => {
    log = !log;
    e.currentTarget.setAttribute('aria-pressed', log);
    ch?.c.priceScale('right').applyOptions({ mode: log ? 1 : 0 });
  };
  const gear = $('#chart-settings', host);
  gear.onclick = () => {
    const box = popup(
      gear,
      `<h3>Chart settings</h3>
      <button data-toggle="volume" aria-pressed="${settings.volume}">${icon(settings.volume ? 'check' : 'line')}Volume</button>
      ${d.isUs ? `<button data-toggle="sessions" aria-pressed="${settings.sessions}">${icon(settings.sessions ? 'check' : 'clock')}1D session shading</button>` : ''}
      <button data-fit>${icon('reset')}Reset zoom</button>
      <button data-download ${displayed.length ? '' : 'disabled'}>${icon('down')}Download prices</button>`
    );
    if (!box) return;
    box.onclick = (e) => {
      const target = e.target.closest('button');
      if (!target) return;
      const key = target.dataset.toggle;
      if (key) {
        settings[key] = !settings[key];
        store.set('desktop-chart', settings);
        void draw();
      } else if (target.hasAttribute('data-fit')) ch?.c.timeScale().fitContent();
      else if (target.hasAttribute('data-download'))
        download(
          d.sym + '-' + (kind === 'line' ? range : interval) + '.csv',
          ['Time (UTC)', 'Open', 'High', 'Low', 'Close (' + d.cur + ')', 'Volume'],
          displayed.map((b) => [new Date(b[0] * 1000).toISOString(), ...b.slice(1, 6)])
        );
    };
  };
  const expand = $('#expand-chart', host);
  const toggle = () => {
    const full = host.classList.toggle('expanded');
    expand.setAttribute('aria-label', full ? 'Collapse chart' : 'Expand chart');
    expand.title = full ? 'Collapse chart' : 'Expand chart';
    expand.innerHTML = icon(full ? 'x' : 'expand');
    requestAnimationFrame(() => ch?.c.timeScale().fitContent());
  };
  expand.onclick = toggle;
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.key === 'Escape' &&
        host.classList.contains('expanded') &&
        !document.querySelector('dialog[open],:popover-open')
      )
        toggle();
    },
    { signal }
  );
  controls();
  void draw();
  timer = setInterval(() => {
    if (document.hidden || kind !== 'line' || range !== '1D') return;
    const view = ch?.c.timeScale().getVisibleLogicalRange();
    if (!view || view.to - view.from >= displayed.length - 2) void draw(true);
  }, 120000);
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer);
      request?.abort();
      end();
    },
    { once: true }
  );
  return (t) => {
    if (!series || !lastBar || t.p == null) return;
    if (tip.classList.contains('session-tip')) idleTip();
    if (kind === 'line') lastBar = { ...lastBar, value: t.p };
    else
      lastBar = {
        ...lastBar,
        close: t.p,
        high: Math.max(lastBar.high, t.p),
        low: Math.min(lastBar.low, t.p),
      };
    series.update(lastBar);
  };
}
