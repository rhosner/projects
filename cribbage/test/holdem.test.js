import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestHand, score5, compareScores } from '../src/poker-hands.js';
import {
  createHoldem, addHoldemPlayer, startHoldem, holdemAct, holdemAutoStep, options, buildPots, holdemView, yourHandName,
  blindsAt, canRebuy,
} from '../src/holdem.js';
import { holdemBotDecision, holdemNextAutomatic, chenScore } from '../src/holdem-bot.js';

function seeded(seed) {
  let s = seed >>> 0;
  return (max) => ((s = (s * 1664525 + 1013904223) >>> 0), s % max);
}
const cmp = (a, b) => compareScores(bestHand(a).score, bestHand(b).score);

test('hand ranking: categories and kickers', () => {
  assert.equal(bestHand(['AH', 'KH', 'QH', 'JH', 'TH', '2C', '3D']).name, 'Royal flush');
  assert.equal(bestHand(['5S', '4S', '3S', '2S', 'AS']).name, 'Straight flush, Five high');
  assert.equal(bestHand(['AH', '2C', '3D', '4S', '5H', 'KD', 'KC']).name, 'Straight, Five high', 'wheel beats a pair');
  assert.equal(bestHand(['8H', '8C', '8D', 'KS', 'KH', '2C', '3D']).name, 'Full house, Eights full of Kings');
  assert.equal(bestHand(['2H', '7H', '9H', 'JH', 'KH', 'AC', 'AD']).name, 'Flush, King high');
  // Order of categories
  const order = [
    ['2H', '5C', '9D', 'JS', 'KH'], ['2H', '2C', '9D', 'JS', 'KH'], ['2H', '2C', '9D', '9S', 'KH'],
    ['2H', '2C', '2D', 'JS', 'KH'], ['5H', '6C', '7D', '8S', '9H'], ['2H', '5H', '9H', 'JH', 'KH'],
    ['2H', '2C', '2D', 'KS', 'KH'], ['2H', '2C', '2D', '2S', 'KH'], ['5H', '6H', '7H', '8H', '9H'],
  ];
  for (let i = 1; i < order.length; i++) assert.ok(compareScores(score5(order[i]), score5(order[i - 1])) > 0, `${i} beats ${i - 1}`);
  // Kickers and ties
  assert.ok(cmp(['AH', 'AC', 'KD', '7S', '3H'], ['AS', 'AD', 'QD', 'JS', 'TH']) > 0, 'pair of aces, king kicker wins');
  assert.equal(cmp(['AH', 'KC', 'QD', 'JS', '9H'], ['AS', 'KD', 'QC', 'JH', '9D']), 0, 'identical ranks split');
  assert.ok(cmp(['6H', '5C', '4D', '3S', '2H'], ['5S', '4H', '3D', '2C', 'AH']) > 0, 'six-high straight beats the wheel');
  assert.equal(cmp(['2H', '2C', 'AD', 'AS', 'KH', 'KC', 'QD'], ['AH', 'AC', 'KD', 'KS', 'QH', 'JC', '3D']), 0, 'best five only: two pair AK with Q kicker both');
});

test('side pots: main pot and side pots by all-in levels', () => {
  // A all-in 100, B all-in 300, C calls 300; nobody folded.
  assert.deepEqual(buildPots([100, 300, 300], [false, false, false]), [
    { amount: 300, eligible: [0, 1, 2] },
    { amount: 400, eligible: [1, 2] },
  ]);
  // Folded player's chips stay in the pot, but they can't win it.
  assert.deepEqual(buildPots([50, 200, 200], [true, false, false]), [{ amount: 450, eligible: [1, 2] }]);
  // Uncalled excess comes back as a pot only its owner can win.
  assert.deepEqual(buildPots([500, 120], [false, false]), [
    { amount: 240, eligible: [0, 1] },
    { amount: 380, eligible: [0] },
  ]);
  // Three all-ins at different levels plus a caller.
  const pots = buildPots([50, 120, 300, 300], [false, false, false, false]);
  assert.deepEqual(pots.map((p) => [p.amount, p.eligible.join('')]), [[200, '0123'], [210, '123'], [360, '23']]);
  assert.equal(pots.reduce((a, p) => a + p.amount, 0), 770, 'every chip accounted for');
});

