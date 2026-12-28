// Truco table: rendering and controls for both versions ('truco-ar', 'truco-br').
import { SIDE_COLORS, esc, cardHTML, backHTML, miniCard, cardText, isDoubleTap } from './ui.js';

export const isTruco = (v) => v.type === 'truco-ar' || v.type === 'truco-br';
const isBR = (v) => v.type === 'truco-br';

const names = (v, side) =>
  v.players.filter((p) => p.side === side).map((p) => (p.seat === v.you ? 'You' : esc(p.name))).join(' & ');
const mySide = (v) => (v.you === null ? null : v.players[v.you].side);
const manilhaText = (v) => `Manilhas: ${v.manilha}`;

// What each move is called on its button, with a plain-English hint.
function buttonText(v, action) {
  const no = isBR(v) ? 'Corro' : 'No quiero';
  const yes = isBR(v) ? 'Aceito' : 'Quiero';
  return {
    accept: [yes, `accept, for ${v.pending?.worth}`],
    decline: [no, v.pending?.kind === 'envido' ? 'refuse' : 'give up the hand'],
    truco: [v.nextBet, `raise to ${v.nextWorth}`],
    envido: ['Envido', '+2'],
    real: ['Real envido', '+3'],
    falta: ['Falta envido', 'all the leader needs'],
    'eleven-play': ['Play', 'hand is worth 3'],
    'eleven-give': ['Give up', 'they score 1'],
    flor: ['Flor', 'just compare'],
    contraflor: ['Contraflor', 'challenge them'],
    'contraflor-resto': ['Contraflor al resto', 'for the game'],
    'flor-accept': ['Con flor quiero', 'accept'],
    'flor-fold': ['Con flor me achico', 'concede'],
  }[action];
}

export function trucoStatus(v) {
  if (v.status === 'finished') return `${names(v, v.winner)} won the game`;
  if (v.phase === 'show' && v.result) {
    const { side, points } = v.result;
    if (side === null) return 'The hand is tied. Nobody scores.';
    return `<b>${names(v, side)}</b> won the hand · +${points}`;
  }
  if (v.yourTurn) {
    if (v.phase === 'eleven') return 'You’re at 11. Play this hand for 3, or give up 1?';
    if (v.phase === 'flor') return `You have a Flor worth <b>${v.florValue}</b>, and so do they. Your call?`;
    if (v.pending) return `<b>${esc(v.pending.label)}!</b> ${names(v, v.pending.side)} bet ${v.pending.worth}. Your answer?`;
    return v.trick.length ? 'Your turn: play a card' : 'Your lead: play any card';
  }
  if (v.trick.length === v.numPlayers) return 'Taking the trick…';
  if (v.blind) return 'Iron hand: every card is played blind';
  const waiting = v.players.filter((p) => p.isTurn).map((p) => esc(p.name));
  if (!waiting.length) return '';
  return v.pending ? `${esc(v.pending.label)}! Waiting for ${waiting.join(' or ')} to answer` : `Waiting for ${waiting.join(' or ')}`;
}

function seatHTML(v, p) {
  const color = SIDE_COLORS[p.side];
  const partner = v.you !== null && p.side === mySide(v);
  const team = v.teams ? `<span class="team">${partner ? 'Partner' : 'Opponent'}</span>` : '';
  const shown = partner && v.partnerHand;
  const cards = shown
    ? v.partnerHand.map((c) => cardHTML(c, { cls: 'sm' })).join('')
    : Array.from({ length: p.cardCount }, () => backHTML('xs')).join('');
  return `<div class="seat ${p.isTurn ? 'turn' : ''}" data-seat="${p.seat}" style="--c:${color}">
    <div class="seat-head"><span class="avatar">${esc(p.name[0].toUpperCase())}</span>
      <div class="seat-name"><b>${esc(p.name)}${p.bot ? ' <span class="bot-tag">BOT</span>' : ''}</b>${team}</div>
      ${v.dealer === p.seat ? '<span class="dealer" title="Dealer">D</span>' : ''}</div>
    <div class="seat-cards tr-seat-cards">${cards || '<span class="muted small">No cards</span>'}</div>
    <div class="seat-note">${shown ? 'You may look before answering' : p.isTurn ? 'Thinking…' : ''}</div></div>`;
}

function trickCards(v, G) {
  // Once the hand is over, keep its last trick on the table.
  const done = !v.trick.length && (v.phase === 'show' || v.status === 'finished');
  const cards = done ? v.tricks.at(-1)?.cards ?? [] : v.trick;
  const number = done ? v.tricks.length - 1 : v.tricks.length;
  if (!cards.length) return `<span class="muted small">${v.tricks.length ? 'Next trick' : 'No cards played yet'}</span>`;
  return cards.map((c) => {
    const p = v.players[c.seat];
    const key = `${v.handNo}:${number}:${c.seat}`;
    const fresh = !G.trSeen.has(key);
    G.trSeen.add(key);
    return `<div class="tr-played ${fresh ? 'enter' : ''}" data-from="${c.seat}" data-key="${c.card ?? ''}" style="--c:${SIDE_COLORS[p.side]}">
      ${c.faceDown ? backHTML('md') : cardHTML(c.card, { cls: 'md' })}<span>${p.seat === v.you ? 'You' : esc(p.name)}</span></div>`;
  }).join('');
}

