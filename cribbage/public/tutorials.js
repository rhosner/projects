// "How to play" for each game: plain data, no DOM, so test/tutorials.test.js can check
// every example against the real rules engines. tutorial.js draws it.
//
// A step is { title, body, rows? }. A row is { cards, note, check? }: cards in order, where
// '+' and '>' are drawn as signs between them, and `check` says what the example claims.

const cribbage = [
  {
    title: 'The goal',
    body: `<p>Be first to <b>121 points</b>. You score by making small combinations of cards, first while playing them and then when counting your hand.</p>
      <p>The board tracks everyone’s score, and the app counts every point for you.</p>`,
  },
  {
    title: 'Feed the crib',
    body: `<p>You keep <b>four cards</b> and put the rest in the <b>crib</b>, an extra hand that belongs to the dealer. Pick your cards and send them; the line by your name shows what you’d be keeping.</p>
      <p>Your deal? Give the crib good cards. Someone else’s? Avoid giving away 5s and pairs.</p>
      <p>Then a <b>starter</b> card is turned up that counts in everyone’s hand. If it’s a jack, the dealer gets 2.</p>`,
  },
  {
    title: 'Play the cards',
    body: `<p>Take turns playing a card, adding to a running count that can’t go past <b>31</b>. Face cards are 10, aces are 1.</p>
      <p>If you can’t play, the app says “Go” for you. The last player to lay a card before the count restarts gets 1 point, or 2 for hitting 31 exactly.</p>`,
    rows: [
      { cards: ['7S', '8H'], note: 'The count is 15: 2 points', check: { kind: 'pegging', value: 2 } },
      { cards: ['4S', '4D'], note: 'A pair: 2 points', check: { kind: 'pegging', value: 2 } },
      { cards: ['4C', '6D', '5S'], note: 'A run of 3 in any order, and 15: 5 points', check: { kind: 'pegging', value: 5 } },
    ],
  },
  {
    title: 'Count your hand',
    body: `<p>Afterwards everyone counts their four cards plus the starter. The dealer counts last, then counts the crib too. A card can be used in several combinations.</p>`,
    rows: [
      { cards: ['5H', 'KD', '3C', '8S', '+', '9D'], note: 'Fifteen (5 + K): 2 points', check: { kind: 'hand', value: 2 } },
      { cards: ['9H', '9C', '2S', 'KD', '+', 'QH'], note: 'A pair: 2 points', check: { kind: 'hand', value: 2 } },
      { cards: ['TH', 'JC', 'QS', '2D', '+', '6D'], note: 'A run of 3: 3 points', check: { kind: 'hand', value: 3 } },
      { cards: ['2H', '4H', '8H', 'TH', '+', 'KC'], note: 'A flush, four of one suit: 4 points', check: { kind: 'hand', value: 4 } },
    ],
  },
  {
    title: 'Putting it together',
    body: `<p>Good hands stack combinations. A <b>5</b> is the best card to hold, because so many cards are worth 10.</p>
      <p>A jack in the same suit as the starter is worth 1 more. Finish before a rival passes 90 and you’ve <b>skunked</b> them.</p>`,
    rows: [
      { cards: ['7S', '8H', '8D', '9C', '+', 'KS'], note: 'Two 15s, a pair and two runs: 12 points', check: { kind: 'hand', value: 12 } },
    ],
  },
];

