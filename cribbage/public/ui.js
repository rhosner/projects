// Rendering helpers: cards, the peg board, small utilities.

export const SIDE_COLORS = ['#f5b041', '#3dd6d0', '#f472b6', '#a78bfa'];
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_ORDER = 'A23456789TJQK';

// Suits drawn as shapes (not font characters, which differ by device), designed so
// clubs (three round lobes) and spades (one pointed blade) read apart even when tiny.
const SUIT_PATHS = {
  S: 'M50 4C66 22 94 40 94 63c0 15-11 24-23 24-9 0-16-4-19-11 1 9 5 16 14 22H34c9-6 13-13 14-22-3 7-10 11-19 11C17 87 6 78 6 63 6 40 34 22 50 4Z',
  H: 'M50 92C24 72 5 55 5 33 5 18 16 8 29 8c10 0 17 6 21 14 4-8 11-14 21-14 13 0 24 10 24 25 0 22-19 39-45 59Z',
  D: 'M50 3 87 50 50 97 13 50Z',
  C: 'M50 4a21 21 0 0 1 17 33.5A21 21 0 1 1 55 75c2 9 6 15 13 21H32c7-6 11-12 13-21a21 21 0 1 1-12-37.5A21 21 0 0 1 50 4Z',
};
export const suitSVG = (s) =>
  `<svg class="suit" viewBox="0 0 100 100" aria-hidden="true"><path d="${SUIT_PATHS[s]}"/></svg>`;

// Display preference: four-colour suits (clubs green, diamonds blue), off by default.
const DISPLAY_KEY = 'cribbage.display';
let display = { fourColor: false, theme: 'green' };
try {
  display = { ...display, ...JSON.parse(localStorage.getItem(DISPLAY_KEY) || '{}') };
} catch { /* defaults */ }

// Colour schemes: [id, name, felt centre, felt edge, accent, page colour (for the phone's status bar)].
export const THEMES = [
  ['green', 'Green', '#1c7c52', '#0d4631', '#3ee0a1', '#07110d'],
  ['casino', 'Casino', '#1d7a4f', '#0e452f', '#e3b55b', '#0c0c08'],
  ['burgundy', 'Burgundy', '#8a2433', '#52121d', '#e9c46a', '#100809'],
  ['navy', 'Navy', '#245b8f', '#133658', '#f2a65a', '#070b12'],
  ['midnight', 'Midnight', '#3a4046', '#212529', '#ff6b5a', '#0a0a0b'],
  ['purple', 'Purple', '#4f2d7f', '#2f1a4d', '#5ee6c4', '#0b0810'],
];
function applyDisplay() {
  const root = document.documentElement;
  root.classList.toggle('four-color', display.fourColor);
  const theme = THEMES.find((t) => t[0] === display.theme) ?? THEMES[0];
  if (theme[0] === 'green') delete root.dataset.theme;
  else root.dataset.theme = theme[0];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme[5]);
}
applyDisplay();

