// The optional "How to play" popup. It lives outside the game screen, in its own
// <dialog>, so the table can redraw underneath without closing or resetting it.
import { cardHTML, esc } from './ui.js';
import { TUTORIALS } from './tutorials.js';

const SIGNS = { '+': 'plus', '>': 'beats' };
const rowHTML = ({ cards, note }) => `<div class="tut-row">
  <div class="tut-cards">${cards.map((c) => (SIGNS[c] ? `<span class="tut-sign" role="img" aria-label="${SIGNS[c]}">${esc(c)}</span>` : cardHTML(c, { cls: 'xs-face' }))).join('')}</div>
  <span>${esc(note)}</span></div>`;

export function closeTutorial() {
  document.querySelector('dialog.tutorial')?.remove();
}

/** Open the popup for one game. `live` adds a reminder that a timed game keeps going. */
export function openTutorial(type, name, { live = false } = {}) {
  closeTutorial();
  const steps = TUTORIALS[type];
  const dlg = document.createElement('dialog');
  dlg.className = 'tutorial panel';
  dlg.setAttribute('aria-labelledby', 'tut-title');
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());

  let at = 0;
  const show = (i) => {
    at = Math.max(0, Math.min(steps.length - 1, i));
    const s = steps[at];
    const last = at === steps.length - 1;
    dlg.innerHTML = `
      <div class="tut-head"><span>How to play ${esc(name)}</span><button type="button" class="icon-btn" data-tut="close" aria-label="Close">✕</button></div>
      <div class="tut-body" tabindex="-1">
        <h2 id="tut-title">${esc(s.title)}</h2>
        ${live && at === 0 ? '<p class="tut-live">⏱ The game keeps going while you read, including your timer.</p>' : ''}
        ${s.body}
        ${s.rows ? `<div class="tut-rows">${s.rows.map(rowHTML).join('')}</div>` : ''}
        ${s.after ?? ''}
      </div>
      <div class="tut-foot">
        <button type="button" class="btn ghost" data-tut="back" ${at ? '' : 'disabled'}>Back</button>
        <span class="tut-count">${at + 1} of ${steps.length}</span>
        <button type="button" class="btn primary" data-tut="${last ? 'close' : 'next'}">${last ? 'Got it' : 'Next'}</button>
      </div>`;
    dlg.querySelector('.tut-foot .primary').focus({ preventScroll: true });
  };
  dlg.addEventListener('click', (e) => {
    const what = e.target === dlg ? 'close' : e.target.closest('[data-tut]')?.dataset.tut; // the dialog itself = the backdrop
    if (what === 'close') closeTutorial();
    else if (what === 'next') show(at + 1);
    else if (what === 'back') show(at - 1);
  });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') show(at + 1);
    if (e.key === 'ArrowLeft') show(at - 1);
  });
  dlg.showModal();
  show(0);
}
