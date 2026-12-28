// A simple Wizard bot and the step scheduler for Wizard games.
// Bidding: counts likely winners (Wizards, high trumps, off-suit aces and kings,
// discounted as more players and cards are in play). Playing: if it still needs
// tricks, wins as cheaply as it can; once it has its bid, ducks under the card
// that's winning, throwing its most dangerous card it can safely lose.
import { randomInt } from './engine.js';
import {
  wizardAct, wizardAutoStep, wizardPeek, WIZARD_DELAY, SUITS,
  isWizard, isJester, isSpecial, rankOf, legalCards, trickWinner, forbiddenBid,
} from './wizard.js';

/** Rough chance this card takes a trick, given the trump and the table size. */
function winChance(card, hand, trump, players) {
  if (isWizard(card)) return 1;
  if (isJester(card)) return 0;
  const r = rankOf(card); // 0 = 2 ... 12 = A
  const crowd = (players - 3) * 0.06;
  if (trump && card[1] === trump) {
    const trumps = hand.filter((c) => !isSpecial(c) && c[1] === trump).length;
    const base = r >= 12 ? 0.9 : r >= 11 ? 0.75 : r >= 10 ? 0.55 : r >= 8 ? 0.35 : 0.15;
    return Math.max(0, Math.min(1, base + (trumps >= 3 ? 0.15 : 0) - crowd));
  }
  const sameSuit = hand.filter((c) => !isSpecial(c) && c[1] === card[1]).length;
  const length = sameSuit >= 4 ? 0.25 : 0; // long suits get trumped
  const base = r >= 12 ? 0.7 : r >= 11 ? 0.4 : r >= 10 ? 0.15 : 0;
  return Math.max(0, base - length - crowd * 1.5 - (trump ? 0 : -0.05));
}

const BID_BLEND = 0.5;
export function estimateBid(hand, trump, players) {
  // Card-by-card odds miss the tricks low cards pick up late in big rounds, so blend
  // in a fair share of the tricks.
  const counted = hand.reduce((t, c) => t + winChance(c, hand, trump, players), 0);
  return Math.round(counted * (1 - BID_BLEND) + (hand.length / players) * BID_BLEND + counted * BID_BLEND * 0.3);
}

/** Suit with the most strength in hand (for picking trump after a turned-up Wizard). */
export function bestSuit(hand) {
  let best = 'S';
  let top = -1;
  for (const s of SUITS) {
    const cards = hand.filter((c) => !isSpecial(c) && c[1] === s);
    const v = cards.length * 3 + cards.reduce((t, c) => t + rankOf(c), 0) / 4;
    if (v > top) {
      top = v;
      best = s;
    }
  }
  return best;
}

const power = (c, trump) => (isWizard(c) ? 100 : isJester(c) ? -1 : (trump && c[1] === trump ? 50 : 0) + rankOf(c));

export function wizardBotDecision(state, seat) {
  const hand = state.hands[seat];
  if (state.phase === 'trump') return { type: 'trump', suit: bestSuit(hand) };

  if (state.phase === 'bid') {
    let bid = Math.max(0, Math.min(state.round, estimateBid(hand, state.trump, state.numPlayers)));
    const no = forbiddenBid(state, seat);
    if (no === bid) bid = bid > 0 ? bid - 1 : 1; // keep under when we can
    if (no === bid || bid > state.round) bid = Math.max(0, bid - 1);
    return { type: 'bid', bid };
  }

  // Play a card.
  const trick = state.trick.map((t) => t.card);
  const legal = legalCards(hand, trick);
  const needMore = state.won[seat] < state.bids[seat];
  const last = trick.length === state.numPlayers - 1;
  const wins = (c) => trickWinner([...trick, c], state.trump) === trick.length;
  const byPower = [...legal].sort((a, b) => power(a, state.trump) - power(b, state.trump));

  if (!trick.length) {
    // Leading: when we need tricks, lead our surest winner; otherwise our lowest card.
    if (needMore) {
      const sure = byPower.filter((c) => winChance(c, hand, state.trump, state.numPlayers) >= 0.7);
      if (sure.length) return { type: 'play', card: sure.at(-1) };
      return { type: 'play', card: byPower[0] };
    }
    const safe = byPower.filter((c) => !isWizard(c));
    return { type: 'play', card: (safe.length ? safe : byPower)[0] };
  }

  if (needMore) {
    const winners = byPower.filter(wins);
    if (winners.length) {
      // Last to play: the cheapest winner is a sure thing. Earlier: go a bit higher.
      const pick = last ? winners[0] : winners.find((c) => winChance(c, hand, state.trump, state.numPlayers) >= 0.5) ?? winners.at(-1);
      return { type: 'play', card: pick };
    }
    return { type: 'play', card: byPower[0] }; // can't win it: throw the least useful card
  }
  // Have enough: lose this trick with the highest card that still loses.
  const losers = byPower.filter((c) => !wins(c));
  if (losers.length) return { type: 'play', card: losers.at(-1) };
  return { type: 'play', card: byPower[0] };
}

export function wizardNextAutomatic(state, { pace = 1, rng = randomInt } = {}) {
  if (state.status !== 'playing') return null;
  const step = wizardPeek(state);
  if (step) {
    const delay = step === 'collect' ? WIZARD_DELAY.collect : step === 'round-end' ? WIZARD_DELAY.collect + 400 : WIZARD_DELAY['next-round'];
    return { kind: step, delay: Math.round(delay * pace), apply: (g) => wizardAutoStep(g, rng) };
  }
  if (state.turn == null || !state.players[state.turn].bot) return null;
  const seat = state.turn;
  const phase = state.phase;
  const count = state.trick.length;
  return {
    kind: 'bot-move',
    delay: Math.round(WIZARD_DELAY['bot-move'] * pace * (phase === 'bid' ? 1.1 : 0.7 + Math.random() * 0.6)),
    apply: (g) => {
      if (g.turn !== seat || g.phase !== phase || g.trick.length !== count || !g.players[seat].bot) return null;
      wizardAct(g, seat, wizardBotDecision(g, seat));
      return 'bot-move';
    },
  };
}