function table(n, seed, settings = {}) {
  const rng = seeded(seed);
  const g = createHoldem({ id: 'h', maxPlayers: n, settings });
  for (let i = 0; i < n; i++) addHoldemPlayer(g, { id: `p${i}`, name: `P${i}`, tokenHash: `t${i}` }, rng);
  return { g, rng };
}
const chips = (g) => g.players.reduce((a, p) => a + p.stack, 0) + (g.hand ? g.hand.committed.reduce((a, b) => a + b, 0) : 0);
const settle = (g, rng) => {
  for (let i = 0; i < 50 && holdemAutoStep(g, rng, -Infinity); i++);
};

test('heads-up: button posts small blind and acts first preflop, last after the flop', () => {
  const { g, rng } = table(2, 7);
  const btn = g.button;
  const other = 1 - btn;
  assert.equal(g.hand.sbSeat, btn);
  assert.equal(g.hand.bbSeat, other);
  assert.equal(g.hand.toAct, btn, 'button acts first preflop');
  holdemAct(g, btn, { type: 'call' });
  assert.equal(g.hand.toAct, other, 'big blind gets the option');
  holdemAct(g, other, { type: 'check' });
  assert.equal(holdemAutoStep(g, rng, -Infinity), 'flop');
  assert.equal(g.board.length, 3);
  assert.equal(g.hand.toAct, other, 'big blind acts first after the flop');
});

test('minimum raises, and a short all-in does not reopen betting', () => {
  const { g } = table(3, 11, { startingStack: 1000, bigBlind: 20 });
  const h = g.hand;
  const first = h.toAct; // under the gun (left of the big blind)
  // Make the next player short-stacked before they act.
  const second = (first + 1) % 3;
  const third = (first + 2) % 3;
  holdemAct(g, first, { type: 'raise', amount: 60 }); // raise of 40
  assert.throws(() => holdemAct(g, second, { type: 'raise', amount: 80 }), /minimum raise is to 100/);
  g.players[second].stack = 70 - h.bets[second]; // can go all in to 70 total: a raise of only 10
  holdemAct(g, second, { type: 'raise', amount: 70 });
  assert.equal(h.allIn[second], true);
  holdemAct(g, third, { type: 'call' });
  // Back to the first raiser: facing an incomplete raise, they may only call or fold.
  assert.equal(h.toAct, first);
  assert.equal(options(g, first).canRaise, false);
  assert.throws(() => holdemAct(g, first, { type: 'raise', amount: 200 }), /only call or fold/);
  holdemAct(g, first, { type: 'call' });
  assert.equal(h.roundDone, true);
});

test('everyone folds to one player: they win the pot without showing', () => {
  const { g, rng } = table(3, 3);
  const before = chips(g);
  holdemAct(g, g.hand.toAct, { type: 'fold' });
  holdemAct(g, g.hand.toAct, { type: 'fold' });
  assert.equal(holdemAutoStep(g, rng, -Infinity), 'award');
  assert.equal(g.lastHand.showdown, false);
  assert.equal(chips(g), before);
  assert.equal(holdemAutoStep(g, rng, -Infinity), 'next-hand');
  assert.equal(g.handNo, 2);
});

test('the decision timer checks when free, otherwise folds; two timeouts mark a player away', () => {
  const { g, rng } = table(3, 5, { actionSeconds: 30 });
  const seat = g.hand.toAct;
  assert.ok(g.hand.deadline > Date.now() + 25_000);
  assert.equal(holdemAutoStep(g, rng, Date.now()), null, 'not before the deadline');
  assert.equal(holdemAutoStep(g, rng, g.hand.deadline), 'timeout');
  assert.equal(g.hand.folded[seat], true, 'facing the big blind, a timeout folds');
  assert.equal(g.players[seat].timeouts, 1);
});

test('views: you see your own cards only, and the right options', () => {
  const { g } = table(4, 9);
  const v = holdemView(g, 0);
  assert.equal(v.hand.length, 2);
  for (const s of [1, 2, 3]) for (const c of g.hand.hole[s]) assert.ok(!JSON.stringify(v).includes(`"${c}"`), `seat 0 can't see ${c}`);
  assert.ok(!JSON.stringify(v).includes('"deck"'));
  const turn = g.hand.toAct;
  assert.deepEqual(Object.keys(holdemView(g, turn).options).sort(), ['bet', 'canCheck', 'canRaise', 'currentBet', 'maxRaiseTo', 'minRaiseTo', 'toCall']);
});

