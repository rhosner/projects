// Truco bot. It estimates its chance of winning the hand by dealing the unseen
// cards at random and playing them out, then plays and bets on that chance.
// It only uses what its seat could know: its own cards and the cards on the table.
import { randomInt, shuffle, sideOf } from './engine.js';
import {
  TRUCO, trucoDeck, strength, trickWinner, handResult, legalActions, isTrucoTurn, trucoAct,
  trucoAutoStep, envidoOf, florValue, TRUCO_DELAY,
} from './truco.js';

const SAMPLES = 80;

/** Chance (0-1) that this seat's side wins the hand, optionally if it plays `card` now. */
export function winChance(state, seat, card = null, rng = randomInt) {
  const mySide = sideOf(state, seat);
  const table = [...state.tricks.flatMap((t) => t.cards), ...state.trick];
  const seen = new Set([...state.hands[seat], ...table.map((c) => c.card), state.vira]);
  const unseen = trucoDeck().filter((c) => !seen.has(c));
  const power = (c) => strength(state.type, c, state.vira);
  let wins = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const deck = shuffle([...unseen], rng);
    const hands = state.hands.map((h, s) => (s === seat ? [...h] : deck.splice(0, h.length)));
    const results = state.tricks.map((t) => t.side);
    let trick = [...state.trick];
    let { turn, leader } = state;
    let forced = card;
    let result = handResult(results);
    while (result === null) {
      while (trick.length < state.numPlayers) {
        const hand = hands[turn].sort((a, b) => power(a) - power(b));
        let pick;
        if (forced && turn === seat) {
          pick = forced;
          forced = null;
        } else if (!trick.length) pick = hand.at(-1);
        else {
          // Cheapest card that takes the trick; if a partner has it or nothing does, the lowest.
          const best = Math.max(...trick.map((c) => (c.faceDown ? -1 : power(c.card))));
          const held = trickWinner(state, trick).side === sideOf(state, turn);
          pick = (!held && hand.find((c) => power(c) > best)) || hand[0];
        }
        hands[turn] = hand.filter((c) => c !== pick);
        trick.push({ seat: turn, card: pick });
        turn = (turn + 1) % state.numPlayers;
      }
      const win = trickWinner(state, trick);
      results.push(win.side);
      if (win.seat !== null) leader = win.seat;
      turn = leader;
      trick = [];
      result = handResult(results);
    }
    if (result === mySide) wins += 1;
    else if (result === 'tie') wins += 0.5;
  }
  return wins / SAMPLES;
}

/** Which bot, if any, should move now. A human answers for a team before a bot partner does. */
export function trucoBotSeat(state) {
  const waiting = state.players.map((_, i) => i).filter((i) => isTrucoTurn(state, i));
  if (!waiting.length || waiting.some((i) => !state.players[i].bot)) return null;
  return waiting[0];
}

function envidoMove(state, seat, legal, rng) {
  const { value } = envidoOf(state.dealt[seat]);
  const answering = !!state.envido?.pending;
  if (!answering) {
    if (value >= 31 && legal.includes('real')) return 'real';
    if (value >= 27 || rng(100) < 5) return 'envido';
    return null;
  }
  const { bets } = state.envido;
  if (value >= 31 && bets.length < 3 && legal.includes('real')) return 'real';
  const need = bets.at(-1) === 'falta' ? 31 : 25 + bets.length + (bets.includes('real') ? 1 : 0);
  return value >= need ? 'accept' : 'decline';
}

function florMove(state, seat, legal) {
  const value = florValue(state.dealt[seat]);
  if (legal.includes('flor-accept')) {
    return value >= (state.florBet.stage === 'contraflor-resto' ? 34 : 30) ? 'flor-accept' : 'flor-fold';
  }
  return value >= 34 ? 'contraflor' : 'flor';
}

/** The move for a bot seat: { type, card? }. */
export function chooseTruco(state, seat, rng = randomInt) {
  const legal = legalActions(state, seat);
  if (state.phase === 'flor') return { type: florMove(state, seat, legal) };
  if (state.phase === 'eleven') return { type: winChance(state, seat, null, rng) > 0.35 ? 'eleven-play' : 'eleven-give' };
  if (state.envido?.pending) return { type: envidoMove(state, seat, legal, rng) };
  if (legal.includes('envido')) {
    const bet = envidoMove(state, seat, legal, rng);
    if (bet) return { type: bet };
  }

  const { stakes } = TRUCO[state.type];
  if (state.truco.pending) {
    const p = winChance(state, seat, null, rng);
    const stake = stakes[state.truco.pending.level];
    const ifRefused = stakes[state.truco.level];
    // Break-even for calling, plus a margin because the bettor probably has something.
    const need = (stake - ifRefused) / (2 * stake) + 0.12;
    if (p > 0.8 && legal.includes('truco')) return { type: 'truco' };
    return { type: p >= need ? 'accept' : 'decline' };
  }

  const power = (c) => strength(state.type, c, state.vira);
  const options = [...state.hands[seat]]
    .sort((a, b) => power(a) - power(b)) // on equal chances keep the stronger card
    .map((card) => ({ card, p: winChance(state, seat, card, rng) }));
  const best = options.reduce((a, b) => (b.p > a.p + 0.02 ? b : a));
  if (legal.includes('truco') && (best.p > 0.7 || rng(100) < 4)) return { type: 'truco' };
  return { type: 'play', card: best.card };
}

/** Same contract as nextAutomatic in bot.js. */
export function trucoNextAutomatic(state, { pace = 1, rng = randomInt } = {}) {
  const jitter = (base, spread) => Math.round(base * pace * (1 + (Math.random() * 2 - 1) * spread));
  const step = trucoAutoStep(structuredClone(state), () => 0);
  if (step) return { kind: step, delay: jitter(TRUCO_DELAY[step], 0.12), apply: (g) => trucoAutoStep(g, rng) };
  if (trucoBotSeat(state) === null) return null;
  return {
    kind: 'bot',
    delay: jitter(TRUCO_DELAY.bot, 0.4),
    apply: (g) => {
      const seat = trucoBotSeat(g);
      if (seat === null) return null;
      trucoAct(g, seat, chooseTruco(g, seat, rng));
      return 'bot';
    },
  };
}