const miniPlayed = (c) => (c.faceDown ? '<span class="mini tr-down" aria-label="Face-down card">?</span>' : miniCard(c.card));

function trickTrack(v) {
  return Array.from({ length: 3 }, (_, i) => {
    const t = v.tricks[i];
    const label = !t ? `Trick ${i + 1}` : t.side === null ? 'Tied' : names(v, t.side);
    return `<li class="${t ? 'done' : ''}" style="--c:${t && t.side !== null ? SIDE_COLORS[t.side] : 'var(--line-2)'}">
      <b>${label}</b><span>${t ? t.cards.map(miniPlayed).join('') : ''}</span></li>`;
  }).join('');
}

export function trucoTableHTML(v, G) {
  G.trSeen ??= new Set();
  const n = v.numPlayers;
  const order = v.you === null ? v.players.map((p) => p.seat) : Array.from({ length: n - 1 }, (_, i) => (v.you + 1 + i) % n);
  const vira = v.vira
    ? `<div class="slot">${cardHTML(v.vira, { cls: 'md' })}<span class="slot-label">${manilhaText(v)}</span></div>`
    : `<div class="slot">${backHTML('md')}<span class="slot-label">First to ${v.target}</span></div>`;
  return `
    <div class="opponents n${order.length}">${order.map((s) => seatHTML(v, v.players[s])).join('')}</div>
    <div class="felt">
      <div class="felt-row tr-row">
        ${vira}
        <div class="tr-trick">${trickCards(v, G)}</div>
        <div class="slot"><div class="count ${v.stake > 1 ? 'hot' : ''}"><span>${v.stake}</span><small>${v.stake === 1 ? 'point' : 'points'}</small></div>
          <span class="slot-label">Hand is worth</span></div>
      </div>
      <ol class="tr-track">${trickTrack(v)}</ol>
    </div>
    <div class="status ${v.yourTurn ? 'your-turn' : ''}">${trucoStatus(v)}</div>
    ${v.you !== null ? meHTML(v, G) : '<p class="muted center">You’re watching this game.</p>'}
    ${helpHTML(v, G)}`;
}

function meHTML(v, G) {
  const me = v.players[v.you];
  const canPlay = v.actions.includes('play') && !G.busy;
  const picked = canPlay ? G.selected[0] : null;
  const count = v.blind ? me.cardCount : v.hand.length;
  const at = (i) => `style="--i:${i};--n:${count}"`;
  const cards = v.blind
    ? Array.from({ length: count }, (_, i) => backHTML('hand-card', at(i))).join('')
    : v.hand.map((c, i) => cardHTML(c, {
      cls: `hand-card ${picked === c ? 'selected' : ''} ${canPlay ? 'interactive' : ''}`,
      attrs: `${at(i)} ${canPlay ? 'tabindex="0" role="button"' : ''}`,
    })).join('');
  const deal = G.trDealt !== v.handNo;
  G.trDealt = v.handNo;

  const off = G.busy ? 'disabled' : '';
  const button = (a) => {
    const [label, hint] = buttonText(v, a);
    const cls = ['accept', 'eleven-play', 'flor-accept'].includes(a) ? 'primary' : ['decline', 'eleven-give', 'flor-fold'].includes(a) ? 'danger-ghost' : '';
    return `<button class="btn ${cls} tr-btn" data-tr="${a}" ${off}><b>${esc(label)}</b><small>${esc(hint)}</small></button>`;
  };
  const bets = v.actions.filter((a) => a !== 'play' && a !== 'facedown').map(button).join('');
  const play = v.actions.includes('play') ? `<div class="actions">
      <button class="btn primary big" id="tr-play" ${picked ? '' : 'disabled'}>${picked ? `Play ${cardText(picked)}` : 'Tap a card to play'}</button>
      ${picked && v.actions.includes('facedown') ? '<button class="btn ghost" id="tr-down">Play it face down (can’t win)</button>' : ''}</div>` : '';
  const envido = v.envidoValue !== null && v.tricks.length === 0 && v.status === 'playing'
    ? `<span class="pts-pill">Your Envido: <b>${v.envidoValue}</b></span>` : '';
  return `<div class="me ${v.yourTurn ? 'turn' : ''}" style="--c:${SIDE_COLORS[me.side]}">
    <div class="me-head"><span class="avatar">${esc(me.name[0].toUpperCase())}</span><b>${esc(me.name)}</b>${envido}
      ${v.dealer === v.you ? '<span class="dealer" title="Dealer">D</span>' : ''}</div>
    <div class="hand ${deal ? 'deal' : ''}">${cards || '<span class="muted">No cards in hand</span>'}</div>
    ${play}${bets ? `<div class="tr-bets">${bets}</div>` : ''}
  </div>`;
}