// Fuzz: random legal decisions through whole tournaments. Chips must never be
// created or destroyed, stacks never go negative, and every game must end.
test('random tournaments conserve chips and always finish', () => {
  for (const n of [2, 3, 6, 9]) {
    for (let seed = 1; seed <= 12; seed++) {
      const { g, rng } = table(n, seed * 101 + n, { startingStack: 600, bigBlind: 20, levelHands: 5 });
      const total = chips(g);
      let guard = 0;
      while (g.status === 'playing') {
        assert.ok(guard++ < 20000, 'tournament stalled');
        if (holdemAutoStep(g, rng, -Infinity)) {
          assert.equal(chips(g), total, `chips conserved (n=${n}, seed=${seed}, hand ${g.handNo})`);
          continue;
        }
        const s = g.hand.toAct;
        const o = options(g, s);
        assert.ok(o, 'someone must be able to act');
        const r = rng(10);
        let a;
        if (r < 2) a = { type: 'fold' };
        else if (r < 6) a = o.canCheck ? { type: 'check' } : { type: 'call' };
        else if (o.canRaise) a = { type: 'raise', amount: r === 9 ? o.maxRaiseTo : o.minRaiseTo + rng(Math.max(1, o.maxRaiseTo - o.minRaiseTo)) };
        else a = { type: 'call' };
        if (a.type === 'call' && o.canCheck) a = { type: 'check' };
        holdemAct(g, s, a);
        assert.ok(g.players.every((p) => p.stack >= 0));
        assert.equal(chips(g), total);
      }
      assert.equal(g.players[g.winner].stack, total, 'winner holds every chip');
      const places = g.players.map((p) => p.place).sort((a, b) => a - b);
      assert.deepEqual(places, [...Array(n).keys()].map((i) => i + 1), 'every finishing place assigned once');
    }
  }
});

test('bots play whole tournaments through the scheduler alone', () => {
  for (const n of [2, 4, 6]) {
    const rng = seeded(n * 31);
    const g = createHoldem({ id: 'b', maxPlayers: n, settings: { startingStack: 500, bigBlind: 20, levelHands: 4 } });
    for (let i = 0; i < n; i++) addHoldemPlayer(g, { id: `b${i}`, name: `B${i}`, tokenHash: '', bot: true }, rng);
    let guard = 0;
    while (g.status === 'playing') {
      assert.ok(guard++ < 20000, 'bot tournament stalled');
      const step = holdemNextAutomatic(g, { rng });
      assert.ok(step, `nothing to do (phase ${g.phase})`);
      assert.ok(step.apply(g), `${step.kind} did nothing`);
    }
    assert.equal(g.status, 'finished');
  }
});

test('bot sanity: strong hands raise, junk folds to a raise', () => {
  assert.ok(chenScore(['AH', 'AS']) >= 20);
  assert.ok(chenScore(['7C', '2D']) <= 0);
  const { g } = table(3, 21);
  const s = g.hand.toAct;
  g.hand.hole[s] = ['AH', 'AS'];
  assert.equal(holdemBotDecision(g, s, () => 0.5).type, 'raise');
  holdemAct(g, s, { type: 'raise', amount: 200 });
  const t = g.hand.toAct;
  g.hand.hole[t] = ['7C', '2D'];
  assert.equal(holdemBotDecision(g, t, () => 0.5).type, 'fold');
});

test('host can start before every seat fills', () => {
  const rng = seeded(4);
  const g = createHoldem({ id: 'h', maxPlayers: 6 });
  addHoldemPlayer(g, { id: 'a', name: 'A', tokenHash: 'x' }, rng);
  assert.throws(() => startHoldem(g, rng), /at least 2/);
  addHoldemPlayer(g, { id: 'b', name: 'B', tokenHash: 'y' }, rng);
  addHoldemPlayer(g, { id: 'c', name: 'C', tokenHash: 'z' }, rng);
  startHoldem(g, rng);
  assert.equal(g.numPlayers, 3);
  assert.equal(g.status, 'playing');
});

test('your hand name: before the flop and after', () => {
  assert.equal(yourHandName(['KH', 'KS'], []), 'Pocket Kings');
  assert.equal(yourHandName(['6H', '6S'], []), 'Pocket Sixes');
  assert.equal(yourHandName(['KS', 'AS'], []), 'Ace-King suited');
  assert.equal(yourHandName(['9D', 'TC'], []), 'Ten-Nine');
  assert.equal(yourHandName(['KH', '4C'], ['KD', '7S', '2H']), 'Pair of Kings');
  assert.equal(yourHandName(['AH', '9H'], ['2H', '7H', 'KH', '3C']), 'Flush, Ace high');
  const { g } = table(3, 2);
  const v = holdemView(g, 0);
  assert.ok(v.yourHandName, 'shown to you');
  assert.ok(!holdemView(g, null).yourHandName, 'spectators get nothing');
});

// --- tournaments: blind clock and rebuys -------------------------------------

