import {createChart, BaselineSeries, AreaSeries, LineSeries, CandlestickSeries, HistogramSeries, LineStyle} from '../vendor/lightweight-charts.mjs';
import {isDark} from './app.js';
import {price} from './lib.js';

export {LineSeries, AreaSeries, HistogramSeries};

// Shift UTC epoch seconds so lightweight-charts displays viewer local time cleanly.
export const local = t => t - new Date(t * 1000).getTimezoneOffset() * 60;
export const rising = a => a.filter((p, i) => !i || p.time > a[i - 1].time);

const theme = () => {
  const d = isDark();
  return {
    layout: {background: {color: 'transparent'}, textColor: d ? '#a1a7bb' : '#58667e', fontFamily: 'Inter, -apple-system, sans-serif', fontSize: 11},
    grid: {vertLines: {visible: false}, horzLines: {color: d ? '#1f2536' : '#eff2f5'}},
    rightPriceScale: {borderVisible: false},
    timeScale: {borderColor: d ? '#1f2536' : '#eff2f5', rightOffset: 4},
    crosshair: {vertLine: {color: d ? '#3b445e' : '#cfd6e4', width: 1, style: LineStyle.Dashed}, horzLine: {color: d ? '#3b445e' : '#cfd6e4', width: 1, style: LineStyle.Dashed}},
  };
};

export function make(host, opts = {}, cur = 'USD') {
  const c = createChart(host, {
    autoSize: true,
    ...theme(),
    localization: {priceFormatter: v => price(v, cur)},
    timeScale: {...theme().timeScale, timeVisible: true, secondsVisible: false},
    handleScroll: {vertTouchDrag: false},
    ...opts,
  });
  const onTheme = () => c.applyOptions(theme());
  addEventListener('theme', onTheme);
  return {c, end() { removeEventListener('theme', onTheme); c.remove(); }};
}

export function volume(c, data) {
  const s = c.addSeries(HistogramSeries, {
    priceScaleId: 'vol', priceFormat: {type: 'volume'}, color: 'rgba(166,176,195,0.28)',
    lastValueVisible: false, priceLineVisible: false,
  });
  c.priceScale('vol').applyOptions({scaleMargins: {top: 0.84, bottom: 0}});
  s.setData(data);
}

export function shade(c, data, color) {
  if (!data.length) return;
  const s = c.addSeries(AreaSeries, {
    priceScaleId: 'bg', topColor: color, bottomColor: color, lineColor: 'transparent',
    crosshairMarkerVisible: false, lastValueVisible: false, priceLineVisible: false,
    autoscaleInfoProvider: () => ({priceRange: {minValue: 0, maxValue: 1}}),
  });
  c.priceScale('bg').applyOptions({scaleMargins: {top: 0, bottom: 0}, visible: false});
  s.setData(data);
}

export function baseline(c, data, base) {
  const s = c.addSeries(BaselineSeries, {
    baseValue: {type: 'price', price: base},
    topLineColor: '#16c784', topFillColor1: 'rgba(22,199,132,0.22)', topFillColor2: 'rgba(22,199,132,0.01)',
    bottomLineColor: '#ea3943', bottomFillColor1: 'rgba(234,57,67,0.01)', bottomFillColor2: 'rgba(234,57,67,0.22)',
    lineWidth: 2, priceLineVisible: true, lastValueVisible: true,
  });
  s.setData(data);
  s.createPriceLine({price: base, color: '#a6b0c3', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: ''});
  return s;
}

export function candle(c, data) {
  const s = c.addSeries(CandlestickSeries, {
    upColor: '#16c784', downColor: '#ea3943',
    wickUpColor: '#16c784', wickDownColor: '#ea3943',
    borderVisible: false,
  });
  s.setData(data);
  return s;
}
