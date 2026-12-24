import {createChart, BaselineSeries, AreaSeries, LineSeries, CandlestickSeries, HistogramSeries, LineStyle} from '../vendor/lightweight-charts.mjs';
import {isDark} from './app.js';
import {price} from './lib.js';
export {LineSeries, AreaSeries, HistogramSeries};
// The library labels time in UTC, so intraday times are shifted to the viewer's clock.
export const local = t => t - new Date(t * 1000).getTimezoneOffset() * 60;
export const rising = a => a.filter((p, i) => !i || p.time > a[i - 1].time);
const theme = () => { const d = isDark(); return {layout: {background: {color: 'transparent'}, textColor: d ? '#b3a796' : '#695e50', fontFamily: 'Inter, sans-serif', fontSize: 11}, grid: {vertLines: {visible: false}, horzLines: {color: d ? '#352f28' : '#e0d7c5'}}, rightPriceScale: {borderVisible: false}, timeScale: {borderColor: d ? '#4a4238' : '#cbbfa8'}}; };
export function make(host, opts = {}, cur = 'USD') {
  const c = createChart(host, {autoSize: true, ...theme(), localization: {priceFormatter: v => price(v, cur)}, timeScale: {...theme().timeScale, timeVisible: true, secondsVisible: false}, handleScroll: {vertTouchDrag: false}, ...opts});
  const f = () => c.applyOptions(theme()); addEventListener('theme', f);
  return {c, end() { removeEventListener('theme', f); c.remove(); }};
}
export function volume(c, data) { const s = c.addSeries(HistogramSeries, {priceScaleId: 'vol', priceFormat: {type: 'volume'}, color: '#a89a8566', lastValueVisible: false, priceLineVisible: false}); c.priceScale('vol').applyOptions({scaleMargins: {top: .86, bottom: 0}}); s.setData(data); }
export function shade(c, data, color) { if (!data.length) return; const s = c.addSeries(AreaSeries, {priceScaleId: 'bg', topColor: color, bottomColor: color, lineColor: 'transparent', crosshairMarkerVisible: false, lastValueVisible: false, priceLineVisible: false, autoscaleInfoProvider: () => ({priceRange: {minValue: 0, maxValue: 1}})}); c.priceScale('bg').applyOptions({scaleMargins: {top: 0, bottom: 0}, visible: false}); s.setData(data); }
export function baseline(c, data, base) { const s = c.addSeries(BaselineSeries, {baseValue: {type: 'price', price: base}, topLineColor: '#1d8f80', topFillColor1: '#1d8f8033', topFillColor2: '#1d8f8005', bottomLineColor: '#c2552e', bottomFillColor1: '#c2552e05', bottomFillColor2: '#c2552e33', lineWidth: 2, priceLineVisible: false}); s.setData(data); s.createPriceLine({price: base, color: '#8d8171', lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false, title: ''}); return s; }
export function candle(c, data) { const s = c.addSeries(CandlestickSeries, {upColor: '#1d8f80', downColor: '#c2552e', wickUpColor: '#1d8f80', wickDownColor: '#c2552e', borderVisible: false}); s.setData(data); return s; }