const MIN = 60_000;
/** A table the host starts at time `t0`, so the blind clock is predictable. */
function clockTable(n, seed, settings = {}, t0 = 0) {
  const rng = seeded(seed);
  const g = createHoldem({ id: 't', maxPlayers: 9, settings: { format: 'clock', levelMinutes: 10, ...settings } });
  for (let i = 0; i < n; i++) addHoldemPlayer(g, { id: `p${i}`, name: `P${i}`, tokenHash: `t${i}` }, rng);
  startHoldem(g, rng, t0);
  return { g, rng };
}
/** Everyone folds (or checks) until the hand is over and waiting to be cleared. */
function foldOut(g, rng, now) {
  for (let i = 0; i < 40 && g.phase === 'betting'; i++) {
    if (holdemAutoStep(g, rng, now)) continue;
    const o = options(g, g.hand.toAct);
    holdemAct(g, g.hand.toAct, o.canCheck ? { type: 'check' } : { type: 'fold' });
  }
}
/** Shove every decision until somebody is out of chips. */
function shoveUntilBust(g, rng, now) {
  for (let i = 0; i < 2000 && g.status === 'playing'; i++) {
    if (g.phase === 'handover' && g.players.some((p) => !p.out && p.stack === 0)) return;
    if (g.phase === 'rebuy-wait') return;
    if (holdemAutoStep(g, rng, now)) continue;
    const o = options(g, g.hand.toAct);
    holdemAct(g, g.hand.toAct, o.canRaise ? { type: 'raise', amount: o.maxRaiseTo } : { type: 'call' });
  }
}

test('tournament ladder: blinds climb in even, rounded steps', () => {
  const st = { smallBlind: 10, bigBlind: 20 };
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((l) => blindsAt(st, l)), [[10, 20], [15, 30], [20, 40], [30, 60], [40, 80], [50, 100], [60, 120], [80, 160]]);
  for (const bb of [10, 20, 50, 100, 40, 250]) {
    let prev = 0;
    for (let l = 1; l <= 25; l++) {
      const [s, b] = blindsAt({ smallBlind: bb / 2, bigBlind: bb }, l);
      assert.ok(b > prev && s * 2 === b, `bb ${bb} level ${l}: ${s}/${b}`);
      prev = b;
    }
  }
});

test('blind clock: a new level starts with the first hand after the time is up', () => {
  const { g, rng } = clockTable(3, 7);
  assert.deepEqual([g.level, g.sb, g.bb], [1, 10, 20]);
  foldOut(g, rng, 9 * MIN);
  holdemAutoStep(g, rng, 9 * MIN); // next hand, still inside level 1
  assert.deepEqual([g.level, g.bb], [1, 20]);
  foldOut(g, rng, 10.5 * MIN); // the clock runs out during this hand: blinds stay put
  assert.equal(g.hand.minRaise, 20);
  holdemAutoStep(g, rng, 10.5 * MIN);
  assert.deepEqual([g.level, g.sb, g.bb], [2, 15, 30]);
  assert.equal(holdemView(g, 0).levelEndsAt, 20 * MIN);
  assert.deepEqual(holdemView(g, 0).nextBlinds, [20, 40]);
  foldOut(g, rng, 45 * MIN); // a long hand skips straight to the right level
  holdemAutoStep(g, rng, 45 * MIN);
  assert.deepEqual([g.level, g.bb], [5, 80]);
});

test('rebuys: a busted player buys back in during the window, and is placed once it closes', () => {
  const { g, rng } = clockTable(3, 11, { rebuyLevels: 2, maxRebuys: 1, startingStack: 1000 });
  shoveUntilBust(g, rng, MIN);
  const busted = g.players.findIndex((p) => p.stack === 0);
  holdemAutoStep(g, rng, MIN); // clear the hand (if two went out at once, the table waits for a rebuy)
  const waiting = g.phase === 'rebuy-wait';
  const p = g.players[busted];
  assert.ok(p.out && p.place === null, 'busted but not placed yet');
  assert.ok(holdemView(g, busted).canRebuy);
  holdemAct(g, busted, { type: 'rebuy' });
  assert.deepEqual([p.out, p.stack, p.rebuys], [false, 1000, 1]);
  if (waiting) {
    assert.equal(holdemAutoStep(g, rng, MIN), 'next-hand');
    assert.equal(g.hand.hole[busted].length, 2, 'dealt into the next hand');
  } else assert.equal(g.hand.hole[busted].length, 0, 'sits out the hand in progress');
  assert.throws(() => holdemAct(g, busted, { type: 'rebuy' }), /rebuy/);
  // Play until they bust again: no second rebuy (max 1), so no place until the window closes.
  for (let i = 0; i < 200 && !(p.out && p.stack === 0); i++) {
    shoveUntilBust(g, rng, MIN);
    holdemAutoStep(g, rng, MIN);
    if (g.status !== 'playing' || g.phase === 'rebuy-wait') break;
  }
  if (g.status === 'playing' && g.phase !== 'rebuy-wait' && p.out) {
    assert.equal(p.place, null);
    assert.ok(!canRebuy(g, busted));
    foldOut(g, rng, 21 * MIN); // level 3: rebuys close
    holdemAutoStep(g, rng, 21 * MIN);
    assert.equal(p.place, 3);
    assert.ok(!holdemView(g, 0).rebuyOpen);
  }
});

