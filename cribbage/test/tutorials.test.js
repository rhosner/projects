import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TUTORIALS } from '../public/tutorials.js';
import { scoreHand, scorePegging, valueOf, newDeck } from '../src/engine.js';
import { handValue } from '../src/thirtyone.js';
import { score5, compareScores, HAND_NAMES } from '../src/poker-hands.js';
import { strength, envidoOf, florValue, hasFlor, TRUCO } from '../src/truco.js';
import { wizardDeck, trickWinner } from '../src/wizard.js';

const rowsOf = (type) => TUTORIALS[type].flatMap((s) => s.rows ?? []);
const total = (r) => (typeof r === 'number' ? r : r.total ?? r.points ?? (r.items ?? r).reduce((t, i) => t + i.points, 0));

test('every game in the app has a tutorial, with real cards and no repeats in an example', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const games = [...app.matchAll(/data-game="([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(Object.keys(TUTORIALS).sort(), games.sort());
  for (const type of games) {
    const deck = new Set(type === 'wizard' ? wizardDeck() : newDeck());
    assert.ok(TUTORIALS[type].length >= 3, type);
    for (const s of TUTORIALS[type]) assert.ok(s.title && s.body, type);
    for (const { cards } of rowsOf(type)) {
      const real = cards.filter((c) => c !== '+' && c !== '>');
      assert.ok(real.every((c) => deck.has(c)), cards.join(' '));
      assert.equal(new Set(real).size, real.length, cards.join(' '));
    }
  }
});

test('every scoring example matches the rules engine, and the number shown is the right one', () => {
  let checked = 0;
  for (const type of Object.keys(TUTORIALS)) {
    for (const { cards, note, check } of rowsOf(type)) {
      if (check?.value === undefined) continue;
      const plus = cards.indexOf('+');
      const actual = {
        hand: () => total(scoreHand(cards.slice(0, plus), cards[plus + 1])),
        pegging: () => total(scorePegging(cards, cards.reduce((t, c) => t + valueOf(c), 0))),
        thirtyone: () => handValue(cards).value,
        envido: () => envidoOf(cards).value,
        flor: () => hasFlor(cards) && florValue(cards),
      }[check.kind]();
      assert.equal(actual, check.value, `${type}: ${cards.join(' ')}`);
      assert.match(note, new RegExp(`\\b${check.value}\\b`), note);
      checked += 1;
    }
  }
  assert.ok(checked >= 12);
});

test('Wizard trick examples name the card that really wins', () => {
  const rows = rowsOf('wizard').filter((r) => r.check?.kind === 'wizard');
  assert.ok(rows.length >= 3);
  for (const { cards, check } of rows) assert.equal(trickWinner(cards, check.trump), check.winner, cards.join(' '));
});

test('Truco examples run strictly from strongest to weakest', () => {
  for (const type of Object.keys(TRUCO)) {
    for (const { cards, check } of rowsOf(type).filter((r) => r.check?.kind === 'truco')) {
      const power = cards.filter((c) => c !== '>').map((c) => strength(type, c, check.vira));
      for (let i = 1; i < power.length; i++) assert.ok(power[i - 1] > power[i], `${type}: ${cards.join(' ')}`);
    }
  }
});

test("Hold'em hand list is complete, correctly named and strongest first", () => {
  const rows = rowsOf('holdem').filter((r) => r.check?.kind === 'poker');
  assert.equal(rows.length, 9);
  const scores = rows.map((r) => score5(r.cards));
  for (let i = 1; i < scores.length; i++) assert.ok(compareScores(scores[i - 1], scores[i]) > 0, rows[i].note);
  scores.forEach((s, i) => assert.equal(HAND_NAMES[s[0]].toLowerCase(), rows[i].note.toLowerCase()));
});

test('every card has a printed face, and clubs and diamonds a four-colour one', async () => {
  const { existsSync } = await import('node:fs');
  for (const c of newDeck()) {
    assert.ok(existsSync(new URL(`../public/cards/${c}.svg`, import.meta.url)), c);
    if (c[1] === 'C' || c[1] === 'D') assert.ok(existsSync(new URL(`../public/cards/4c/${c}.svg`, import.meta.url)), `4c/${c}`);
  }
  assert.ok(existsSync(new URL('../public/cards/back.svg', import.meta.url)));
});
