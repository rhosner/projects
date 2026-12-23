import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  trucoDeck, strength, manilhaRank, envidoOf, florValue, hasFlor, handResult, beginHand,
  legalActions, isTrucoTurn, trucoAct, trucoAutoStep, trucoView, stakeOf,
} from '../src/truco.js';
import { trucoNextAutomatic, trucoBotSeat } from '../src/truco-bot.js';
import { GAMES, rematchSettings } from '../src/games.js';
import { computeStats } from '../src/stats.js';
import { turnNotifications } from '../src/push.js';

function seeded(seed) {
  let s = seed >>> 0;
  return (max) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}

/** A game on a chosen deal. Seat 0 leads (the last seat deals). */
function setup(type, dealt, { scores = [0, 0], vira = null, flor = false, bots = false } = {}) {
  const g = GAMES[type].create({ id: 'g', numPlayers: dealt.length, settings: { flor } });
  dealt.forEach((_, i) => GAMES[type].addPlayer(g, { id: `p${i}`, name: `P${i}`, tokenHash: 'x', bot: bots }, seeded(1)));
  Object.assign(g, { dealer: dealt.length - 1, scores: [...scores], prevScores: [...scores], dealt, vira, log: [] });
  beginHand(g);
  return g;
}
const run = (g) => { while (['trick', 'forced', 'flor'].includes(trucoAutoStep(structuredClone(g), () => 0))) trucoAutoStep(g, () => 0); };
const move = (g, seat, type, card) => { trucoAct(g, seat, { type, card }); run(g); };
const bad = (g, seat, type, card) => assert.throws(() => trucoAct(g, seat, { type, card }), { name: 'Error' });
const order = (type, cards, vira) => cards.map((c) => strength(type, c, vira));
const descending = (xs) => xs.every((x, i) => i === 0 || x < xs[i - 1]);

// --- cards --------------------------------------------------------------------
test('Argentine ranking', () => {
  assert.equal(new Set(trucoDeck()).size, 40);
  assert.ok(descending(order('truco-ar', ['AS', 'AC', '7S', '7D', '3H', '2C', 'AH', 'KS', 'QS', 'JS', '7H', '6S', '5S', '4S'])));
  assert.equal(strength('truco-ar', 'AH'), strength('truco-ar', 'AD'));
  assert.equal(strength('truco-ar', '7H'), strength('truco-ar', '7C'));
});

test('Paulista ranking and manilhas', () => {
  assert.deepEqual(['5S', '7S', 'JS', 'QS', '3S', '4S'].map(manilhaRank), ['6', 'Q', 'K', 'J', '4', '5']);
  assert.ok(descending(order('truco-br', ['KC', 'KH', 'KS', 'KD', '3S', '2S', 'AS', 'JS', 'QS', '7S', '6S', '5S', '4S'], 'JD')));
});

test('Envido and Flor values', () => {
  assert.equal(envidoOf(['7S', '6S', 'KD']).value, 33);
  assert.equal(envidoOf(['KS', 'QH', 'JD']).value, 0);
  assert.equal(envidoOf(['KS', 'QS', '7D']).value, 20);
  assert.equal(envidoOf(['7S', '5H', '2D']).value, 7);
  assert.equal(envidoOf(['6S', '3S', '2S']).value, 29, 'best two of three');
  assert.ok(hasFlor(['5S', '6S', '7S']));
  assert.equal(florValue(['5S', '6S', '7S']), 38);
  assert.equal(florValue(['AS', '3S', '5S']), 29);
});

test('hand result, including every kind of tie', () => {
  for (const [tricks, want] of [
    [[0], null], [[0, 0], 0], [[0, null], 0], [[0, 1], null], [[0, 1, 0], 0], [[0, 1, 1], 1], [[0, 1, null], 0],
    [[null], null], [[null, 1], 1], [[null, null], null], [[null, null, 1], 1], [[null, null, null], 'tie'],
  ]) assert.equal(handResult(tricks), want, JSON.stringify(tricks));
});

