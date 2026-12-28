// Wizard engine. Pure state transitions; the server owns persistence and timing.
//
// Rules (classic Wizard, 60 cards):
// - 3-6 players. A standard 52-card deck (aces high) plus 4 Wizards and 4 Jesters.
//   Cards are coded like the rest of the app ('AS', 'TD'), with Wizards 'Z1'-'Z4'
//   and Jesters 'N1'-'N4'.
// - 60 / players rounds. Round r deals r cards each; the dealer passes left.
// - Trump: the top card of what's left. A suit card makes that suit trump, a Jester
//   means no trump, and a Wizard lets the dealer pick a suit. The last round deals
//   every card, so it has no trump.
// - Bids: starting left of the dealer, everyone says how many tricks they'll win
//   (0 up to the round number). Optional rule ("bids can't add up"): the last bidder
//   can't make the total equal the number of tricks, so someone must miss.
// - Play: left of the dealer leads the first trick, the winner leads the next.
//   Follow the suit led if you can; a Wizard or Jester may always be played instead.
//   The suit led is set by the first suit card. If a Wizard comes before any suit
//   card, anyone can play anything. A trick of only Jesters has no suit.
// - The first Wizard wins the trick; otherwise the highest trump; otherwise the
//   highest card of the suit led. All Jesters: the first Jester wins.
// - Score: an exact bid earns 20 + 10 per trick; a miss loses 10 per trick off.
// - Highest total after the last round wins; a tie shares the win.
import { shuffle, randomInt, RuleError } from './engine.js';

export const WIZARD_DEFAULTS = { noEvenBids: false };
const RANKS = '23456789TJQKA';
export const SUITS = 'SHDC';
export const SUIT_NAMES = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

export const isWizard = (c) => c[0] === 'Z';
export const isJester = (c) => c[0] === 'N';
export const isSpecial = (c) => isWizard(c) || isJester(c);
export const rankOf = (c) => RANKS.indexOf(c[0]);

export function wizardDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  for (let i = 1; i <= 4; i++) deck.push(`Z${i}`, `N${i}`);
  return deck;
}

export const roundsFor = (players) => Math.floor(60 / players);

/** The suit that must be followed, or null (nothing yet, a Wizard came first, or only Jesters). */
export function leadSuit(cards) {
  for (const c of cards) {
    if (isWizard(c)) return null;
    if (!isJester(c)) return c[1];
  }
  return null;
}

/** Index (into `cards`, in play order) of the card winning the trick so far. */
export function trickWinner(cards, trump) {
  const w = cards.findIndex(isWizard);
  if (w !== -1) return w;
  const best = (suit) => {
    let at = -1;
    cards.forEach((c, i) => {
      if (!isSpecial(c) && c[1] === suit && (at === -1 || rankOf(c) > rankOf(cards[at]))) at = i;
    });
    return at;
  };
  if (trump) {
    const t = best(trump);
    if (t !== -1) return t;
  }
  const lead = leadSuit(cards);
  if (lead) return best(lead);
  return 0; // all Jesters
}

/** Cards from `hand` that may be played onto `trickCards`. */
export function legalCards(hand, trickCards) {
  const lead = leadSuit(trickCards);
  if (!lead) return [...hand];
  const follow = hand.filter((c) => !isSpecial(c) && c[1] === lead);
  if (!follow.length) return [...hand];
  return hand.filter((c) => isSpecial(c) || c[1] === lead);
}

export const roundScore = (bid, won) => (bid === won ? 20 + 10 * won : -10 * Math.abs(bid - won));

/** The one bid the last bidder may not make under the "bids can't add up" rule, or null. */
export function forbiddenBid(state, seat) {
  if (!state.settings.noEvenBids || state.phase !== 'bid' || state.turn !== seat) return null;
  const made = state.bids.filter((b) => b !== null);
  if (made.length !== state.numPlayers - 1) return null;
  const left = state.round - made.reduce((t, b) => t + b, 0);
  return left >= 0 ? left : null;
}

function log(state, text, extra = {}) {
  state.log.push({ t: Date.now(), hand: state.round, text, ...extra });
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
}