const holdem = [
  {
    title: 'The goal',
    body: `<p>Win everyone’s chips. You all start with the same stack, and the <b>last player with chips</b> wins the game.</p>
      <p>You win a hand by having the best cards at the end, or by betting until everyone else folds.</p>`,
  },
  {
    title: 'How a hand goes',
    body: `<ol><li>You get <b>two private cards</b>.</li>
      <li>Two players post the <b>blinds</b>, small forced bets that get the pot started.</li>
      <li>There’s a round of betting, then three shared cards (the <b>flop</b>).</li>
      <li>Bet again, then a fourth card (the <b>turn</b>).</li>
      <li>Bet again, then a fifth (the <b>river</b>), and one last round of betting.</li></ol>
      <p>Your hand is the best five cards out of your two and the five shared ones.</p>`,
  },
  {
    title: 'Your turn',
    body: `<ul><li><b>Check:</b> stay in for free, when nobody has bet.</li>
      <li><b>Call:</b> match the bet.</li>
      <li><b>Bet or raise:</b> make it cost more to stay in.</li>
      <li><b>Fold:</b> give up this hand and lose nothing more.</li></ul>
      <p>You’re on a timer. If it runs out you check if you can, and fold if you can’t.</p>`,
  },
  {
    title: 'Which hands win',
    body: '<p>Strongest first. The app names your current hand next to your name.</p>',
    rows: [
      { cards: ['9H', 'TH', 'JH', 'QH', 'KH'], note: 'Straight flush', check: { kind: 'poker' } },
      { cards: ['8S', '8H', '8D', '8C', 'KD'], note: 'Four of a kind', check: { kind: 'poker' } },
      { cards: ['JS', 'JH', 'JD', '4C', '4S'], note: 'Full house', check: { kind: 'poker' } },
      { cards: ['2D', '6D', '9D', 'JD', 'AD'], note: 'Flush', check: { kind: 'poker' } },
      { cards: ['5S', '6H', '7D', '8C', '9S'], note: 'Straight', check: { kind: 'poker' } },
      { cards: ['QS', 'QH', 'QD', '7C', '2S'], note: 'Three of a kind', check: { kind: 'poker' } },
      { cards: ['KS', 'KH', '5D', '5C', '9S'], note: 'Two pair', check: { kind: 'poker' } },
      { cards: ['TS', 'TH', 'AD', '6C', '3S'], note: 'Pair', check: { kind: 'poker' } },
      { cards: ['AS', 'QH', '9D', '6C', '3S'], note: 'High card', check: { kind: 'poker' } },
    ],
  },
  {
    title: 'First tips',
    body: `<ul><li>Fold weak starting cards. Most hands aren’t worth playing.</li>
      <li>Acting later is an advantage, because you’ve seen what others did.</li>
      <li>Blinds usually go up as the game goes on, so you can’t wait forever.</li></ul>`,
    rows: [
      { cards: ['AS', 'AH'], note: 'The best start there is' },
      { cards: ['7D', '2C'], note: 'Usually a fold' },
    ],
  },
];

const thirtyone = [
  {
    title: 'The goal',
    body: `<p>Get as close to <b>31</b> as you can with your three cards, counting only cards of the <b>same suit</b>. The lowest hand each round loses a token, and the last player left wins.</p>
      <p>Aces are 11, face cards are 10, and the rest are worth their number.</p>`,
    rows: [
      { cards: ['KH', '7H', '9C'], note: 'Two hearts: 17', check: { kind: 'thirtyone', value: 17 } },
      { cards: ['AS', 'KS', 'QS'], note: 'All spades: 31!', check: { kind: 'thirtyone', value: 31 } },
    ],
  },
  {
    title: 'Your turn',
    body: `<p>Draw one card, from the <b>deck</b> or the top of the <b>discard pile</b>, then discard one so you’re back to three.</p>
      <p>You can’t throw back the card you just took from the discard pile. “Best keep” shows the most you could hold after discarding.</p>`,
  },
  {
    title: 'Knocking',
    body: `<p>Think you’re not the lowest? <b>Knock</b> instead of drawing. Everyone else gets one more turn, then all hands are shown.</p>
      <p>The lowest hand loses 1 token. If the knocker is lowest, they lose <b>2</b>. If hands tie for lowest, they all lose.</p>`,
  },
  {
    title: 'Hitting 31',
    body: `<p>Exactly 31 wins the round on the spot, even straight from the deal, and <b>everyone else loses a token</b>.</p>
      <p>With no tokens left you’re “on your honor”: still playing, but out the next time you lose.</p>`,
  },
];

