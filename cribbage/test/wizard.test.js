import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWizard, addWizardPlayer, startWizard, wizardAct, wizardAutoStep, wizardView, wizardDeck,
  trickWinner, legalCards, leadSuit, roundScore, roundsFor, forbiddenBid,
} from '../src/wizard.js';
import { wizardNextAutomatic, wizardBotDecision } from '../src/wizard-bot.js';
import { computeStats } from '../src/stats.js';
import { turnNotifications } from '../src/push.js';


function table(n = 3, settings = {}) {
  const s = createWizard({ id: 'w', maxPlayers: n, settings });
  for (let i = 0; i < n; i++) addWizardPlayer(s, { id: `p${i}`, name: `P${i}`, playerId: `id${i}` }, () => 0);
  return s;
}

test('deck: 52 cards plus 4 Wizards and 4 Jesters; rounds are 60 / players', () => {
  const d = wizardDeck();
  assert.equal(d.length, 60);
  assert.equal(new Set(d).size, 60);
  assert.equal(d.filter((c) => c[0] === 'Z').length, 4);
  assert.equal(d.filter((c) => c[0] === 'N').length, 4);
  assert.deepEqual([3, 4, 5, 6].map(roundsFor), [20, 15, 12, 10]);
  assert.throws(() => createWizard({ id: 'x', maxPlayers: 2 }), /3 to 6/);
  assert.throws(() => createWizard({ id: 'x', maxPlayers: 7 }), /3 to 6/);
});

test('trick winner: first Wizard, then highest trump, then highest of the suit led; all Jesters: the first', () => {
  assert.equal(trickWinner(['KH', 'Z1', 'Z2'], 'S'), 1);
  assert.equal(trickWinner(['AH', '2S', 'KS'], 'S'), 2);
  assert.equal(trickWinner(['TH', 'AD', 'JH'], 'S'), 2, 'off-suit ace loses');
  assert.equal(trickWinner(['TH', 'AD', 'JH'], null), 2);
  assert.equal(trickWinner(['N1', '7C', 'KC'], 'H'), 2, 'Jester led: first suit card sets the suit');
  assert.equal(trickWinner(['N1', 'N2', 'N3'], 'H'), 0);
  assert.equal(trickWinner(['N1', 'N2', '2D'], 'H'), 2, 'any suit card beats Jesters');
  assert.equal(trickWinner(['AS', 'N1', 'Z3'], 'S'), 2, 'a Wizard beats the ace of trump');
});

test('following suit: must follow the suit led if you can; Wizards and Jesters always allowed', () => {
  const hand = ['3H', 'KS', 'Z1', 'N2'];
  assert.deepEqual(legalCards(hand, ['9H']).sort(), ['3H', 'N2', 'Z1'].sort());
  assert.deepEqual(legalCards(hand, ['9D']).sort(), hand.sort(), 'void in the suit: anything');
  assert.deepEqual(legalCards(hand, ['Z4', '9H']).sort(), hand.sort(), 'Wizard led: anything');
  assert.deepEqual(legalCards(hand, ['N4', 'KH']).sort(), ['3H', 'N2', 'Z1'].sort(), 'Jester led, then hearts: follow hearts');
  assert.deepEqual(legalCards(hand, ['N4']).sort(), hand.sort(), 'only a Jester so far: anything');
  assert.equal(leadSuit(['N1', 'N2']), null);
});

test('scoring: exact bid scores 20 + 10 per trick; a miss loses 10 per trick off', () => {
  assert.equal(roundScore(0, 0), 20);
  assert.equal(roundScore(3, 3), 50);
  assert.equal(roundScore(2, 0), -20);
  assert.equal(roundScore(1, 4), -30);
});