export const cardLabel = (c) =>
  isWizard(c) ? 'Wizard' : isJester(c) ? 'Jester' : `${c[0] === 'T' ? '10' : c[0]}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[c[1]]}`;

export function createWizard({ id, maxPlayers = 4, settings = {} }) {
  if (!(maxPlayers >= 3 && maxPlayers <= 6)) throw new RuleError('Wizard is for 3 to 6 players');
  return {
    type: 'wizard',
    id,
    version: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    numPlayers: maxPlayers,
    status: 'lobby',
    phase: 'lobby',
    settings: { noEvenBids: settings.noEvenBids === true },
    players: [],
    round: 0,
    totalRounds: roundsFor(maxPlayers),
    dealer: null,
    hands: [],
    trumpCard: null,
    trump: null, // 'S' | 'H' | 'D' | 'C' | null
    bids: [],
    won: [],
    scores: [],
    turn: null,
    leader: null,
    trick: [], // [{ seat, card }]
    trickNo: 0,
    lastTrick: null,
    history: [], // per round: { round, trump, bids, won, deltas, totals }
    lastRound: null,
    winner: null,
    winners: [],
    log: [],
    nextGameId: null,
  };
}

export function addWizardPlayer(state, { id, name, tokenHash, bot = false, playerId = null }, rng = randomInt) {
  if (state.status !== 'lobby') throw new RuleError('This game has already started');
  if (state.players.length >= state.numPlayers) throw new RuleError('This game is full');
  state.players.push({ id, name, tokenHash, bot, playerId, joinedAt: Date.now(), place: null });
  log(state, `${name} sat down`);
  if (state.players.length === state.numPlayers) startWizard(state, rng);
  return state.players.length - 1;
}

export function startWizard(state, rng = randomInt) {
  if (state.status !== 'lobby') throw new RuleError('This game has already started');
  if (state.players.length < 3) throw new RuleError('Wizard needs at least 3 players');
  state.numPlayers = state.players.length;
  state.totalRounds = roundsFor(state.numPlayers);
  state.status = 'playing';
  state.scores = state.players.map(() => 0);
  state.dealer = rng(state.numPlayers);
  deal(state, rng, true);
}

const left = (state, seat) => (seat + 1) % state.numPlayers;

function deal(state, rng, first = false) {
  state.round += 1;
  if (!first) state.dealer = left(state, state.dealer);
  const deck = shuffle(wizardDeck(), rng);
  state.hands = state.players.map(() => []);
  for (let r = 0; r < state.round; r++) for (let k = 1; k <= state.numPlayers; k++) state.hands[(state.dealer + k) % state.numPlayers].push(deck.pop());
  state.trumpCard = deck.length ? deck.pop() : null;
  state.trump = state.trumpCard && !isSpecial(state.trumpCard) ? state.trumpCard[1] : null;
  state.bids = state.players.map(() => null);
  state.won = state.players.map(() => 0);
  state.trick = [];
  state.trickNo = 0;
  state.lastTrick = null;
  const dealerName = state.players[state.dealer].name;
  log(state, `Round ${state.round} of ${state.totalRounds}: ${dealerName} deals ${state.round} card${state.round > 1 ? 's' : ''} each`, { kind: 'hand' });
  if (!state.trumpCard) log(state, 'Every card is dealt, so there’s no trump this round.', { kind: 'trump' });
  else if (isJester(state.trumpCard)) log(state, 'A Jester is turned up: no trump this round.', { kind: 'trump' });
  else if (isWizard(state.trumpCard)) log(state, `A Wizard is turned up: ${dealerName} picks trump.`, { kind: 'trump' });
  else log(state, `Trump is ${SUIT_NAMES[state.trump]} (${cardLabel(state.trumpCard)} turned up).`, { kind: 'trump' });
  if (state.trumpCard && isWizard(state.trumpCard)) {
    state.phase = 'trump';
    state.turn = state.dealer;
  } else {
    state.phase = 'bid';
    state.turn = left(state, state.dealer);
  }
}