const trucoIntro = (target) => `<p>Be first to <b>${target} points</b>, playing one against one or two against two with partners sitting opposite.</p>
  <p>Each hand you get three cards and play them one at a time. <b>Win two of the three tricks</b> to win the hand. You can play any card you like, whatever the suit.</p>`;

const trucoAr = [
  { title: 'The goal', body: trucoIntro(30) },
  {
    title: 'Which cards win',
    body: '<p>Truco has its own order. Four special cards beat everything:</p>',
    rows: [
      { cards: ['AS', '>', 'AC', '>', '7S', '>', '7D'], note: 'The top four', check: { kind: 'truco' } },
      { cards: ['3H', '>', '2C', '>', 'AH', '>', 'KS'], note: 'Next: 3s, 2s, then the other two aces', check: { kind: 'truco' } },
      { cards: ['KD', '>', 'QH', '>', 'JC', '>', '7H', '>', '6S', '>', '5D', '>', '4C'], note: 'Then K, Q, J, the other 7s, 6, 5, 4', check: { kind: 'truco' } },
    ],
    after: '<p>Cards of equal rank tie. If a trick ties, whoever wins the other one takes the hand. The full order is always under the table.</p>',
  },
  {
    title: 'Call Truco',
    body: `<p>A hand is worth 1 point until someone raises it. On your turn you can call <b>Truco</b>, whatever cards you have.</p>
      <ul><li><b>Truco:</b> the hand is worth 2</li><li><b>Retruco:</b> 3</li><li><b>Vale cuatro:</b> 4</li></ul>
      <p>The other side can accept (<b>Quiero</b>), raise again, or refuse (<b>No quiero</b>). If they refuse, you win the hand for what it was worth before. Bluffing is the heart of the game.</p>`,
  },
  {
    title: 'Envido, a side bet',
    body: `<p>Before playing your first card you can also bet on who holds the best <b>Envido</b>: two cards of the same suit, added together, <b>plus 20</b>. Face cards count 0.</p>`,
    rows: [
      { cards: ['7H', '6H', 'KS'], note: '7 + 6 + 20 = 33, the best possible', check: { kind: 'envido', value: 33 } },
      { cards: ['5C', 'QC', '3D'], note: '5 + 0 + 20 = 25', check: { kind: 'envido', value: 25 } },
      { cards: ['7S', '4D', 'JH'], note: 'No matching suit: just 7', check: { kind: 'envido', value: 7 } },
    ],
    after: '<p>Envido is worth 2 and Real envido 3. Falta envido is worth whatever the leading side still needs to win the game. Your own Envido is shown by your name.</p>',
  },
  {
    title: 'Flor, if you turned it on',
    body: `<p>Flor is optional and off unless you pick it when creating a game. Three cards of one suit is a <b>Flor</b>, worth 3 points. It’s announced for you and replaces Envido in that hand.</p>`,
    rows: [{ cards: ['2D', '6D', 'JD'], note: 'A Flor worth 28', check: { kind: 'flor', value: 28 } }],
  },
];