// --- Argentine betting -----------------------------------------------------------
test('Truco, Retruco, Vale cuatro: stakes, turns to raise, and refusals', () => {
  const deal = () => [['AS', '7S', '4H'], ['4S', '5S', '6H']];
  let g = setup('truco-ar', deal());
  bad(g, 1, 'truco');
  move(g, 0, 'truco');
  assert.ok(!isTrucoTurn(g, 0) && isTrucoTurn(g, 1));
  bad(g, 0, 'play', 'AS');
  move(g, 1, 'decline');
  assert.deepEqual(g.scores, [1, 0]);

  g = setup('truco-ar', deal());
  move(g, 0, 'truco');
  move(g, 1, 'accept');
  assert.equal(stakeOf(g), 2);
  assert.ok(!legalActions(g, 0).includes('truco'), 'the side that bet last cannot raise again');
  move(g, 0, 'play', '4H');
  move(g, 1, 'truco');
  move(g, 0, 'decline');
  assert.deepEqual(g.scores, [0, 2], 'refusing Retruco costs the accepted Truco');

  g = setup('truco-ar', deal());
  for (const [s, a] of [[0, 'truco'], [1, 'truco'], [0, 'truco']]) move(g, s, a);
  assert.ok(!legalActions(g, 1).includes('truco'), 'nothing above Vale cuatro');
  move(g, 1, 'accept');
  move(g, 0, 'play', 'AS');
  move(g, 1, 'play', '4S');
  move(g, 0, 'play', '7S');
  move(g, 1, 'play', '5S');
  assert.deepEqual(g.scores, [4, 0]);
});

test('Envido: raises, refusals, Falta, ties to the mano', () => {
  const deal = [['7S', '6S', '4H'], ['7H', '6H', '4S']]; // 33 each
  let g = setup('truco-ar', deal);
  move(g, 0, 'envido');
  move(g, 1, 'real');
  assert.ok(!legalActions(g, 0).includes('envido'), 'no Envido after Real envido');
  move(g, 0, 'real');
  move(g, 1, 'accept');
  assert.deepEqual(g.scores, [8, 0], '2 + 3 + 3, and the mano wins the tie');
  assert.ok(isTrucoTurn(g, 0) && !legalActions(g, 0).includes('envido'));

  g = setup('truco-ar', deal);
  move(g, 0, 'envido');
  move(g, 1, 'decline');
  assert.deepEqual(g.scores, [1, 0]);

  g = setup('truco-ar', deal);
  for (const [s, a] of [[0, 'envido'], [1, 'real'], [0, 'real'], [1, 'decline']]) move(g, s, a);
  assert.deepEqual(g.scores, [5, 0], 'refusing the last raise pays what was accepted');

  g = setup('truco-ar', deal, { scores: [12, 20] });
  move(g, 0, 'falta');
  assert.deepEqual(legalActions(g, 1), ['accept', 'decline']);
  move(g, 1, 'accept');
  assert.deepEqual(g.scores, [22, 20], 'Falta is what the leader needs');

  g = setup('truco-ar', deal, { scores: [20, 12] });
  move(g, 0, 'falta');
  move(g, 1, 'accept');
  assert.deepEqual([g.status, g.winner, g.phase], ['finished', 0, 'done']);
  assert.deepEqual(legalActions(g, 0), []);
});

test('Envido comes before answering Truco, and only before your first card', () => {
  let g = setup('truco-ar', [['7S', '6S', '4H'], ['5H', '6H', '4S']]);
  move(g, 0, 'truco');
  move(g, 1, 'envido');
  move(g, 0, 'accept');
  assert.deepEqual(g.scores, [2, 0]);
  assert.deepEqual(legalActions(g, 1), ['accept', 'decline', 'truco'], 'the Truco still needs an answer');

  g = setup('truco-ar', [['7S', '6S', '4H'], ['5H', '6H', '4S']]);
  move(g, 0, 'truco');
  move(g, 1, 'accept');
  assert.ok(!legalActions(g, 0).includes('envido'), 'too late once Truco is accepted');

  g = setup('truco-ar', [['7S', '6S', '4H'], ['5H', '6H', '4S']]);
  move(g, 0, 'play', '4H');
  assert.ok(legalActions(g, 1).includes('envido'));
  move(g, 1, 'truco');
  assert.ok(!legalActions(g, 0).includes('envido'), 'already played a card');
});

