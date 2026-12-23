// Truco rules engine: Argentine Truco ('truco-ar') and Brazilian Truco Paulista
// ('truco-br'). Pure state transitions, like engine.js. Rules follow pagat.com.
//
// Cards use the app's own deck. For the Argentine game the Spanish suits map to
// swords = S, batons = C, cups = H, coins = D, and 10/11/12 are J/Q/K.
import { RuleError, randomInt, shuffle, cardLabel, sideOf, sideName } from './engine.js';

export const TRUCO = {
  'truco-ar': {
    target: 30,
    stakes: [1, 2, 3, 4],
    bets: ['', 'Truco', 'Retruco', 'Vale cuatro'],
    yes: 'Quiero',
    no: 'No quiero',
  },
  'truco-br': {
    target: 12,
    stakes: [1, 3, 6, 9, 12],
    bets: ['', 'Truco', 'Vale seis', 'Vale nove', 'Vale doze'],
    yes: 'Aceito',
    no: 'Corro',
  },
};
export const isTruco = (state) => Object.hasOwn(TRUCO, state.type ?? '');
const rules = (state) => TRUCO[state.type];
const isBR = (state) => state.type === 'truco-br';

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
const TRUCO_RANKS = ['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K'];
export function trucoDeck() {
  return ['S', 'H', 'D', 'C'].flatMap((s) => TRUCO_RANKS.map((r) => r + s));
}

const AR_ORDER = '4567JQKA23'; // low to high, below the four special cards
const AR_TOP = { '7D': 11, '7S': 12, AC: 13, AS: 14 };
const BR_ORDER = '4567QJKA23'; // the jack beats the queen
const BR_SUITS = 'DSHC'; // manilha suits, low to high

/** The rank that is trump this hand (Paulista): the one just above the turned card. */
export const manilhaRank = (vira) => BR_ORDER[(BR_ORDER.indexOf(vira[0]) + 1) % BR_ORDER.length];

/** Trick-taking strength; equal numbers tie. */
export function strength(type, card, vira = null) {
  if (type === 'truco-ar') return AR_TOP[card] ?? AR_ORDER.indexOf(card[0]) + 1;
  if (vira && card[0] === manilhaRank(vira)) return 20 + BR_SUITS.indexOf(card[1]);
  return BR_ORDER.indexOf(card[0]) + 1;
}

const pipValue = (c) => ('JQK'.includes(c[0]) ? 0 : c[0] === 'A' ? 1 : Number(c[0]));

/** Best Envido in a dealt hand: { value, cards }. */
export function envidoOf(hand) {
  let best = { value: -1, cards: [] };
  for (let i = 0; i < hand.length; i++) {
    if (pipValue(hand[i]) > best.value) best = { value: pipValue(hand[i]), cards: [hand[i]] };
    for (let j = i + 1; j < hand.length; j++) {
      if (hand[i][1] !== hand[j][1]) continue;
      const value = 20 + pipValue(hand[i]) + pipValue(hand[j]);
      if (value > best.value) best = { value, cards: [hand[i], hand[j]] };
    }
  }
  return best;
}

export const hasFlor = (hand) => hand.length === 3 && hand.every((c) => c[1] === hand[0][1]);
export const florValue = (hand) => 20 + hand.reduce((t, c) => t + pipValue(c), 0);

/** Who takes a trick: { side, seat }, or side null for a tie. Face-down cards never win. */
export function trickWinner(state, cards) {
  const power = (c) => (c.faceDown ? -1 : strength(state.type, c.card, state.vira));
  const top = Math.max(...cards.map(power));
  const best = cards.filter((c) => power(c) === top);
  const side = sideOf(state, best[0].seat);
  if (top < 0 || best.some((c) => sideOf(state, c.seat) !== side)) return { side: null, seat: null };
  return { side, seat: best[0].seat };
}

