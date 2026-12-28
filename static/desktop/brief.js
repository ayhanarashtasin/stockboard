import { $, icon } from './core.js';
import { motion } from './markets/ui.js';

// The prompts can supply a function so answers reflect the active watchlist
// or holdings at the moment the visitor expands the brief.
export function marketBrief(host, picks, signal) {
  let slide = 0,
    closed = false;
  try {
    closed = sessionStorage.getItem('desktop-brief') === 'closed';
  } catch {}
  const box = document.createElement('aside');
  box.className = 'market-brief';
  box.setAttribute('aria-label', 'Market brief');
  box.hidden = closed;
  box.innerHTML = `<img class="brief-bull" src="/desktop/markets/bull.svg" width="44" height="34" alt="">
  <div class="brief-summary">
    <button class="brief-title">${icon('brief')}<span></span></button>
    <button data-prev aria-label="Previous brief">${icon('chev-right')}</button><small></small>
    <button data-next aria-label="Next brief">${icon('chev-right')}</button>
    <button class="read-brief" aria-expanded="false">See more ${icon('chev-down')}</button>
    <button class="dismiss" title="Dismiss" aria-label="Dismiss market brief">${icon('x')}</button>
  </div>
  <div class="brief-detail" hidden><p></p><a></a></div>`;
  host.append(box);
  const updateAnswer = () => {
    const answer = picks[slide][1];
    $('p', box).textContent = typeof answer === 'function' ? answer() : answer;
  };
  const display = () => {
    const [q, , href, text] = picks[slide];
    const title = $('.brief-title span', box);
    title.textContent = q;
    if (motion())
      title.animate(
        [
          { opacity: 0, translate: '0 5px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 240 }
      );
    $('small', box).textContent = `${slide + 1}/${picks.length}`;
    updateAnswer();
    $('a', box).href = href;
    $('a', box).textContent = text + ' →';
  };
  function expand(show) {
    if (show) updateAnswer();
    box.hidden = false;
    $('.brief-detail', box).hidden = !show;
    $('.read-brief', box).setAttribute('aria-expanded', String(show));
    $('.read-brief', box).innerHTML = (show ? 'See less' : 'See more') + icon('chev-down');
  }
  host.querySelectorAll('[data-pick]').forEach(
    (b) =>
      (b.onclick = () => {
        slide = +b.dataset.pick;
        display();
        expand(true);
      })
  );
  $('.read-brief', box).onclick = $('.brief-title', box).onclick = () =>
    expand($('.brief-detail', box).hidden);
  const step = (n) => {
    slide = (slide + n + picks.length) % picks.length;
    display();
  };
  $('[data-next]', box).onclick = () => step(1);
  $('[data-prev]', box).onclick = () => step(-1);
  $('.dismiss', box).onclick = () => {
    expand(false);
    box.hidden = true;
    try {
      sessionStorage.setItem('desktop-brief', 'closed');
    } catch {}
  };
  display();
  if (motion()) {
    const timer = setInterval(() => {
      if (
        !box.hidden &&
        !document.hidden &&
        !box.matches(':hover,:focus-within') &&
        $('.brief-detail', box).hidden &&
        !document.querySelector('dialog[open]')
      )
        step(1);
    }, 6000);
    signal.addEventListener('abort', () => clearInterval(timer), { once: true });
  }
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('.brief-detail', box).hidden) {
      expand(false);
      $('.read-brief', box).focus({ preventScroll: true });
    }
  });
  signal.addEventListener('abort', () => box.remove(), { once: true });
  return updateAnswer;
}