// ---------------------------------------------------------------------------
// Player moves
// ---------------------------------------------------------------------------
export function wizardAct(state, seat, action) {
  if (state.status !== 'playing') throw new RuleError('Not time to play');
  if (state.turn !== seat || !['trump', 'bid', 'play'].includes(state.phase)) throw new RuleError("It's not your turn");
  const p = state.players[seat];
  const type = action?.type;

  if (type === 'trump') {
    if (state.phase !== 'trump') throw new RuleError('Trump is already set');
    const suit = String(action.suit);
    if (!SUITS.includes(suit) || suit.length !== 1) throw new RuleError('Pick a suit');
    state.trump = suit;
    log(state, `${p.name} picks ${SUIT_NAMES[suit]} as trump.`, { seat, kind: 'trump' });
    state.phase = 'bid';
    state.turn = left(state, state.dealer);
    return;
  }

  if (type === 'bid') {
    if (state.phase !== 'bid') throw new RuleError('Bidding is over');
    const bid = Number(action.bid);
    if (!Number.isInteger(bid) || bid < 0 || bid > state.round) throw new RuleError(`Bid between 0 and ${state.round}`);
    const no = forbiddenBid(state, seat);
    if (no === bid) throw new RuleError(`Bids can’t add up to ${state.round}, so you can’t bid ${bid}`);
    state.bids[seat] = bid;
    log(state, `${p.name} bids ${bid}`, { seat, kind: 'bid' });
    if (state.bids.every((b) => b !== null)) {
      const total = state.bids.reduce((t, b) => t + b, 0);
      const diff = total - state.round;
      log(state, `Bids total ${total} for ${state.round} trick${state.round > 1 ? 's' : ''}${diff > 0 ? ' (overbid)' : diff < 0 ? ' (underbid)' : ''}.`, { kind: 'bids' });
      state.phase = 'play';
      state.leader = left(state, state.dealer);
      state.turn = state.leader;
    } else {
      state.turn = left(state, seat);
    }
    return;
  }

  if (type === 'play') {
    if (state.phase !== 'play') throw new RuleError('Not time to play a card');
    const card = String(action.card);
    const hand = state.hands[seat];
    if (!hand.includes(card)) throw new RuleError('That card is not in your hand');
    const cards = state.trick.map((t) => t.card);
    if (!legalCards(hand, cards).includes(card)) {
      throw new RuleError(`Follow ${SUIT_NAMES[leadSuit(cards)]} if you can (or play a Wizard or Jester)`);
    }
    state.hands[seat] = hand.filter((c) => c !== card);
    state.trick.push({ seat, card });
    log(state, `${p.name} plays ${isWizard(card) ? 'a Wizard' : isJester(card) ? 'a Jester' : `the ${cardLabel(card)}`}`, {
      seat, kind: 'play', card, ...(isWizard(card) && !cards.some(isWizard) ? { calls: [{ label: 'Wizard!' }] } : {}),
    });
    if (state.trick.length === state.numPlayers) {
      const w = state.trick[trickWinner(state.trick.map((t) => t.card), state.trump)].seat;
      state.phase = 'trick';
      state.turn = null;
      state.trickWinner = w;
    } else {
      state.turn = left(state, seat);
    }
    return;
  }

  throw new RuleError('Unknown move');
}

// ---------------------------------------------------------------------------
// Automatic steps: collect a finished trick, then the next round or the end.
// ---------------------------------------------------------------------------
export const WIZARD_DELAY = { collect: 1700, 'next-round': 5200, 'bot-move': 1200 };

export function wizardAutoStep(state, rng = randomInt) {
  if (state.status !== 'playing') return null;
  if (state.phase === 'trick') {
    const w = state.trickWinner;
    state.won[w] += 1;
    state.trickNo += 1;
    state.lastTrick = { cards: state.trick, winner: w, trickNo: state.trickNo };
    log(state, `${state.players[w].name} takes trick ${state.trickNo} (${state.won[w]} of ${state.bids[w]} bid)`, { seat: w, kind: 'trick' });
    state.trick = [];
    state.trickWinner = null;
    if (state.trickNo === state.round) {
      scoreRound(state);
      return 'round-end';
    }
    state.phase = 'play';
    state.leader = w;
    state.turn = w;
    return 'collect';
  }
  if (state.phase === 'roundover') {
    if (state.round >= state.totalRounds) return finish(state);
    deal(state, rng);
    return 'next-round';
  }
  return null;
}

