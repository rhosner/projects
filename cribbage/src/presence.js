// Who is looking at which game right now. A game page that's open and on screen
// tells the server every 20 seconds (and right away when it's hidden or closed);
// push notifications skip those players, since they can already see the update.
// Kept in memory only: after a restart everyone counts as away, which errs on
// the side of notifying.

const seen = new Map(); // `${gameId}:${seat}` -> last time the page said it was visible
export const PRESENCE_TTL = 45_000; // a page that stops checking in counts as away after this

export function markPresence(gameId, seat, visible, now = Date.now()) {
  const key = `${gameId}:${seat}`;
  if (visible) seen.set(key, now);
  else seen.delete(key);
  if (seen.size > 5000) for (const [k, t] of seen) if (now - t > PRESENCE_TTL) seen.delete(k);
}

export function isWatching(gameId, seat, now = Date.now()) {
  const t = seen.get(`${gameId}:${seat}`);
  return t != null && now - t < PRESENCE_TTL;
}

/** Drop notifications for players who have the game open in front of them. */
export const withoutWatching = (gameId, notes, now = Date.now()) => notes.filter((n) => !isWatching(gameId, n.seat, now));