function helpHTML(v, G) {
  const row = (label, cards) => `<li><span>${label}</span><span class="minis">${cards.map((c) => miniCard(c)).join('')}</span></li>`;
  const body = isBR(v)
    ? `<ul>${row('Manilhas, best first', ['C', 'H', 'S', 'D'].map((s) => (v.manilha ?? '7') + s))}
        <li><span>Then</span><b>3 · 2 · A · K · J · Q · 7 · 6 · 5 · 4</b></li></ul>
      <p>The turned card sets the manilhas: the four cards of the next rank up. The jack beats the queen, and suits only matter for manilhas.</p>
      <p>Stakes go 1 → 3 → 6 → 9 → 12. Refusing a raise gives the other side the last agreed stake. After a call, partners may look at each other’s cards before answering. First to 12 wins.</p>`
    : `<ul>${row('Top four, best first', ['AS', 'AC', '7S', '7D'])}
        <li><span>Then</span><b>3 · 2 · other aces · K · Q · J · other 7s · 6 · 5 · 4</b></li></ul>
      <p>Spanish suits: ♠ swords, ♣ batons, ♥ cups, ♦ coins. J, Q and K are the 10, 11 and 12.</p>
      <p>Envido: two cards of one suit score 20 plus their values (J, Q and K count 0). Bet it during the first trick, before you play a card. Ties go to whoever is earliest in turn order.${v.settings.flor ? ' Flor (three of one suit) is announced for you, scores 3, and cancels Envido.' : ''}</p>
      <p>Stakes go 1 → 2 → 3 → 4. Refusing a raise gives the other side the last agreed stake. First to 30 wins.</p>`;
  return `<details class="panel tr-help" ${G.trHelp ? 'open' : ''}><summary>Card ranking and rules</summary>
    ${body}<p>Win two of three tricks. You never have to follow suit. If a trick ties, the side that took the earlier of the other tricks wins the hand.</p></details>`;
}

export function bindTruco(v, G, act, rerender) {
  const root = document.getElementById('table');
  const help = root.querySelector('.tr-help');
  if (help) help.ontoggle = () => (G.trHelp = help.open);
  const move = (type, card) => act('act', { action: { type, card } });
  for (const b of root.querySelectorAll('[data-tr]')) b.onclick = () => move(b.dataset.tr);
  for (const el of root.querySelectorAll('.hand-card.interactive')) {
    const c = el.dataset.card;
    const toggle = () => {
      G.selected = G.selected[0] === c ? [] : [c];
      rerender();
    };
    el.onclick = () => (isDoubleTap(G, c) ? move('play', c) : toggle()); // double-tap plays at once
    el.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle();
    };
  }
  const play = root.querySelector('#tr-play');
  if (play) play.onclick = () => move('play', G.selected[0]);
  const down = root.querySelector('#tr-down');
  if (down) down.onclick = () => move('facedown', G.selected[0]);
}

export function trucoLastHTML(v) {
  const L = v.lastHand;
  const bonus = (label, r) => r && `<div class="show" style="--c:${SIDE_COLORS[r.side]}">
    <div class="show-head"><b>${label}: ${names(v, r.side)}</b><span class="show-total">+${r.points}</span></div>
    ${r.cards ? `<div class="show-cards">${r.cards.map((c) => cardHTML(c, { cls: 'xs-face' })).join('')}<span class="muted small">${r.value}</span></div>` : ''}</div>`;
  const { side, points, why } = L.result;
  return `<div class="last">
    <div class="last-head"><span>Hand ${L.handNo}${L.vira ? ' · turned card' : ''}</span>${L.vira ? miniCard(L.vira) : ''}</div>
    ${bonus('Flor', L.flor) || ''}${bonus('Envido', L.envido) || ''}
    <div class="show" style="--c:${side === null ? 'var(--line-2)' : SIDE_COLORS[side]}">
      <div class="show-head"><b>${side === null ? 'Hand not scored' : names(v, side)}</b><span class="show-total">${points ? `+${points}` : ''}</span></div>
      <p class="muted small">${side === null ? '' : `Won by ${esc(why)}`}</p>
      <ul class="tr-lines">${L.tricks.map((t, i) => `<li><span>${t.unfinished ? 'Unfinished' : `Trick ${i + 1}`}</span>
        <span class="minis">${t.cards.map(miniPlayed).join('')}</span><b>${t.unfinished ? '' : t.side === null ? 'Tied' : names(v, t.side)}</b></li>`).join('')}</ul>
    </div></div>`;
}

export const trucoOverHTML = (v) =>
  `<div class="final">${v.scores.map((s, i) => `<div style="--c:${SIDE_COLORS[i]}"><span>${names(v, i)}</span><b>${s}</b></div>`).join('')}</div>`;