const trucoBr = [
  { title: 'The goal', body: trucoIntro(12) },
  {
    title: 'Which cards win',
    body: '<p>From strongest to weakest, the usual order is 3, 2, A, K, J, Q, 7, 6, 5, 4. Notice that the jack beats the queen.</p>',
    rows: [
      { cards: ['3S', '>', '2H', '>', 'AD', '>', 'KC', '>', 'JS'], note: 'The strongest ordinary cards', check: { kind: 'truco' } },
      { cards: ['QH', '>', '7D', '>', '6C', '>', '5S', '>', '4H'], note: 'The weakest', check: { kind: 'truco' } },
    ],
  },
  {
    title: 'Manilhas change every hand',
    body: `<p>One card is turned face up. Cards of the <b>next rank up</b> become the <b>manilhas</b> and beat everything else. So if a 5 is turned up, the 6s are the manilhas.</p>
      <p>Between manilhas the suit decides:</p>`,
    rows: [
      { cards: ['6C', '>', '6H', '>', '6S', '>', '6D', '>', '3S'], note: 'With a 5 turned up', check: { kind: 'truco', vira: '5H' } },
    ],
    after: '<p>Other cards of equal rank tie. If a trick ties, whoever wins the other one takes the hand.</p>',
  },
  {
    title: 'Call Truco',
    body: `<p>A hand is worth 1 point until someone raises it. On your turn you can call <b>Truco</b>, whatever cards you have, to make it worth <b>3</b>. The other side can raise it to 6, then 9, then 12.</p>
      <p>They can accept (<b>Aceito</b>), raise, or refuse (<b>Corro</b>). If they refuse, you win the hand for what it was worth before. Bluffing is the heart of the game.</p>`,
  },
  {
    title: 'When someone has 11',
    body: `<p>A side with <b>11 points</b> looks at its cards first, then chooses: play for 3 points, or give up 1. Nobody can call Truco in that hand.</p>
      <p>At <b>11–11</b> everyone plays blind, and the winner of the hand wins the game.</p>
      <p>After the first trick you may also play a card face down. It can’t win, but it hides what you had.</p>`,
  },
];

const wizard = [
  {
    title: 'The goal',
    body: `<p>Each round, say exactly how many tricks you’ll take, then take exactly that many. Most points after the last round wins.</p>
      <p>The deck is a normal 52 cards (aces high) plus <b>4 Wizards</b> and <b>4 Jesters</b>. Round 1 deals 1 card each, round 2 deals 2, and so on.</p>`,
  },
  {
    title: 'Trump',
    body: `<p>After the deal, the next card is turned up and its suit is <b>trump</b> for the round. A Jester means no trump. A Wizard means the dealer picks.</p>
      <p>The last round uses every card, so there’s no trump.</p>`,
  },
  {
    title: 'Bidding',
    body: `<p>Starting left of the dealer, everyone bids how many tricks they’ll take, from 0 up to the number of cards in hand. Everyone sees every bid.</p>
      <p>If your table uses <b>“bids can’t add up”</b>, the last bidder can’t make the total equal the number of tricks, so someone has to miss.</p>`,
  },
  {
    title: 'Playing a trick',
    body: `<p>Follow the suit that was led if you can. You may always play a Wizard or a Jester instead. If a Wizard is led, anyone can play anything.</p>
      <p>The <b>first Wizard</b> wins. Otherwise the highest trump wins, otherwise the highest card of the suit led. Jesters lose, unless every card is a Jester.</p>`,
    rows: [
      { cards: ['KH', '4S', 'AH'], note: 'Spades are trump: the 4♠ wins', check: { kind: 'wizard', trump: 'S', winner: 1 } },
      { cards: ['AD', 'Z1', 'Z2'], note: 'The first Wizard wins', check: { kind: 'wizard', trump: 'D', winner: 1 } },
      { cards: ['N1', '7C', 'KC'], note: 'A Jester led: the 7♣ sets the suit, and the K♣ wins', check: { kind: 'wizard', trump: 'H', winner: 2 } },
    ],
  },
  {
    title: 'Scoring',
    body: `<p>Take exactly what you bid: <b>20 points plus 10 per trick</b>. Bidding 0 and taking none scores 20.</p>
      <p>Miss, and you lose <b>10 points for every trick</b> you were off, too many or too few. The score sheet is under <b>Scores</b> next to the activity log.</p>`,
  },
];

export const TUTORIALS = { cribbage, holdem, thirtyone, 'truco-ar': trucoAr, 'truco-br': trucoBr, wizard };