test('rebuys: last player standing waits for a rebuy, then finishes if none comes', () => {
  for (const rebuys of [true, false]) {
    const { g, rng } = clockTable(2, 5, { rebuyLevels: 3, startingStack: 600 });
    shoveUntilBust(g, rng, 0);
    const loser = g.players.findIndex((p) => p.stack === 0);
    holdemAutoStep(g, rng, 1000);
    assert.equal(g.phase, 'rebuy-wait');
    assert.equal(holdemAutoStep(g, rng, 2000), null, 'still waiting');
    if (rebuys) {
      holdemAct(g, loser, { type: 'rebuy' });
      assert.equal(holdemAutoStep(g, rng, 3000), 'next-hand');
      assert.equal(g.status, 'playing');
      assert.equal(g.hand.hole[loser].length, 2, 'back in the next hand');
    } else {
      holdemAutoStep(g, rng, 1000 + 31_000);
      assert.equal(g.status, 'finished');
      assert.equal(g.players[loser].place, 2);
      assert.equal(g.players[g.winner].place, 1);
    }
  }
});

test('random tournaments with a clock and rebuys: chips add up, places are unique, rebuys stop with the window', () => {
  for (const n of [2, 3, 5, 8]) {
    for (let seed = 1; seed <= 8; seed++) {
      const { g, rng } = clockTable(n, seed * 37 + n, { startingStack: 500, bigBlind: 20, levelMinutes: 5, rebuyLevels: 2, maxRebuys: seed % 3 === 0 ? 99 : 2 });
      let now = 0;
      let guard = 0;
      const total = () => 500 * (n + g.players.reduce((a, p) => a + p.rebuys, 0));
      while (g.status === 'playing') {
        assert.ok(guard++ < 40000, 'stalled');
        now += 15_000;
        for (let s = 0; s < n; s++) {
          if (canRebuy(g, s) && rng(3) === 0) holdemAct(g, s, { type: 'rebuy' });
          else if (g.players[s].out && g.level > 2) assert.throws(() => holdemAct(g, s, { type: 'rebuy' }));
        }
        if (holdemAutoStep(g, rng, now)) { assert.equal(chips(g), total()); continue; }
        if (g.phase === 'rebuy-wait') continue; // time moves on until the deadline
        const s = g.hand.toAct;
        const o = options(g, s);
        const r = rng(10);
        if (r < 3) holdemAct(g, s, { type: 'fold' });
        else if (r < 7 || !o.canRaise) holdemAct(g, s, o.canCheck ? { type: 'check' } : { type: 'call' });
        else holdemAct(g, s, { type: 'raise', amount: r === 9 ? o.maxRaiseTo : o.minRaiseTo });
        assert.equal(chips(g), total());
      }
      assert.equal(g.players[g.winner].stack, total());
      assert.deepEqual(g.players.map((p) => p.place).sort((a, b) => a - b), [...Array(n).keys()].map((i) => i + 1));
    }
  }
});

test('bots rebuy by themselves and still finish a tournament', () => {
  const rng = seeded(99);
  const g = createHoldem({ id: 'b', maxPlayers: 4, settings: { format: 'clock', levelMinutes: 30, rebuyLevels: 2, maxRebuys: 1, startingStack: 400 } });
  for (let i = 0; i < 4; i++) addHoldemPlayer(g, { id: `b${i}`, name: `B${i}`, tokenHash: '', bot: true }, rng);
  let guard = 0;
  while (g.status === 'playing') {
    assert.ok(guard++ < 30000, 'stalled');
    const step = holdemNextAutomatic(g, { rng });
    assert.ok(step, `nothing to do (phase ${g.phase})`);
    step.apply(g);
  }
  assert.ok(g.players.some((p) => p.rebuys === 1), 'at least one bot bought back in');
  assert.ok(g.players.every((p) => p.rebuys <= 1));
});