/** Result of a hand from its trick winners (null = tied trick): a side, 'tie', or null if undecided. */
export function handResult([a, b, c]) {
  if (b === undefined) return null;
  if (a !== null) {
    if (b === a || b === null) return a;
    return c === undefined ? null : c ?? a;
  }
  if (b !== null) return b;
  return c === undefined ? null : c ?? 'tie';
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
function log(state, text, extra = {}) {
  state.log.push({ t: Date.now(), hand: state.handNo, text, ...extra });
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
}

/** Log something a player says, and have the table announce it. */
function say(state, seat, label, extra = {}) {
  log(state, `${state.players[seat].name}: “${label}”`, { seat, kind: 'call', calls: [{ label }], ...extra });
}

const nextSeat = (state, seat) => (seat + 1) % state.numPlayers;
const mano = (state) => nextSeat(state, state.dealer);
/** Seats in playing order, starting left of the dealer. */
const seatOrder = (state) => state.players.map((_, i) => (mano(state) + i) % state.numPlayers);
const needToWin = (state) => rules(state).target - Math.max(...state.scores);
const otherSide = (side) => 1 - side; // both games always have exactly two sides

function addPoints(state, side, points, why) {
  if (!points || state.status === 'finished') return;
  const { target } = rules(state);
  state.scores[side] = Math.min(target, state.scores[side] + points);
  log(state, `${sideName(state, side)}: +${points} (${why})`, {
    seat: state.players.findIndex((_, i) => sideOf(state, i) === side), points, kind: 'points',
  });
  if (state.scores[side] >= target) {
    state.status = 'finished';
    state.phase = 'done';
    state.winner = side;
    state.finishedAt = Date.now();
    log(state, `${sideName(state, side)} reached ${target} and won the game`, { kind: 'win' });
  }
}

export function createTruco(type, { id, numPlayers, settings = {} }) {
  if (![2, 4].includes(numPlayers)) throw new RuleError('Truco is for 2 or 4 players');
  return {
    type,
    id,
    version: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    numPlayers,
    teams: numPlayers === 4,
    settings: { flor: type === 'truco-ar' && settings.flor === true },
    status: 'lobby',
    phase: 'lobby',
    players: [],
    scores: [0, 0],
    prevScores: [0, 0],
    winner: null,
    dealer: null,
    handNo: 0,
    dealt: [],
    hands: [],
    vira: null,
    trick: [], // cards on the table: { seat, card } or { seat, faceDown: true }
    tricks: [], // finished tricks: { cards, side, seat }
    leader: null,
    turn: null,
    truco: null,
    envido: null,
    florBet: null,
    lastHand: null,
    log: [],
    nextGameId: null,
  };
}

export function addTrucoPlayer(state, { id, name, tokenHash, bot = false, playerId = null }, rng = randomInt) {
  if (state.status !== 'lobby') throw new RuleError('This game has already started');
  if (state.players.length >= state.numPlayers) throw new RuleError('This game is full');
  state.players.push({ id, name, tokenHash, bot, playerId, joinedAt: Date.now() });
  log(state, `${name} joined`);
  if (state.players.length === state.numPlayers) startTruco(state, rng);
  return state.players.length - 1;
}

export function startTruco(state, rng = randomInt) {
  state.status = 'playing';
  state.dealer = rng(state.numPlayers);
  log(state, `Game on. ${state.players[state.dealer].name} deals first.`);
  dealHand(state, rng);
}

function dealHand(state, rng) {
  const deck = shuffle(trucoDeck(), rng);
  state.handNo += 1;
  state.prevScores = [...state.scores];
  state.dealt = state.players.map(() => deck.splice(0, 3));
  state.vira = isBR(state) ? deck.shift() : null;
  beginHand(state);
}

/** Set up betting and play for freshly dealt cards (split out so tests can choose the cards). */
export function beginHand(state) {
  state.hands = state.dealt.map((h) => [...h]);
  state.trick = [];
  state.tricks = [];
  state.leader = mano(state);
  state.turn = state.leader;
  state.truco = { level: 0, by: null, pending: null };
  state.envido = null; // { bets, by, pending } then { result }
  state.florBet = null;
  state.result = null;
  state.blind = false;
  state.eleven = null;
  state.phase = 'play';
  log(state, `Hand ${state.handNo}: ${state.players[state.dealer].name} deals`, { kind: 'hand' });

  if (isBR(state)) {
    log(state, `Turned card: ${cardLabel(state.vira)}. The ${manilhaRank(state.vira)}s are manilhas.`, { kind: 'starter' });
    const at11 = [0, 1].filter((s) => state.scores[s] === rules(state).target - 1);
    if (at11.length === 2) {
      state.blind = true;
      log(state, 'Iron hand: 11–11, so everyone plays without looking', { kind: 'starter' });
    } else if (at11.length === 1) {
      state.phase = 'eleven';
      state.eleven = at11[0];
      log(state, `${sideName(state, at11[0])} at 11: play for 3, or give up 1`, { kind: 'starter' });
    }
  } else if (state.settings.flor) {
    const seats = seatOrder(state).filter((s) => hasFlor(state.dealt[s]));
    // Declaring a Flor is compulsory and always honest, so the game does it for you.
    if (seats.length) {
      state.phase = 'flor';
      state.florBet = { seats, declared: [], stage: 'declare', toAct: null, result: null };
    }
  }
}

function noteHumanAction(state, seat) {
  if (state.players[seat]?.bot) return;
  state.lastActor = seat;
  state.lastActorAt = Date.now();
}

/** Points the hand is currently worth. */
export function stakeOf(state) {
  if (state.eleven !== null) return 3;
  return rules(state).stakes[state.truco?.level ?? 0];
}

// ---------------------------------------------------------------------------
// What a player may do right now
// ---------------------------------------------------------------------------
function canRaise(state, side) {
  const { stakes, target } = rules(state);
  const { level, by, pending } = state.truco;
  if (state.eleven !== null || state.blind) return false; // no truco once a side is on 11
  const current = pending ? pending.level : level;
  const lastBy = pending ? pending.by : by;
  if (current + 1 >= stakes.length || lastBy === side) return false;
  // Paulista: no raising when the current stake already wins you the game.
  return !(isBR(state) && current > 0 && state.scores[side] + stakes[current] >= target);
}

function envidoBets(state) {
  const bets = state.envido?.bets ?? [];
  if (bets.includes('falta')) return [];
  return bets.includes('real') ? ['real', 'falta'] : ['envido', 'real', 'falta'];
}

/** First Envido bet: only during the first trick, before your own first card or any accepted Truco. */
function canOpenEnvido(state, seat) {
  return !isBR(state) && !state.envido && !state.florBet && !state.tricks.length
    && state.hands[seat].length === 3 && state.truco.level === 0
    && (!state.truco.pending || state.truco.pending.level === 1);
}

/** Every move open to a seat, as a list of action names (see trucoAct). Empty = not their decision. */
export function legalActions(state, seat) {
  if (state.status !== 'playing' || seat === null || !state.players[seat]) return [];
  const side = sideOf(state, seat);
  if (state.phase === 'eleven') return side === state.eleven ? ['eleven-play', 'eleven-give'] : [];
  if (state.phase === 'flor') {
    const f = state.florBet;
    if (f.toAct !== side || !f.seats.includes(seat)) return [];
    if (f.stage === 'reply') return ['flor', 'contraflor', 'contraflor-resto', 'flor-fold'];
    if (f.stage === 'opener') return ['flor', 'contraflor', 'contraflor-resto'];
    if (f.stage === 'contraflor') return ['flor-accept', 'contraflor-resto', 'flor-fold'];
    return ['flor-accept', 'flor-fold'];
  }
  if (state.phase !== 'play' || state.trick.length === state.numPlayers) return [];
  if (state.envido?.pending) {
    return state.envido.by === side ? [] : ['accept', 'decline', ...envidoBets(state)];
  }
  if (state.truco.pending) {
    if (state.truco.pending.by === side) return [];
    return [
      'accept', 'decline',
      ...(canRaise(state, side) ? ['truco'] : []),
      ...(canOpenEnvido(state, seat) ? envidoBets(state) : []),
    ];
  }
  if (state.turn !== seat) return [];
  return [
    'play',
    ...(isBR(state) && state.tricks.length && !state.blind ? ['facedown'] : []),
    ...(canRaise(state, side) ? ['truco'] : []),
    ...(canOpenEnvido(state, seat) ? envidoBets(state) : []),
  ];
}

/** A turn with nothing to decide: a last card with no bet left to make, or a blind card. */
function forcedCard(state) {
  if (state.phase !== 'play' || state.envido?.pending || state.truco.pending) return false;
  if (state.trick.length === state.numPlayers) return false;
  if (state.blind) return true;
  return state.hands[state.turn].length === 1 && !legalActions(state, state.turn).includes('truco');
}

export function isTrucoTurn(state, seat) {
  return legalActions(state, seat).length > 0 && !forcedCard(state);
}

// ---------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------
export function trucoAct(state, seat, action) {
  const { type, card } = action ?? {};
  if (state.status !== 'playing') throw new RuleError('The game is not being played right now');
  if (forcedCard(state) || !legalActions(state, seat).includes(type)) {
    throw new RuleError(isTrucoTurn(state, seat) ? "You can't do that now" : "It's not your turn");
  }
  if (type === 'play' || type === 'facedown') {
    if (!state.hands[seat].includes(card)) throw new RuleError('That card is not in your hand');
    noteHumanAction(state, seat);
    return playCard(state, seat, card, type === 'facedown');
  }
  noteHumanAction(state, seat);
  if (type.startsWith('eleven')) return decideEleven(state, seat, type === 'eleven-play');
  if (state.phase === 'flor') return betFlor(state, seat, type);
  if (['envido', 'real', 'falta'].includes(type)) return betEnvido(state, seat, type);
  if (type === 'truco') return raiseTruco(state, seat);
  return state.envido?.pending ? answerEnvido(state, seat, type === 'accept') : answerTruco(state, seat, type === 'accept');
}

function playCard(state, seat, card, faceDown = false, auto = false) {
  state.hands[seat] = state.hands[seat].filter((c) => c !== card);
  const name = state.players[seat].name;
  if (faceDown) {
    state.trick.push({ seat, faceDown: true }); // the card itself is never recorded or shown
    log(state, `${name} played a card face down`, { seat });
  } else {
    state.trick.push({ seat, card });
    log(state, `${name} played ${cardLabel(card)}${auto ? ' · auto' : ''}`, { seat, card });
  }
  if (state.trick.length < state.numPlayers) state.turn = nextSeat(state, seat);
}

function raiseTruco(state, seat) {
  const t = state.truco;
  const level = (t.pending ? t.pending.level : t.level) + 1;
  // Raising accepts the bet being answered.
  if (t.pending) Object.assign(t, { level: t.pending.level, by: t.pending.by });
  t.pending = { level, by: sideOf(state, seat), seat };
  say(state, seat, rules(state).bets[level]);
}

function answerTruco(state, seat, yes) {
  const t = state.truco;
  const bet = t.pending;
  t.pending = null;
  say(state, seat, yes ? rules(state).yes : rules(state).no);
  if (yes) Object.assign(t, { level: bet.level, by: bet.by });
  else endHand(state, bet.by, `${rules(state).bets[bet.level]} refused`); // still worth the last accepted stake
}

function decideEleven(state, seat, play) {
  if (play) {
    say(state, seat, 'We play');
    state.phase = 'play';
    return;
  }
  say(state, seat, 'We pass');
  const other = otherSide(state.eleven);
  state.eleven = null; // passing costs 1, not 3
  endHand(state, other, 'hand conceded at 11');
}

// --- Envido -------------------------------------------------------------------
const ENVIDO_LABEL = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido' };
const ENVIDO_POINTS = { envido: 2, real: 3 };

function envidoWorth(state, bets) {
  if (bets.at(-1) === 'falta') return needToWin(state);
  return bets.reduce((t, b) => t + ENVIDO_POINTS[b], 0);
}

function betEnvido(state, seat, bet) {
  state.envido ??= { bets: [] };
  state.envido.bets.push(bet);
  state.envido.by = sideOf(state, seat);
  state.envido.pending = true;
  say(state, seat, ENVIDO_LABEL[bet]);
}

function answerEnvido(state, seat, yes) {
  const e = state.envido;
  e.pending = false;
  say(state, seat, yes ? 'Quiero' : 'No quiero');
  if (!yes) {
    const points = Math.max(1, envidoWorth(state, e.bets.slice(0, -1)));
    e.result = { side: e.by, points, seat: null };
    addPoints(state, e.by, points, 'Envido refused');
    if (state.status === 'finished') finishHand(state, null, 0, 'Envido');
    return;
  }
  const points = envidoWorth(state, e.bets);
  const win = envidoShowdown(state);
  e.result = { side: sideOf(state, win.seat), points, ...win };
  addPoints(state, e.result.side, points, `Envido, ${win.value}`);
  if (state.status === 'finished') finishHand(state, null, 0, 'Envido');
}

/**
 * Announce Envido values in turn. Nobody shows more than they must: a beaten player
 * says "son buenas", and a player whose partner is winning stays quiet.
 */
function envidoShowdown(state) {
  const order = seatOrder(state);
  const value = (s) => envidoOf(state.dealt[s]).value;
  const beats = (a, b) => value(a) > value(b) || (value(a) === value(b) && order.indexOf(a) < order.indexOf(b));
  let best = order[0];
  const spoken = new Set([best]);
  say(state, best, String(value(best)));
  for (let changed = true; changed;) {
    changed = false;
    for (const s of order) {
      if (spoken.has(s) || sideOf(state, s) === sideOf(state, best)) continue;
      spoken.add(s);
      if (beats(s, best)) {
        best = s;
        changed = true;
        say(state, s, String(value(s)));
      } else say(state, s, 'Son buenas');
    }
  }
  return { seat: best, ...envidoOf(state.dealt[best]) };
}

// --- Flor ---------------------------------------------------------------------
const FLOR_LABEL = {
  flor: 'Flor', contraflor: 'Contraflor', 'contraflor-resto': 'Contraflor al resto',
  'flor-accept': 'Con flor quiero', 'flor-fold': 'Con flor me achico',
};

function betFlor(state, seat, type) {
  const f = state.florBet;
  const side = sideOf(state, seat);
  say(state, seat, FLOR_LABEL[type]);
  if (type === 'flor-fold') {
    const winners = f.seats.filter((s) => sideOf(state, s) !== side).length;
    return settleFlor(state, otherSide(side), winners * 3 + 1, 'Flor conceded');
  }
  if (type === 'contraflor' || type === 'contraflor-resto') {
    f.stage = type;
    f.toAct = otherSide(side);
    return undefined;
  }
  if (type === 'flor' && f.stage === 'reply') {
    // The side that announced first may still raise.
    f.stage = 'opener';
    f.toAct = otherSide(side);
    return undefined;
  }
  return showFlor(state, f.stage === 'contraflor-resto' ? needToWin(state) : 0);
}

function showFlor(state, extra) {
  const { seats } = state.florBet; // in playing order, so the earlier Flor wins a tie
  const best = seats.reduce((a, b) => (florValue(state.dealt[b]) > florValue(state.dealt[a]) ? b : a));
  const value = florValue(state.dealt[best]);
  settleFlor(state, sideOf(state, best), seats.length * 3 + extra, `Flor, ${value}`, { seat: best, value, cards: state.dealt[best] });
}

function settleFlor(state, side, points, why, win = {}) {
  const f = state.florBet;
  f.toAct = null;
  f.stage = 'done';
  f.result = { side, points, ...win };
  state.phase = 'play';
  addPoints(state, side, points, why);
  if (state.status === 'finished') finishHand(state, null, 0, 'Flor');
}

// --- End of a hand --------------------------------------------------------------
function endHand(state, side, why) {
  const points = side === null ? 0 : stakeOf(state);
  finishHand(state, side, points, why);
  if (side === null) log(state, 'The hand is tied. Nobody scores.', { kind: 'starter' });
  else addPoints(state, side, points, why);
}

/** Record the hand for the "Last hand" tab; the next automatic step deals again. */
function finishHand(state, side, points, why) {
  if (state.status === 'playing') state.phase = 'show';
  state.result = { side, points, why };
  const tricks = [...state.tricks];
  if (state.trick.length) tricks.push({ cards: state.trick, side: null, seat: null, unfinished: true });
  state.lastHand = {
    handNo: state.handNo,
    vira: state.vira,
    tricks,
    envido: state.envido?.result ?? null,
    flor: state.florBet?.result ?? null,
    result: state.result,
  };
}

// ---------------------------------------------------------------------------
// Automatic steps, one visible step at a time (see engine.js autoStep)
// ---------------------------------------------------------------------------
export const TRUCO_DELAY = { forced: 900, trick: 1500, flor: 1200, deal: 3200, bot: 1200 };

export function trucoAutoStep(state, rng = randomInt) {
  if (state.status !== 'playing') return null;
  if (state.phase === 'show') {
    state.dealer = nextSeat(state, state.dealer);
    dealHand(state, rng);
    return 'deal';
  }
  if (state.phase === 'flor' && state.florBet.stage === 'declare') {
    const f = state.florBet;
    // Only the first side's Flores are announced; the other side answers with a choice.
    const first = sideOf(state, f.seats[0]);
    const seat = f.seats.find((s) => sideOf(state, s) === first && !f.declared.includes(s));
    if (seat !== undefined) {
      f.declared.push(seat);
      say(state, seat, 'Flor');
      return 'flor';
    }
    if (f.seats.every((s) => sideOf(state, s) === first)) {
      settleFlor(state, first, f.seats.length * 3, 'Flor', {
        seat: f.seats[0], value: florValue(state.dealt[f.seats[0]]), cards: state.dealt[f.seats[0]],
      });
    } else {
      f.stage = 'reply';
      f.toAct = otherSide(first);
    }
    return 'flor';
  }
  if (state.phase !== 'play') return null;
  if (state.trick.length === state.numPlayers) {
    collectTrick(state);
    return 'trick';
  }
  if (forcedCard(state)) {
    playCard(state, state.turn, state.hands[state.turn][0], false, true);
    return 'forced';
  }
  return null;
}

function collectTrick(state) {
  const win = trickWinner(state, state.trick);
  state.tricks.push({ cards: state.trick, ...win });
  state.trick = [];
  log(state, win.side === null ? `Trick ${state.tricks.length} is tied` : `${state.players[win.seat].name} takes trick ${state.tricks.length}`,
    { seat: win.seat, kind: 'trick' });
  // After a tie, whoever led the tied trick leads again.
  if (win.seat !== null) state.leader = win.seat;
  state.turn = state.leader;
  const result = handResult(state.tricks.map((t) => t.side));
  if (result === null) return;
  // Three tied tricks: the mano's side wins in Argentina; in Paulista nobody scores.
  if (result === 'tie') endHand(state, isBR(state) ? null : sideOf(state, mano(state)), 'all tricks tied');
  else endHand(state, result, 'tricks');
}

// ---------------------------------------------------------------------------
// Per-player view
// ---------------------------------------------------------------------------

/** Paulista partners may see each other's cards while answering a bet or deciding at 11. */
function mayLookAtPartner(state, seat) {
  if (!isBR(state) || state.numPlayers !== 4 || state.status !== 'playing') return false;
  const side = sideOf(state, seat);
  if (state.phase === 'eleven') return state.eleven === side;
  return !!state.truco?.pending && state.truco.pending.by !== side;
}

export function trucoView(state, seat) {
  const me = seat ?? null;
  const inPlay = state.status !== 'lobby';
  const r = rules(state);
  const t = state.truco;
  const actions = me !== null && isTrucoTurn(state, me) ? legalActions(state, me) : [];
  const e = state.envido;
  const next = t ? (t.pending ? t.pending.level : t.level) + 1 : 0;
  return {
    id: state.id,
    type: state.type,
    version: state.version,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    numPlayers: state.numPlayers,
    teams: state.teams,
    status: state.status,
    phase: state.phase,
    handNo: state.handNo,
    dealer: state.dealer,
    scores: state.scores,
    prevScores: state.prevScores,
    winner: state.winner,
    nextGameId: state.nextGameId,
    target: r.target,
    settings: state.settings,
    players: state.players.map((pl, i) => ({
      seat: i,
      name: pl.name,
      bot: !!pl.bot,
      side: sideOf(state, i),
      cardCount: state.hands[i]?.length ?? 0,
      isTurn: isTrucoTurn(state, i),
    })),
    you: me,
    yourTurn: actions.length > 0,
    actions,
    hand: me === null || !inPlay || state.blind ? [] : state.hands[me],
    blind: !!state.blind,
    partnerHand: me !== null && mayLookAtPartner(state, me) ? state.hands[(me + 2) % 4] : null,
    envidoValue: me !== null && !isBR(state) && inPlay ? envidoOf(state.dealt[me]).value : null,
    florValue: me !== null && state.florBet?.seats.includes(me) ? florValue(state.dealt[me]) : null,
    vira: state.vira,
    manilha: state.vira ? manilhaRank(state.vira) : null,
    trick: state.trick,
    tricks: state.tricks,
    turn: state.turn,
    stake: inPlay ? stakeOf(state) : 1,
    nextBet: r.bets[next] || null,
    nextWorth: r.stakes[next] ?? null,
    pending: e?.pending
      ? { kind: 'envido', label: ENVIDO_LABEL[e.bets.at(-1)], side: e.by, worth: envidoWorth(state, e.bets) }
      : t?.pending
        ? { kind: 'truco', label: r.bets[t.pending.level], side: t.pending.by, worth: r.stakes[t.pending.level] }
        : null,
    result: state.result ?? null,
    lastHand: state.lastHand,
    log: state.log.slice(-80),
  };
}
