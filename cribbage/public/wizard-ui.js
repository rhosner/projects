// Wizard table: rendering and controls, used by app.js when type is 'wizard'.
import { esc, cardHTML, backHTML, miniCard, cardText, suitSVG, isDoubleTap } from './ui.js';
import { seatColor, ordinal } from './holdem-ui.js';

const SUIT_NAMES = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
const isWizard = (c) => c[0] === 'Z';
const isJester = (c) => c[0] === 'N';
const isSpecial = (c) => isWizard(c) || isJester(c);
const rankOf = (c) => '23456789TJQKA'.indexOf(c[0]);

// Same rules as src/wizard.js, for the "would this win?" hints.
function leadSuit(cards) {
  for (const c of cards) {
    if (isWizard(c)) return null;
    if (!isJester(c)) return c[1];
  }
  return null;
}
function trickWinner(cards, trump) {
  const w = cards.findIndex(isWizard);
  if (w !== -1) return w;
  const best = (suit) => {
    let at = -1;
    cards.forEach((c, i) => {
      if (!isSpecial(c) && c[1] === suit && (at === -1 || rankOf(c) > rankOf(cards[at]))) at = i;
    });
    return at;
  };
  const t = trump ? best(trump) : -1;
  if (t !== -1) return t;
  const lead = leadSuit(cards);
  return lead ? best(lead) : 0;
}

const nameOf = (v, s) => (s === v.you ? 'You' : esc(v.players[s].name));
const trumpChip = (s) => (s ? `<span class="suit-chip suit-${s}">${suitSVG(s)}</span>` : '');

function bidLine(p) {
  if (p.bid === null) return '<span class="wz-bid none">No bid yet</span>';
  const done = p.won === p.bid;
  const over = p.won > p.bid;
  return `<span class="wz-bid ${over ? 'over' : done ? 'done' : ''}">Bid <b>${p.bid}</b> · Won <b>${p.won}</b></span>`;
}

export function wizardStatus(v) {
  if (v.status === 'finished') {
    const names = v.winners.map((s) => nameOf(v, s)).join(' & ');
    return `${names} ${v.winners.length > 1 ? 'share the win' : v.winners[0] === v.you ? 'win' : 'wins'} with ${v.players[v.winner].score} points`;
  }
  if (v.phase === 'roundover' && v.lastRound) {
    const lr = v.lastRound;
    if (v.you === null) return `Round ${lr.round} scored. Next round…`;
    const d = lr.deltas[v.you];
    return d > 0 ? `<b>You made your bid!</b> +${d}. Next round…` : `You bid ${lr.bids[v.you]} and won ${lr.won[v.you]}: −${-d}. Next round…`;
  }
  if (v.phase === 'trick') return `${nameOf(v, v.leading)} ${v.leading === v.you ? 'take' : 'takes'} the trick`;
  if (v.yourTurn) {
    if (v.phase === 'trump') return 'A Wizard was turned up. <b>You pick trump.</b>';
    if (v.phase === 'bid') return `How many tricks will you take? (0 to ${v.handNo})`;
    if (!v.trick.length) return 'Your lead: play any card';
    return v.leadSuit ? `Follow ${SUIT_NAMES[v.leadSuit].toLowerCase()} if you can, or play a Wizard or Jester` : 'Play any card';
  }
  const t = v.players[v.turn];
  if (!t) return '';
  return v.phase === 'trump' ? `${esc(t.name)} is picking trump` : v.phase === 'bid' ? `Waiting for ${esc(t.name)} to bid` : `Waiting for ${esc(t.name)}`;
}

// After a round, each player's gain or loss pops up beside their score, like cribbage's "+3" bubbles.
let poppedRound = null;
function gainBubble(v, seat) {
  const lr = v.phase === 'roundover' ? v.lastRound : null;
  if (!lr || lr.deltas?.[seat] == null) return '';
  const d = lr.deltas[seat];
  const fresh = poppedRound !== lr.round;
  return `<span class="wz-gain ${d > 0 ? 'up' : 'down'} ${fresh ? 'pop' : ''}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>`;
}
export function markGainsShown(v) {
  if (v.phase === 'roundover' && v.lastRound) poppedRound = v.lastRound.round;
}

function seatHTML(v, p) {
  const c = seatColor(p.seat);
  const tags = [];
  if (v.dealer === p.seat) tags.push('<span class="dealer" title="Dealer">D</span>');
  if (v.status === 'finished') tags.push(`<span class="blind-tag">${ordinal(p.place)}</span>`);
  return `<div class="seat pk-seat ${p.isTurn ? 'turn' : ''} ${v.winners?.includes(p.seat) ? 'winner' : ''}" data-seat="${p.seat}" style="--c:${c}">
    <div class="seat-head"><span class="avatar" style="--c:${c}">${esc(p.name[0].toUpperCase())}</span>
      <div class="seat-name"><b>${esc(p.name)}${p.bot ? ' <span class="bot-tag">BOT</span>' : ''}</b><span class="wz-score">${p.score} pts${gainBubble(v, p.seat)}</span></div>
      <div class="pk-tags">${tags.join('')}</div></div>
    <div class="pk-cards">${Array.from({ length: Math.min(p.cardCount, 5) }, () => backHTML('xs')).join('')}${p.cardCount > 5 ? `<span class="muted small wz-count">${p.cardCount} cards</span>` : ''}</div>
    <div class="seat-note">${v.status === 'playing' ? bidLine(p) : ''}</div>
  </div>`;
}