test('Envido announcements give away no more than they must', () => {
  // Values 28, 26, 31, 31: the example on pagat.com. Seat 2 wins on priority over seat 3.
  const g = setup('truco-ar', [['7S', 'AS', '4H'], ['6H', 'KH', '4S'], ['7D', '4D', 'KS'], ['7C', '4C', 'KD']]);
  move(g, 0, 'envido');
  move(g, 1, 'accept');
  const said = g.log.filter((e) => e.kind === 'call').slice(2).map((e) => [e.seat, e.calls[0].label]);
  assert.deepEqual(said, [[0, '28'], [1, 'Son buenas'], [3, '31'], [2, '31']]);
  assert.deepEqual([g.scores, g.envido.result.seat], [[2, 0], 2]);
});

test('three tied tricks: the mano wins in Argentina, nobody in Paulista', () => {
  for (const [type, want] of [['truco-ar', [1, 0]], ['truco-br', [0, 0]]]) {
    const g = setup(type, [['3S', '2S', 'KS'], ['3H', '2H', 'KH']], { vira: type === 'truco-br' ? '4D' : null });
    move(g, 0, 'play', '3S');
    move(g, 1, 'play', '3H');
    assert.equal(g.turn, 0, 'whoever led a tied trick leads again');
    move(g, 0, 'play', '2S');
    move(g, 1, 'play', '2H');
    if (g.phase === 'play' && legalActions(g, 0).length) move(g, 0, 'play', 'KS');
    if (g.phase === 'play' && legalActions(g, 1).length) move(g, 1, 'play', 'KH');
    assert.equal(g.phase, 'show', type);
    assert.deepEqual(g.scores, want, type);
  }
});

test('partners with equal top cards win the trick; the first of them leads', () => {
  const g = setup('truco-ar', [['4S', '5S', '6S'], ['3H', '5H', '6H'], ['4D', '5D', '6D'], ['3C', '5C', '6C']]);
  for (const [s, c] of [[0, '4S'], [1, '3H'], [2, '4D'], [3, '3C']]) move(g, s, 'play', c);
  assert.deepEqual([g.tricks[0].side, g.turn], [1, 1]);
});

// --- Flor --------------------------------------------------------------------------
test('Flor: announced automatically, cancels Envido, 3 points', () => {
  const g = setup('truco-ar', [['4S', '5S', '6S'], ['7H', '5H', '6D']], { flor: true });
  run(g);
  assert.deepEqual(g.scores, [3, 0]);
  assert.ok(isTrucoTurn(g, 0) && !legalActions(g, 0).includes('envido'));
  const off = setup('truco-ar', [['4S', '5S', '6S'], ['7H', '5H', '6D']]);
  assert.ok(legalActions(off, 0).includes('envido'), 'no Flor unless it is switched on');
});

test('Flor against Flor: compare, concede, and Contraflor al resto', () => {
  const deal = [['4S', '5S', '6S'], ['7H', '5H', '6H']]; // 35 v 38
  const start = (scores) => { const g = setup('truco-ar', deal, { flor: true, scores }); run(g); return g; };
  let g = start();
  assert.deepEqual([isTrucoTurn(g, 0), isTrucoTurn(g, 1)], [false, true]);
  move(g, 1, 'flor');
  move(g, 0, 'flor');
  assert.deepEqual(g.scores, [0, 6]);

  g = start();
  move(g, 1, 'flor-fold');
  assert.deepEqual(g.scores, [4, 0], '3 for the Flor and 1 for the surrender');

  g = start([23, 6]);
  move(g, 1, 'contraflor-resto');
  assert.deepEqual(legalActions(g, 0), ['flor-accept', 'flor-fold']);
  move(g, 0, 'flor-accept');
  assert.deepEqual(g.scores, [23, 19], 'the pagat.com example: 7 the leader needs + 6');
});

// --- Paulista ------------------------------------------------------------------------
test('Paulista stakes, and no raising past what you need', () => {
  const deal = [['4S', '5S', '6S'], ['7H', '5H', '6H']];
  let g = setup('truco-br', deal, { vira: 'AD' });
  assert.ok(!legalActions(g, 0).includes('envido'));
  const stakes = [];
  for (const s of [0, 1, 0, 1]) { move(g, s, 'truco'); stakes.push(trucoView(g, s).pending.worth); }
  assert.deepEqual(stakes, [3, 6, 9, 12]);
  move(g, 0, 'decline');
  assert.deepEqual(g.scores, [0, 9]);

  g = setup('truco-br', deal, { vira: 'AD', scores: [7, 5] });
  move(g, 0, 'truco');
  move(g, 1, 'truco');
  assert.deepEqual(legalActions(g, 0), ['accept', 'decline'], '6 already wins it for them');
});