/** The colour scheme swatches; clicking one is handled by bindThemePick. */
export function themePickHTML() {
  return `<div class="theme-pick" role="radiogroup" aria-label="Colour scheme"><span>Table colours</span>${THEMES.map(([id, name, f1, f2, a]) =>
    `<button type="button" class="theme-swatch" role="radio" data-theme-pick="${id}" aria-checked="${display.theme === id}" style="--f1:${f1};--f2:${f2};--a:${a}"><i></i>${name}</button>`).join('')}</div>`;
}
export function bindThemePick(root) {
  for (const b of root.querySelectorAll('[data-theme-pick]')) {
    b.onclick = () => {
      setDisplayPref('theme', b.dataset.themePick);
      for (const x of root.querySelectorAll('[data-theme-pick]')) x.setAttribute('aria-checked', String(x === b));
    };
  }
}
export const displayPrefs = () => ({ ...display });
export function setDisplayPref(key, on) {
  display[key] = on;
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(display));
  } catch { /* fine */ }
  applyDisplay();
  // Swap the printed faces already on screen (clubs and diamonds change).
  for (const el of document.querySelectorAll('.card.real[data-card]')) {
    const img = el.querySelector('.face-art');
    if (img) img.src = faceURL(el.dataset.card);
  }
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const rankLabel = (c) => (c[0] === 'T' ? '10' : c[0]);
// Wizard's extra cards: Wizards are 'Z1'-'Z4', Jesters 'N1'-'N4'.
const SPECIAL = { Z: { name: 'Wizard', idx: 'W', cls: 'wizard' }, N: { name: 'Jester', idx: 'Je', cls: 'jester' } };
export const cardText = (c) => SPECIAL[c[0]]?.name ?? `${rankLabel(c)}${SYM[c[1]]}`;
const SPECIAL_ART = {
  // A pointed hat with a star, and a three-pointed jester's cap with bells.
  Z: '<path d="M50 6 80 78H20Z"/><path d="M12 80h76v9H12z"/><path class="star" d="m50 34 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z"/>',
  N: '<path d="M14 72c4-24 14-40 26-46-4 14-2 28 10 40 12-12 14-26 10-40 12 6 22 22 26 46Z"/><path d="M14 74h72v10H14z"/><circle cx="40" cy="24" r="6"/><circle cx="60" cy="24" r="6"/><circle cx="10" cy="68" r="6"/><circle cx="90" cy="68" r="6"/>',
};
function specialCardHTML(c, { cls, attrs, inner }) {
  const sp = SPECIAL[c[0]];
  const art = `<svg class="sp-art" viewBox="0 0 100 100" aria-hidden="true">${SPECIAL_ART[c[0]]}</svg>`;
  return `<div class="card special ${sp.cls} ${cls}" data-card="${c}" ${attrs} aria-label="${sp.name}">
    <span class="idx tl"><b>${sp.idx}</b></span><span class="sp-center">${art}<small>${sp.name}</small></span><span class="idx br"><b>${sp.idx}</b></span>${inner}</div>`;
}
export const isRed = (c) => c[1] === 'H' || c[1] === 'D';
export const cardValue = (c) => Math.min(RANK_ORDER.indexOf(c[0]) + 1, 10);
export const sortCards = (cards) =>
  [...cards].sort((a, b) => RANK_ORDER.indexOf(a[0]) - RANK_ORDER.indexOf(b[0]) || 'SHDC'.indexOf(a[1]) - 'SHDC'.indexOf(b[1]));


// Printed card faces (public/cards, Chris Aguilar's Vectorized Playing Cards, LGPL-3.0). The demo build points this elsewhere.
const CARD_BASE = globalThis.CRIB_CARDS ?? '/cards/';
export const faceURL = (c) => `${CARD_BASE}${display.fourColor && (c[1] === 'C' || c[1] === 'D') ? '4c/' : ''}${c}.svg`;

/** Fetch every face in the background, so cards never pop in blank mid-game. */
export function preloadFaces() {
  const go = () => {
    for (const s of 'SHDC') for (const r of RANK_ORDER) new Image().src = faceURL(r + s);
    new Image().src = `${CARD_BASE}back.svg`;
  };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}

export function cardHTML(c, { cls = '', attrs = '', inner = '' } = {}) {
  if (SPECIAL[c[0]]) return specialCardHTML(c, { cls, attrs, inner });
  const r = rankLabel(c);
  const s = suitSVG(c[1]);
  // The corner index is drawn as well: tiny cards (xs-face) show only that.
  return `<div class="card real ${isRed(c) ? 'red' : 'black'} suit-${c[1]} ${cls}" data-card="${c}" ${attrs} aria-label="${esc(cardText(c))}">
    <img class="face-art" src="${faceURL(c)}" alt="" draggable="false"><span class="idx tl"><b>${r}</b><span>${s}</span></span>${inner}</div>`;
}

/**
 * Our own double-tap: the same card tapped twice within 400ms. The browser's
 * dblclick is unreliable on phones (and its double-tap gesture is turned off so
 * quick taps on two cards both count). State lives on `G`, so it survives the
 * hand being redrawn between taps.
 */
export function isDoubleTap(G, key) {
  const now = performance.now();
  const hit = G.lastTap?.key === key && now - G.lastTap.t < 400;
  G.lastTap = hit ? null : { key, t: now };
  return hit;
}

export const backHTML = (cls = '', attrs = '') => `<div class="card back ${cls}" ${attrs} aria-hidden="true"><span></span></div>`;

export const miniCard = (c, attrs = '') => SPECIAL[c[0]]
  ? `<span class="mini special ${SPECIAL[c[0]].cls}" ${attrs} aria-label="${SPECIAL[c[0]].name}">${SPECIAL[c[0]].idx}</span>`
  : `<span class="mini ${isRed(c) ? 'red' : ''} suit-${c[1]}" ${attrs} aria-label="${esc(cardText(c))}">${rankLabel(c)}${suitSVG(c[1])}</span>`;