function trumpSlot(v) {
  if (v.status === 'lobby') return '';
  const label = v.trump ? `Trump: ${SUIT_NAMES[v.trump]}` : v.phase === 'trump' ? 'Dealer picks trump' : 'No trump';
  const card = v.trumpCard ? cardHTML(v.trumpCard, { cls: 'md' }) : '<div class="card placeholder md"></div>';
  return `<div class="slot wz-trump">${card}<span class="slot-label">${trumpChip(v.trump)} ${label}</span></div>`;
}

function trickHTML(v, G) {
  // Between rounds, keep the round's last trick on the table.
  const showing = v.trick.length ? v.trick : v.phase === 'roundover' || v.status === 'finished' ? v.lastTrick?.cards ?? [] : [];
  const winner = v.trick.length ? v.leading : v.lastTrick?.winner;
  if (!showing.length) return `<span class="muted small">${v.phase === 'bid' || v.phase === 'trump' ? 'Bidding…' : v.yourTurn ? 'Your lead' : 'Next trick'}</span>`;
  return showing.map((t) => {
    const key = `${v.handNo}:${v.trickNo}:${t.seat}:${t.card}`;
    const fresh = !G.wzSeen.has(key);
    G.wzSeen.add(key);
    return `<div class="tr-played ${fresh ? 'enter' : ''} ${t.seat === winner ? 'wz-leading' : ''}" data-from="${t.seat}" data-key="${t.card}" style="--c:${seatColor(t.seat)}">
      ${cardHTML(t.card, { cls: 'md' })}<span>${nameOf(v, t.seat)}</span></div>`;
  }).join('');
}

export function wizardTableHTML(v, G) {
  G.wzSeen ??= new Set();
  const n = v.numPlayers;
  const order = v.you === null ? v.players.map((p) => p.seat) : Array.from({ length: n - 1 }, (_, i) => (v.you + 1 + i) % n);
  const bids = v.players.filter((p) => p.bid !== null);
  const total = bids.reduce((t, p) => t + p.bid, 0);
  const tally = v.status === 'playing' && bids.length
    ? `<div class="slot"><div class="count ${bids.length === n && total !== v.handNo ? 'hot' : ''}"><span>${total}</span><small>of ${v.handNo}</small></div>
        <span class="slot-label">${bids.length === n ? (total > v.handNo ? 'Overbid' : total < v.handNo ? 'Underbid' : 'Bids even') : 'Bids so far'}</span></div>`
    : `<div class="slot"><div class="count"><span>${v.handNo || '–'}</span><small>of ${v.totalRounds}</small></div><span class="slot-label">Round</span></div>`;
  return `
    <div class="opponents pk-opponents">${order.map((s) => seatHTML(v, v.players[s])).join('')}</div>
    <div class="felt">
      <div class="felt-row tr-row">
        ${trumpSlot(v)}
        <div class="tr-trick">${trickHTML(v, G)}</div>
        ${tally}
      </div>
    </div>
    <div class="status ${v.yourTurn ? 'your-turn' : ''}">${wizardStatus(v)}</div>
    ${v.you !== null ? meHTML(v, G) : '<p class="muted center">You’re watching this game.</p>'}`;
}