test('Paulista face-down cards: not in the first trick, never win, never revealed', () => {
  const g = setup('truco-br', [['4S', '3S', '6S'], ['7H', '5H', '6H']], { vira: 'AD' });
  bad(g, 0, 'facedown', '3S');
  move(g, 0, 'play', '4S');
  move(g, 1, 'play', '5H');
  move(g, 1, 'play', '6H');
  move(g, 0, 'facedown', '3S');
  assert.deepEqual(g.scores, [0, 1]);
  assert.ok(!JSON.stringify([trucoView(g, 1), g.lastHand, g.log]).includes('3S'));
});

test('Paulista at 11: look, then play for 3 or give up 1; no Truco', () => {
  const deal = [['4S', '5S', '6S'], ['7H', '5H', '6H'], ['4D', '5D', '6D'], ['7C', '5C', '6C']];
  let g = setup('truco-br', deal, { vira: 'AD', scores: [11, 4] });
  assert.deepEqual(trucoView(g, 0).partnerHand, deal[2]);
  assert.equal(trucoView(g, 1).partnerHand, null);
  assert.deepEqual([0, 1, 2, 3].map((s) => isTrucoTurn(g, s)), [true, false, true, false]);
  move(g, 2, 'eleven-give');
  assert.deepEqual(g.scores, [11, 5]);

  g = setup('truco-br', deal, { vira: 'AD', scores: [11, 4] });
  move(g, 0, 'eleven-play');
  assert.equal(trucoView(g, 0).partnerHand, null, 'only while deciding');
  assert.equal(stakeOf(g), 3);
  for (const s of [0, 1, 2, 3]) {
    assert.ok(!legalActions(g, s).includes('truco'));
    move(g, s, 'play', deal[s][0]);
  }
});

test('iron hand at 11-11 is played blind and decides the game', () => {
  const g = setup('truco-br', [['3S', '3C', '4S'], ['7H', '5H', '6H']], { vira: 'JD', scores: [11, 11] });
  const v = trucoView(g, 0);
  assert.deepEqual([v.blind, v.hand, v.yourTurn], [true, [], false]);
  bad(g, 0, 'play', '3S');
  run(g);
  assert.deepEqual([g.status, g.winner, g.scores], ['finished', 0, [12, 11]]);
});

test('partners may look at each other’s cards only while answering a Truco', () => {
  const deal = [['4S', '5S', '6S'], ['7H', '5H', '6H'], ['4D', '5D', '6D'], ['7C', '5C', '6C']];
  const g = setup('truco-br', deal, { vira: 'AD' });
  move(g, 0, 'truco');
  assert.deepEqual([0, 1, 2, 3].map((s) => trucoView(g, s).partnerHand), [null, deal[3], null, deal[1]]);
  move(g, 3, 'accept');
  assert.equal(trucoView(g, 1).partnerHand, null);
});

// --- views, bots, stats, notifications -------------------------------------------------
test('a view never contains cards that seat cannot see', () => {
  const deal = [['4S', '5S', '6S'], ['7H', '5H', '6H'], ['4D', '5D', '6D'], ['7C', '5C', '6C']];
  for (const type of ['truco-ar', 'truco-br']) {
    const g = setup(type, deal, { vira: type === 'truco-br' ? 'AD' : null });
    for (const seat of [null, 0, 1, 2, 3]) {
      const text = JSON.stringify(trucoView(g, seat));
      deal.forEach((hand, s) => {
        for (const c of hand) assert.equal(text.includes(`"${c}"`), s === seat, `${type} seat ${seat} card ${c}`);
      });
    }
  }
});

test('a bot waits for its human teammate to answer', () => {
  const g = setup('truco-ar', [['4S', '5S', '6S'], ['7H', '5H', '6H'], ['4D', '5D', '6D'], ['7C', '5C', '6C']]);
  g.players[3].bot = true;
  move(g, 0, 'truco');
  assert.equal(trucoBotSeat(g), null);
  g.players[1].bot = true;
  assert.equal(trucoBotSeat(g), 1);
});

