import {
  createChart,
  BaselineSeries,
  AreaSeries,
  LineSeries,
  CandlestickSeries,
  HistogramSeries,
  LineStyle,
} from '../vendor/lightweight-charts.mjs';
import { isDark } from './header.js';
import { price } from './lib.js';
export { LineSeries };
// The library labels time in UTC, so intraday times are shifted to the viewer's clock.
export const local = (t) => t - new Date(t * 1000).getTimezoneOffset() * 60;
export const rising = (a) => a.filter((p, i) => !i || p.time > a[i - 1].time);
const theme = () => {
  const d = isDark();
  return {
    layout: {
      background: { color: 'transparent' },
      textColor: d ? '#a6b0c3' : '#7c89a2',
      fontFamily: 'Inter, sans-serif',
      fontSize: 11,
    },
    grid: {
      vertLines: { visible: false },
      horzLines: { style: LineStyle.Dotted, color: d ? '#293449' : '#e6eaf2' },
    },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderColor: d ? '#354058' : '#eff2f5' },
  };
};
export function make(host, opts = {}, cur = 'USD') {
  const c = createChart(host, {
    autoSize: true,
    ...theme(),
    localization: { priceFormatter: (v) => price(v, cur) },
    handleScroll: { vertTouchDrag: false },
    ...opts,
    timeScale: { ...theme().timeScale, timeVisible: true, secondsVisible: false, ...opts.timeScale },
  });
  const f = () => c.applyOptions(theme());
  addEventListener('theme', f);
  return {
    c,
    end() {
      removeEventListener('theme', f);
      c.remove();
    },
  };
}
export function volume(c, data) {
  const s = c.addSeries(HistogramSeries, {
    priceScaleId: 'vol',
    priceFormat: { type: 'volume' },
    color: '#a6b5ce66',
    lastValueVisible: false,
    priceLineVisible: false,
  });
  c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
  s.setData(data);
}
export function shade(c, data, color) {
  if (!data.length) return;
  const s = c.addSeries(AreaSeries, {
    priceScaleId: 'bg',
    topColor: color,
    bottomColor: color,
    lineColor: 'transparent',
    crosshairMarkerVisible: false,
    lastValueVisible: false,
    priceLineVisible: false,
    autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } }),
  });
  c.priceScale('bg').applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
  s.setData(data);
}
export function baseline(c, data, base) {
  const s = c.addSeries(BaselineSeries, {
    baseValue: { type: 'price', price: base },
    topLineColor: '#16c784',
    topFillColor1: '#16c78433',
    topFillColor2: '#16c78405',
    bottomLineColor: '#ea3943',
    bottomFillColor1: '#ea394305',
    bottomFillColor2: '#ea394333',
    lineWidth: 2,
    priceLineVisible: false,
  });
  s.setData(data);
  s.createPriceLine({
    price: base,
    color: '#8792ae',
    lineStyle: LineStyle.Dotted,
    lineWidth: 1,
    axisLabelVisible: false,
    title: '',
  });
  return s;
}
export function candle(c, data) {
  const s = c.addSeries(CandlestickSeries, {
    upColor: '#16c784',
    downColor: '#ea3943',
    wickUpColor: '#16c784',
    wickDownColor: '#ea3943',
    borderVisible: false,
  });
  s.setData(data);
  return s;
}

export const periods = ['1D', '7D', '1M', '3M', '1Y', 'All'];
// The feed returns a fixed bar count. Trim by elapsed calendar time so each
// period has the same meaning across exchanges with different trading hours.
export function rangeBars(data, range) {
  const bars = (data || []).filter((b) => Number.isFinite(b[0]) && Number.isFinite(b[4]));
  if (!bars.length || range === 'All') return bars;
  const start = new Date(bars.at(-1)[0] * 1000);
  if (range === '1D' || range === '7D') start.setUTCDate(start.getUTCDate() - (range === '1D' ? 1 : 7));
  else {
    const day = start.getUTCDate();
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - ({ '1M': 1, '3M': 3, '1Y': 12 }[range] || 1));
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(lastDay, day));
  }
  return bars.filter((b) => b[0] > start.getTime() / 1000);
}