function meHTML(v, G) {
  const me = v.players[v.you];
  const c = seatColor(v.you);
  const playing = v.yourTurn && v.phase === 'play' && !G.busy;
  if (!playing || !v.legal.includes(G.wzSelected)) G.wzSelected = null;
  const trickCards = v.trick.map((t) => t.card);
  const cards = v.hand.map((card, i) => {
    const legal = playing && v.legal.includes(card);
    let peek = '';
    if (legal && trickCards.length) {
      const wins = trickWinner([...trickCards, card], v.trump) === trickCards.length;
      peek = `<span class="peek ${wins ? '' : 'too-high'}">${wins ? 'Takes it' : 'Loses'}</span>`;
    }
    return cardHTML(card, {
      cls: `hand-card ${legal ? 'interactive' : ''} ${playing && !legal ? 'illegal' : ''} ${G.wzSelected === card ? 'selected' : ''}`,
      attrs: `style="--i:${i};--n:${v.hand.length}" ${legal ? 'tabindex="0" role="button"' : ''}`,
      inner: peek,
    });
  }).join('');
  const deal = G.wzDealt !== v.handNo;
  G.wzDealt = v.handNo;

  let actions = '';
  if (v.yourTurn && v.phase === 'trump') {
    actions = `<div class="wz-suits">${'SHDC'.split('').map((s) => `<button class="btn big wz-suit suit-${s}" data-wz-trump="${s}" ${G.busy ? 'disabled' : ''}>${suitSVG(s)}<span>${SUIT_NAMES[s]}</span></button>`).join('')}</div>`;
  } else if (v.yourTurn && v.phase === 'bid') {
    const no = v.forbiddenBid;
    actions = `<div class="wz-bids" role="group" aria-label="Your bid">${Array.from({ length: v.handNo + 1 }, (_, b) => `<button class="btn ${b === no ? 'wz-no' : ''}" data-wz-bid="${b}" ${b === no || G.busy ? 'disabled' : ''}>${b}</button>`).join('')}</div>
      ${no !== null ? `<small class="hint center">Bids can’t add up to ${v.handNo}, so you can’t bid ${no}.</small>` : ''}`;
  } else if (playing) {
    actions = `<div class="actions"><button class="btn primary big" id="wz-play" ${G.wzSelected ? '' : 'disabled'}>${G.wzSelected ? `Play ${cardText(G.wzSelected)}` : 'Tap a card to play'}</button><small class="hint">Double-tap to play instantly</small></div>`;
  }
  const pill = me.bid !== null && v.status === 'playing'
    ? `<span class="pts-pill">Bid <b>${me.bid}</b> · Won <b>${me.won}</b>${me.won < me.bid ? ` · need ${me.bid - me.won}` : me.won > me.bid ? ' · over' : ' · on target'}</span>`
    : '';
  return `<div class="me ${v.yourTurn ? 'turn' : ''}" style="--c:${c}">
    <div class="me-head"><span class="avatar" style="--c:${c}">${esc(me.name[0].toUpperCase())}</span><b>${esc(me.name)}</b><span class="wz-score">${me.score} pts${gainBubble(v, me.seat)}</span>
      <div class="pk-tags">${pill}${v.dealer === v.you ? '<span class="dealer" title="Dealer">D</span>' : ''}</div></div>
    <div class="hand ${deal ? 'deal' : ''} ${v.hand.length > 9 ? 'wz-crowded' : ''}">${cards || `<span class="muted">${v.status === 'finished' ? `You finished ${ordinal(me.place)}` : 'No cards in hand'}</span>`}</div>
    ${actions}
  </div>`;
}

export function bindWizard(v, G, act, rerender) {
  const root = document.getElementById('table');
  markGainsShown(v);
  for (const b of root.querySelectorAll('[data-wz-trump]')) b.onclick = () => act('act', { action: { type: 'trump', suit: b.dataset.wzTrump } });
  for (const b of root.querySelectorAll('[data-wz-bid]')) b.onclick = () => act('act', { action: { type: 'bid', bid: Number(b.dataset.wzBid) } });
  const play = (card) => act('act', { action: { type: 'play', card } });
  for (const el of root.querySelectorAll('.me .hand-card.interactive')) {
    const card = el.dataset.card;
    const toggle = () => {
      G.wzSelected = G.wzSelected === card ? null : card;
      rerender();
    };
    el.onclick = () => (isDoubleTap(G, card) ? play(card) : toggle()); // double-tap plays at once
    el.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle();
    };
  }
  const btn = root.querySelector('#wz-play');
  if (btn) btn.onclick = () => G.wzSelected && play(G.wzSelected);
}

/** The score sheet: every round's bids, tricks and running totals. */
export function wizardLastHTML(v) {
  if (!v.history?.length) return '<p class="muted">No rounds finished yet.</p>';
  const head = v.players.map((p) => `<th style="--c:${seatColor(p.seat)}">${nameOf(v, p.seat)}</th>`).join('');
  const rows = [...v.history].reverse().map((h) => `<tr><td class="wz-r">${h.round}${trumpChip(h.trump)}</td>${v.players.map((p) => {
    const d = h.deltas[p.seat];
    return `<td><b class="${d > 0 ? 'made' : 'missed'}">${h.totals[p.seat]}</b><small>${h.bids[p.seat]}/${h.won[p.seat]} · ${d > 0 ? '+' : '−'}${Math.abs(d)}</small></td>`;
  }).join('')}</tr>`).join('');
  const lt = v.lastTrick;
  return `<div class="last wz-last">
    <div class="last-head"><span>Score sheet · bid/won per round</span></div>
    <div class="wz-sheet-wrap"><table class="wz-sheet"><thead><tr><th>Rd</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    ${lt ? `<p class="muted small">Last trick: ${lt.cards.map((t) => miniCard(t.card)).join(' ')} → ${nameOf(v, lt.winner)}</p>` : ''}
  </div>`;
}

export function wizardOverHTML(v) {
  const order = [...v.players].sort((a, b) => a.place - b.place || b.score - a.score);
  return `<div class="final">${order.map((p) => `<div style="--c:${seatColor(p.seat)}"><span>${ordinal(p.place)} · ${nameOf(v, p.seat)}</span><b>${p.score}</b></div>`).join('')}</div>`;
}

export const wizardRoundLabel = (v) => `Round ${v.handNo} of ${v.totalRounds}${v.trump ? ` · Trump ${{ S: '♠', H: '♥', D: '♦', C: '♣' }[v.trump]}` : v.status === 'playing' && v.phase !== 'trump' ? ' · No trump' : ''}`;
