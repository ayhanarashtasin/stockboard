// Swipe a stock row left to add it to the watchlist in use, or to take it off.
// Each row is a small sideways scroller: the browser follows the finger, keeps a swipe apart from
// normal scrolling, and slides the row back. This file only decides what letting go does.
import {$$, esc, icon, watchlists} from './lib.js';

const PULL = 72; // px a row must be pulled before letting go counts. Same width as the label in style.css.
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let held = null, from = 0; // the row under the finger or mouse, and how far out it was when touched
let last = null;           // the row let go last; it may still be sliding back

export const swipeRow = (r, link) => `<div class="swipe" tabindex="-1" data-tv="${esc(r.tv)}" data-sym="${esc(r.sym)}">${link}<span class="swipe-act" aria-hidden="true">${icon('star')}</span></div>`;

const far = () => held.scrollLeft - from >= PULL;

function hold(row) {
  held = row; from = row.scrollLeft;
  row.classList.remove('armed', 'done', 'drag');
  row.classList.toggle('on', watchlists.has(row.dataset.tv));
}

function letGo(counts) {
  const row = last = held, yes = counts && far(), was = row.classList.contains('on');
  held = null;
  row.classList.toggle('armed', yes);
  if (yes) row.classList.toggle('done', watchlists.toggle(row.dataset.tv, row.dataset.sym) !== was);
}

document.addEventListener('touchstart', e => {
  if (held) letGo(false); // a second finger is not a swipe
  const row = e.touches.length === 1 && e.target.closest('.swipe');
  if (!row) return;
  hold(row);
  // Listen on the touched element itself: a live price can replace it mid-swipe, and its events then stop reaching the page.
  const off = new AbortController(), opt = {signal: off.signal};
  const end = ev => { off.abort(); if (held === row) letGo(ev.type === 'touchend'); };
  e.target.addEventListener('touchend', end, opt);
  e.target.addEventListener('touchcancel', end, opt);
}, {passive: true});
document.addEventListener('scroll', e => { if (held && e.target === held) held.classList.toggle('armed', far()); }, {capture: true, passive: true});

// A mouse cannot scroll a row sideways, so in a narrow window on a computer the row is moved by hand.
const noClick = e => e.preventDefault();
document.addEventListener('pointerdown', e => {
  const row = e.pointerType === 'mouse' && !e.button && e.target.closest('.swipe');
  if (!row) return;
  const off = new AbortController(), on = (type, fn) => row.addEventListener(type, fn, {signal: off.signal});
  const end = counts => {
    off.abort();
    if (held !== row) return;
    letGo(counts);
    row.scrollTo({left: 0, behavior: calm.matches ? 'instant' : 'smooth'});
    addEventListener('click', noClick, {capture: true, once: true}); // letting go must not open the stock
    setTimeout(() => removeEventListener('click', noClick, true));
  };
  on('dragstart', ev => ev.preventDefault());
  on('pointermove', ev => {
    if (!ev.buttons) return off.abort();
    const x = e.clientX - ev.clientX - 8; // the first 8 px still count as a click
    if (held !== row) {
      if (x < 0) return;
      hold(row); row.classList.add('drag'); row.setPointerCapture(ev.pointerId);
    }
    row.scrollLeft = from + x;
  });
  on('pointerup', () => end(true));
  on('pointercancel', () => end(false));
});

// Redrawing a list cuts off a row that is held or still sliding back, so wait for it, two seconds at most.
export async function settled() {
  const end = performance.now() + 2000;
  while ((held || last?.scrollLeft >= 1) && performance.now() < end) await new Promise(requestAnimationFrame);
}

// For a list of saved stocks only: once a row that was taken off has slid back, close the gap it leaves.
export async function closeRemoved(host) {
  await settled();
  await Promise.all($$('.swipe.on.done', host).map(row => row.animate(
    {height: [row.offsetHeight + 'px', '0px'], opacity: [1, 0]},
    {duration: calm.matches ? 0 : 180, easing: 'ease-out', fill: 'forwards'},
  ).finished));
  await settled();
}