function scoreRound(state) {
  const deltas = state.players.map((_, s) => roundScore(state.bids[s], state.won[s]));
  deltas.forEach((d, s) => {
    state.scores[s] += d;
    const made = d > 0;
    log(state, `${state.players[s].name} bid ${state.bids[s]}, won ${state.won[s]}: ${d > 0 ? '+' : '−'}${Math.abs(d)}`, {
      seat: s, kind: made ? 'made' : 'missed', ...(made ? { points: d } : {}),
      calls: [{ label: made ? `Made it! +${d}` : `Missed −${Math.abs(d)}` }],
    });
  });
  state.lastRound = {
    round: state.round,
    trump: state.trump,
    trumpCard: state.trumpCard,
    bids: [...state.bids],
    won: [...state.won],
    deltas,
    totals: [...state.scores],
  };
  state.history.push(state.lastRound);
  state.phase = 'roundover';
  state.turn = null;
}

function finish(state) {
  const order = state.players.map((_, s) => s).sort((a, b) => state.scores[b] - state.scores[a]);
  order.forEach((s) => {
    state.players[s].place = 1 + state.scores.filter((x) => x > state.scores[s]).length;
  });
  state.winners = order.filter((s) => state.players[s].place === 1);
  state.winner = state.winners[0];
  state.status = 'finished';
  state.phase = 'done';
  state.finishedAt = Date.now();
  const names = state.winners.map((s) => state.players[s].name).join(' & ');
  log(state, `${names} ${state.winners.length > 1 ? 'share the win' : 'wins'} with ${state.scores[state.winner]} points!`, { seat: state.winner, kind: 'win' });
  return 'finish';
}

export const wizardPeek = (state) => wizardAutoStep(structuredClone(state), () => 0);

export function wizardIsTurn(state, seat) {
  return state.status === 'playing' && ['trump', 'bid', 'play'].includes(state.phase) && state.turn === seat;
}

// ---------------------------------------------------------------------------
// Per-player view
// ---------------------------------------------------------------------------
const ORDER = (c) => (isWizard(c) ? 100 : isJester(c) ? -1 : SUITS.indexOf(c[1]) * 20 + rankOf(c));

export function wizardView(state, seat) {
  const me = seat ?? null;
  const hand = me !== null && state.status !== 'lobby' ? [...(state.hands[me] ?? [])].sort((a, b) => ORDER(a) - ORDER(b)) : [];
  const myTurn = me !== null && wizardIsTurn(state, me);
  const trickCards = state.trick.map((t) => t.card);
  return {
    id: state.id,
    type: 'wizard',
    version: state.version,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    numPlayers: state.numPlayers,
    status: state.status,
    phase: state.phase,
    handNo: state.round,
    totalRounds: state.totalRounds,
    settings: state.settings,
    dealer: state.dealer,
    winner: state.winner,
    winners: state.winners,
    nextGameId: state.nextGameId,
    players: state.players.map((p, i) => ({
      seat: i,
      name: p.name,
      bot: !!p.bot,
      score: state.scores[i] ?? 0,
      bid: state.bids[i] ?? null,
      won: state.won[i] ?? 0,
      place: p.place,
      cardCount: state.hands[i]?.length ?? 0,
      isTurn: wizardIsTurn(state, i),
    })),
    you: me,
    hand,
    legal: myTurn && state.phase === 'play' ? legalCards(state.hands[me], trickCards) : [],
    forbiddenBid: me !== null ? forbiddenBid(state, me) : null,
    trumpCard: state.trumpCard,
    trump: state.trump,
    trick: state.trick,
    trickNo: state.trickNo,
    leading: state.trick.length ? state.trick[trickWinner(trickCards, state.trump)].seat : null,
    leadSuit: leadSuit(trickCards),
    lastTrick: state.lastTrick,
    turn: state.turn,
    yourTurn: myTurn,
    history: state.history,
    lastRound: state.lastRound,
    log: state.log.slice(-80),
  };
}