for (const [type, n, flor] of [['truco-ar', 2, false], ['truco-ar', 2, true], ['truco-ar', 4, true], ['truco-br', 2, false], ['truco-br', 4, false]]) {
  test(`all-bot games finish: ${type}, ${n} players${flor ? ', Flor' : ''}`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = seeded(seed * 7919 + n);
      const g = GAMES[type].create({ id: 'g', numPlayers: n, settings: { flor } });
      for (let i = 0; i < n; i++) GAMES[type].addPlayer(g, { id: `b${i}`, name: `B${i}`, tokenHash: '', bot: true }, rng);
      for (let guard = 0; g.status === 'playing'; guard++) {
        assert.ok(guard < 5000, 'game stalled');
        const step = trucoNextAutomatic(g, { rng });
        assert.ok(step, `nothing to do in phase ${g.phase}`);
        const before = [...g.scores];
        assert.ok(step.apply(g), `${step.kind} did nothing`);
        assert.ok(g.scores.every((s, i) => s >= before[i]), 'scores never go down');
      }
      assert.equal(g.scores[g.winner], type === 'truco-ar' ? 30 : 12);
      assert.ok(g.scores[1 - g.winner] < g.scores[g.winner]);
    }
  });
}

for (const type of ['truco-ar', 'truco-br']) {
  test(`the bot beats a random player: ${type}`, () => {
    let wins = 0;
    const N = 30;
    for (let seed = 1; seed <= N; seed++) {
      const rng = seeded(seed * 104729);
      const g = GAMES[type].create({ id: 'g', numPlayers: 2 });
      GAMES[type].addPlayer(g, { id: 'b', name: 'Bot', tokenHash: '', bot: true }, rng);
      GAMES[type].addPlayer(g, { id: 'r', name: 'Random', tokenHash: 'x' }, rng);
      while (g.status === 'playing') {
        const step = trucoNextAutomatic(g, { rng });
        if (step) { step.apply(g); continue; }
        const options = legalActions(g, 1);
        trucoAct(g, 1, { type: options[rng(options.length)], card: g.hands[1][rng(g.hands[1].length)] });
      }
      if (g.winner === 0) wins++;
    }
    assert.ok(wins >= N * 0.7, `bot won ${wins}/${N}`);
  });
}

test('bad set-ups are rejected; rematch keeps the settings', () => {
  assert.throws(() => GAMES['truco-ar'].create({ id: 'g', numPlayers: 3 }), /2 or 4/);
  assert.equal(GAMES['truco-br'].create({ id: 'g', numPlayers: 2, settings: { flor: true } }).settings.flor, false);
  const g = GAMES['truco-ar'].create({ id: 'g', numPlayers: 4, settings: { flor: true } });
  assert.deepEqual(rematchSettings(g), { flor: true });
});

test('leaderboard: both partners win, and Truco has no skunks', () => {
  const g = {
    type: 'truco-br', status: 'finished', numPlayers: 4, teams: true, winner: 1, scores: [3, 12], finishedAt: 1,
    players: ['Ann', 'Ben', 'Cat', 'Dev'].map((name) => ({ name, playerId: name })),
  };
  const s = Object.fromEntries(computeStats([g]).map((p) => [p.name, [p.wins, p.losses, p.skunks]]));
  assert.deepEqual(s, { Ann: [0, 1, 0], Ben: [1, 0, 0], Cat: [0, 1, 0], Dev: [1, 0, 0] });
});

test('notifications: who called what, and the final score', () => {
  const g = setup('truco-ar', [['7S', '6S', '4H'], ['7H', '6H', '4S']], { scores: [20, 12] });
  let before = structuredClone(g);
  move(g, 0, 'falta');
  assert.deepEqual(turnNotifications(before, g, 0), [
    { seat: 1, title: 'Your turn in Truco Argentino', body: 'P0 called Falta envido. Your answer?' },
  ]);
  before = structuredClone(g);
  move(g, 1, 'accept');
  assert.deepEqual(turnNotifications(before, g, 1), [
    { seat: 0, title: 'You won at Truco Argentino! 🏆', body: 'P0 reached 30.' },
  ]);
});