test('a round: trump from the turned card, bids left of dealer, tricks, scores, next deal', () => {
  const s = table(3);
  assert.equal(s.status, 'playing');
  assert.equal(s.round, 1);
  assert.equal(s.dealer, 0);
  // Set up a known hand: trump hearts.
  s.hands = [['5H'], ['KS'], ['2H']];
  s.trumpCard = '9H';
  s.trump = 'H';
  s.phase = 'bid';
  s.turn = 1;
  assert.throws(() => wizardAct(s, 0, { type: 'bid', bid: 0 }), /not your turn/);
  assert.throws(() => wizardAct(s, 1, { type: 'bid', bid: 2 }), /between 0 and 1/);
  wizardAct(s, 1, { type: 'bid', bid: 1 });
  wizardAct(s, 2, { type: 'bid', bid: 0 });
  wizardAct(s, 0, { type: 'bid', bid: 1 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1, 'left of the dealer leads');
  wizardAct(s, 1, { type: 'play', card: 'KS' });
  assert.throws(() => wizardAct(s, 2, { type: 'play', card: 'AS' }), /not in your hand/);
  wizardAct(s, 2, { type: 'play', card: '2H' });
  wizardAct(s, 0, { type: 'play', card: '5H' });
  assert.equal(s.phase, 'trick');
  assert.equal(s.trickWinner, 0, '5 of trump beats 2 of trump and the king of spades');
  assert.equal(wizardAutoStep(s, () => 0), 'round-end');
  assert.deepEqual(s.won, [1, 0, 0]);
  assert.deepEqual(s.scores, [30, -10, 20]);
  assert.equal(s.phase, 'roundover');
  assert.equal(wizardAutoStep(s, () => 0), 'next-round');
  assert.equal(s.round, 2);
  assert.equal(s.dealer, 1, 'deal passes left');
  assert.ok(s.hands.every((h) => h.length === 2));
});

test('must follow suit when able, enforced on play', () => {
  const s = table(3);
  s.round = 2;
  s.hands = [['3H', 'KS'], ['9H', 'AS'], ['N1', '2C']];
  s.trump = 'C';
  s.phase = 'play';
  s.bids = [1, 1, 0];
  s.turn = 1;
  wizardAct(s, 1, { type: 'play', card: '9H' });
  wizardAct(s, 2, { type: 'play', card: 'N1' });
  assert.throws(() => wizardAct(s, 0, { type: 'play', card: 'KS' }), /Follow hearts/);
  wizardAct(s, 0, { type: 'play', card: '3H' });
  assert.equal(s.trickWinner, 1);
});

test('a turned-up Wizard lets the dealer pick trump; a Jester or the last round means no trump', () => {
  const s = table(3);
  s.trumpCard = 'Z2';
  s.trump = null;
  s.phase = 'trump';
  s.turn = s.dealer;
  const v = wizardView(s, s.dealer);
  assert.equal(v.yourTurn, true);
  assert.throws(() => wizardAct(s, s.dealer, { type: 'trump', suit: 'X' }), /Pick a suit/);
  wizardAct(s, s.dealer, { type: 'trump', suit: 'D' });
  assert.equal(s.trump, 'D');
  assert.equal(s.phase, 'bid');
  assert.equal(s.turn, (s.dealer + 1) % 3);

  // Last round: every card dealt, nothing turned up.
  const t = table(3);
  t.round = 19;
  t.phase = 'roundover';
  wizardAutoStep(t, () => 0);
  assert.equal(t.round, 20);
  assert.equal(t.trumpCard, null);
  assert.equal(t.trump, null);
  assert.ok(t.hands.every((h) => h.length === 20));
});

test('"bids can\'t add up": the last bidder may not make the total equal the tricks', () => {
  const s = table(3, { noEvenBids: true });
  s.round = 3;
  s.hands = [['2H', '3H', '4H'], ['2S', '3S', '4S'], ['2D', '3D', '4D']];
  s.phase = 'bid';
  s.turn = 1;
  s.bids = [null, null, null];
  wizardAct(s, 1, { type: 'bid', bid: 1 });
  assert.equal(forbiddenBid(s, 2), null, 'only the last bidder is limited');
  wizardAct(s, 2, { type: 'bid', bid: 1 });
  assert.equal(forbiddenBid(s, 0), 1);
  assert.equal(wizardView(s, 0).forbiddenBid, 1);
  assert.throws(() => wizardAct(s, 0, { type: 'bid', bid: 1 }), /can’t add up to 3/);
  wizardAct(s, 0, { type: 'bid', bid: 2 });
  assert.equal(s.phase, 'play');

  // Already over: no bid is forbidden.
  const o = table(3, { noEvenBids: true });
  o.round = 2;
  o.phase = 'bid';
  o.turn = 1;
  o.bids = [null, null, null];
  wizardAct(o, 1, { type: 'bid', bid: 2 });
  wizardAct(o, 2, { type: 'bid', bid: 1 });
  assert.equal(forbiddenBid(o, 0), null);

  // Off by default.
  const d = table(3);
  d.round = 1;
  d.phase = 'bid';
  d.turn = 1;
  d.bids = [null, null, null];
  wizardAct(d, 1, { type: 'bid', bid: 0 });
  wizardAct(d, 2, { type: 'bid', bid: 0 });
  assert.equal(forbiddenBid(d, 0), null);
  wizardAct(d, 0, { type: 'bid', bid: 1 });
});

test('views keep hands private and list only legal cards', () => {
  const s = table(4);
  s.round = 2;
  s.hands = [['2H', '3H'], ['4S', '5S'], ['6D', 'Z1'], ['N1', '7C']];
  s.trumpCard = '9C';
  s.trump = 'C';
  s.phase = 'play';
  s.bids = [0, 1, 1, 0];
  s.turn = 1;
  const v1 = wizardView(s, 1);
  assert.deepEqual(v1.hand, ['4S', '5S']);
  const json = JSON.stringify({ ...v1, log: [] });
  for (const c of [...s.hands[0], ...s.hands[2], ...s.hands[3]]) assert.ok(!json.includes(`"${c}"`), `leaks ${c}`);
  assert.equal(v1.players[2].cardCount, 2);
  assert.deepEqual(v1.legal, ['4S', '5S']);
  assert.deepEqual(wizardView(s, 2).legal, [], 'not your turn: nothing to play');
  const watcher = wizardView(s, null);
  assert.deepEqual(watcher.hand, []);
});

test('game end: highest total wins, a tie for first is shared and both get credit', () => {
  const s = table(3);
  s.round = s.totalRounds;
  s.scores = [120, 120, 80];
  s.phase = 'roundover';
  assert.equal(wizardAutoStep(s), 'finish');
  assert.equal(s.status, 'finished');
  assert.deepEqual(s.winners, [0, 1]);
  assert.deepEqual(s.players.map((p) => p.place), [1, 1, 3]);
  const stats = computeStats([s]);
  const by = Object.fromEntries(stats.map((p) => [p.id, p]));
  assert.equal(by.id0.wins, 1);
  assert.equal(by.id1.wins, 1);
  assert.equal(by.id2.losses, 1);
  const vs = by.id0.opponents.find((o) => o.name === 'P1');
  assert.deepEqual([vs.wins, vs.losses], [0, 0], 'a tie is no result between the tied players');
  const notes = turnNotifications({ ...structuredClone(s), status: 'playing' }, s, 0);
  assert.equal(notes.length, 2);
  assert.match(notes.find((n) => n.seat === 1).title, /You won at Wizard/);
  assert.match(notes.find((n) => n.seat === 2).body, /P0 & P1 share the win/);
});

test('notifications: your bid, your lead, and trump choice', () => {
  const s = table(3);
  s.phase = 'bid';
  s.turn = 1;
  const before = structuredClone(s);
  before.turn = 2;
  const n = turnNotifications(before, s, 2);
  assert.equal(n.length, 1);
  assert.equal(n[0].seat, 1);
  assert.match(n[0].title, /Round 1: your bid/);
});

test('bots play whole games at every table size, with and without the bids rule', () => {
  for (const [n, rule] of [[3, false], [4, true], [5, false], [6, true]]) {
    const s = createWizard({ id: 'b', maxPlayers: n, settings: { noEvenBids: rule } });
    for (let i = 0; i < n; i++) addWizardPlayer(s, { id: i, name: `B${i}`, bot: true });
    let steps = 0;
    while (s.status !== 'finished') {
      const step = wizardNextAutomatic(s);
      assert.ok(step, `stuck in ${s.phase}`);
      step.apply(s);
      assert.ok(++steps < 20000);
      if (rule && s.phase === 'play' && s.trickNo === 0 && s.trick.length === 0) {
        assert.notEqual(s.bids.reduce((t, b) => t + b, 0), s.round, 'bids added up');
      }
    }
    assert.equal(s.history.length, roundsFor(n));
    assert.ok(s.winners.length >= 1);
    for (const h of s.history) assert.equal(h.won.reduce((t, w) => t + w, 0), h.round, 'every trick is won by someone');
  }
});

test('bot: takes a sure trick when it needs one, ducks when it has enough', () => {
  const s = table(3);
  s.round = 2;
  s.trump = 'S';
  s.phase = 'play';
  s.bids = [1, 0, 0];
  s.won = [0, 0, 0];
  s.hands = [['Z1', '3H'], ['2C', '9H'], ['AS', '4C']];
  s.trick = [{ seat: 1, card: '9H' }, { seat: 2, card: 'KH' }];
  s.hands[2] = ['AS'];
  s.turn = 0;
  assert.deepEqual(wizardBotDecision(s, 0), { type: 'play', card: 'Z1' }, 'needs a trick: plays the Wizard');
  s.bids[0] = 0;
  assert.deepEqual(wizardBotDecision(s, 0), { type: 'play', card: '3H' }, 'wants none: follows low');
});