export function miniCards(cards) {
  return cards.map((c) => miniCard(c)).join('');
}

export function timeAgo(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}


// ---------------------------------------------------------------------------
// Peg board: one lane per side. Holes run in serpentine rows (2 rows of 60 on
// wide screens, 4 rows of 30 on phones) and finish next to where they started,
// like a real board. The SVG persists across renders so pegs glide.
// ---------------------------------------------------------------------------
const PAD_L = 50;
const ROW_GAP = 17;
const LANE_PAD = 24;
const TOP = 16;

function geometry(rows) {
  const perRow = 120 / rows;
  const dx = rows === 2 ? 14.6 : 15;
  const gap = rows === 2 ? 9 : 8;
  const laneH = (rows - 1) * ROW_GAP + LANE_PAD;
  const width = PAD_L + (perRow - 1) * dx + (perRow / 5 - 1) * gap + 22;
  const holeXY = (score, lane) => {
    const y0 = TOP + lane * (laneH + 8) + 6;
    if (score <= 0) return [PAD_L - 24, y0];
    if (score >= 121) return [PAD_L - 24, y0 + (rows - 1) * ROW_GAP];
    const row = Math.floor((score - 1) / perRow);
    const pos = (score - 1) % perRow;
    const idx = row % 2 === 0 ? pos : perRow - 1 - pos;
    return [PAD_L + idx * dx + Math.floor(idx / 5) * gap, y0 + row * ROW_GAP];
  };
  return { rows, perRow, laneH, width, holeXY };
}

export function boardRowsFor(el, vertical = false) {
  if (vertical) return 2; // standing up beside the table: 2 columns of 60 per player, start and finish at the bottom
  // An empty board is hidden and measures 0, so the first draw goes by the window instead.
  return (el.clientWidth || window.innerWidth) < 640 ? 4 : 2;
}

/**
 * Draw the board. Lying down (phones), lanes are stacked rows read left to right.
 * Standing up (`vertical`), the same layout is turned so pegs start at the bottom
 * and climb, lanes side by side, with the scores above.
 */
export function mountBoard(el, sides, rows = 2, vertical = false) {
  const g0 = geometry(rows);
  const h = TOP + sides * (g0.laneH + 8) + 4;
  const W = g0.width;
  // Turning: board x becomes height (from the bottom), board y becomes across.
  const tf = vertical ? (x, y) => [y, W - x] : (x, y) => [x, y];
  const g = { ...g0, holeXY: (s, l) => tf(...g0.holeXY(s, l)) };
  const rect = (x, y, w, hh) => (vertical ? { x: y, y: W - x - w, w: hh, h: w } : { x, y, w, h: hh });
  let svg = '';
  for (let lane = 0; lane < sides; lane++) {
    const [, y] = g0.holeXY(1, lane);
    const r = rect(PAD_L - 38, y - 11, W - PAD_L + 30, (rows - 1) * ROW_GAP + 22);
    svg += `<rect class="lane" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="12" style="--c:${SIDE_COLORS[lane]}"/>`;
    for (let s = 1; s <= 120; s++) {
      const [x, yy] = g.holeXY(s, lane);
      svg += `<circle class="hole${s % 5 === 0 ? ' fifth' : ''}" cx="${x}" cy="${yy}" r="2.4"/>`;
    }
    const [sx, sy] = g.holeXY(0, lane);
    const [fx, fy] = g.holeXY(121, lane);
    svg += `<circle class="hole start" cx="${sx}" cy="${sy}" r="2.6"/><circle class="hole finish" cx="${fx}" cy="${fy}" r="3.6" style="--c:${SIDE_COLORS[lane]}"/>`;
  }
  // Skunk lines: a loser who hasn't passed 90 is skunked, one who hasn't passed 60 is
  // double-skunked. Each line sits between the two holes it separates; where that
  // falls on a turn at the end of a row, it becomes a short bar across the bend.
  for (let lane = 0; lane < sides; lane++) {
    for (const [a, cls] of [[90, 'skunk'], [60, 'skunk dbl']]) {
      const [x1, y1] = g0.holeXY(a, lane);
      const [x2, y2] = g0.holeXY(a + 1, lane);
      const l0 = y1 === y2
        ? { x1: (x1 + x2) / 2, x2: (x1 + x2) / 2, y1: y1 - 7, y2: y1 + 7 }
        : { x1: x1 - 7, x2: x1 + 7, y1: (y1 + y2) / 2, y2: (y1 + y2) / 2 };
      const [ax, ay] = tf(l0.x1, l0.y1);
      const [bx, by] = tf(l0.x2, l0.y2);
      const line = { x1: ax, y1: ay, x2: bx, y2: by };
      svg += `<line class="${cls}" x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}"><title>${a === 90 ? 'Skunk line (91)' : 'Double skunk line (61)'}</title></line>`;
    }
  }
  // Mile markers along the top edge of the first lane's rows.
  for (let m = 15; m <= 120; m += 15) {
    const row = Math.floor((m - 1) / g.perRow);
    if (row !== 0) continue;
    const [mx, my] = tf(g0.holeXY(m, 0)[0], TOP - 5);
    svg += `<text class="mark" x="${vertical ? mx - 2 : mx}" y="${vertical ? my + 3 : my}">${m}</text>`;
  }
  for (let lane = 0; lane < sides; lane++) {
    svg += `<g class="peg back" data-lane="${lane}" data-p="back" style="--c:${SIDE_COLORS[lane]}"><circle class="body" r="4.4"/><circle class="shine" r="4.4"/></g>`;
    svg += `<g class="peg front" data-lane="${lane}" data-p="front" style="--c:${SIDE_COLORS[lane]}"><circle class="glow" r="9"/><circle class="body" r="5.2"/><circle class="shine" r="5.2"/></g>`;
  }
  // Drilled holes darken toward the bottom; peg heads are rounded and catch the lamp.
  const defs = `<defs>
    <radialGradient id="hole-shade" cx="50%" cy="38%" r="60%"><stop offset="0" stop-color="#050201"/><stop offset=".7" stop-color="#140904"/><stop offset="1" stop-color="#3a2210"/></radialGradient>
    <radialGradient id="peg-shine" cx="36%" cy="30%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".18"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>
  </defs>`;
  // Scores sit beside their lanes (above them when standing up): flex weights in board units line each tag up with its lane.
  const tags = Array.from({ length: sides }, (_, lane) => `<div class="bscore" data-lane="${lane}" style="flex-grow:${g0.laneH + 8};--c:${SIDE_COLORS[lane]}"></div>`).join('');
  const vb = vertical ? `0 0 ${h} ${W}` : `0 0 ${W} ${h}`;
  el.classList.toggle('vertical', vertical);
  el.innerHTML = `<div class="board-row"><div class="board-scores"><i style="flex-grow:${TOP - 5}"></i>${tags}<i style="flex-grow:9"></i></div>
    <svg viewBox="${vb}" class="board-svg" role="img" aria-label="Cribbage board">${defs}${svg}</svg></div>
    <div class="board-legend"><span><i class="sk"></i>${vertical ? 'Skunk 91' : 'Skunk: under 91'}</span><span><i class="sk dbl"></i>${vertical ? 'Double 61' : 'Double: under 61'}</span></div>`;
  el._raw = g0.holeXY;
  el._tf = tf;
  el._aspect = vertical ? h / W : W / h;
}

/** Name, score and last gain for each lane, beside the lane. `names[lane]`; `mine`/`winner` are lane numbers or null. */
export function updateBoardScores(el, { names, scores, prevScores, mine = null, winner = null, showDelta = true }) {
  for (const tag of el.querySelectorAll('.bscore')) {
    const lane = Number(tag.dataset.lane);
    const delta = scores[lane] - prevScores[lane];
    tag.className = `bscore${lane === mine ? ' mine' : ''}${lane === winner ? ' winner' : ''}`;
    tag.innerHTML = `<span class="bname">${esc(names[lane])}</span><span class="bval">${scores[lane]}${showDelta && delta > 0 ? `<small>+${delta}</small>` : ''}</span>`;
  }
}

export function updateBoard(el, scores, prevScores) {
  for (const peg of el.querySelectorAll('.peg')) {
    const lane = Number(peg.dataset.lane);
    const front = peg.dataset.p === 'front';
    const score = front ? scores[lane] : prevScores[lane] === scores[lane] ? 0 : prevScores[lane];
    let [x, y] = el._raw(score, lane);
    if (score === 0 && !front) x -= 11; // both pegs wait side by side at the start
    [x, y] = el._tf(x, y);
    peg.style.transform = `translate(${x}px, ${y}px)`;
  }
  const labels = el.querySelectorAll('.peg.front');
  labels.forEach((p) => p.setAttribute('aria-label', `Score ${scores[Number(p.dataset.lane)]}`));
}
