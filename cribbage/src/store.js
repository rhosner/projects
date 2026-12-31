import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// Each game is one JSON document. Node handles requests on a single thread and
// these calls are synchronous, so load → mutate → save can't interleave.
export function openStore(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    -- Table talk, kept apart from game state so chatting never touches play.
    CREATE TABLE IF NOT EXISTS chat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      seat INTEGER NOT NULL,
      name TEXT NOT NULL,
      text TEXT NOT NULL,
      t INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chat_by_game ON chat (game_id, id);
  `);
  const CHAT_KEEP = 200; // messages kept per game
  const chatAdd = db.prepare('INSERT INTO chat (game_id, seat, name, text, t) VALUES (?, ?, ?, ?, ?)');
  const chatSince = db.prepare('SELECT id, seat, name, text, t FROM chat WHERE game_id = ? AND id > ? ORDER BY id LIMIT ?');
  const chatCopy = db.prepare(`INSERT INTO chat (game_id, seat, name, text, t)
    SELECT ?, seat, name, text, t FROM chat WHERE game_id = ? ORDER BY id`);
  const chatPrune = db.prepare(`DELETE FROM chat WHERE game_id = ? AND id NOT IN
    (SELECT id FROM chat WHERE game_id = ? ORDER BY id DESC LIMIT ${CHAT_KEEP})`);
  const getStmt = db.prepare('SELECT data FROM games WHERE id = ?');
  const putStmt = db.prepare(
    'INSERT INTO games (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
  );
  const finishedStmt = db.prepare("SELECT data FROM games WHERE json_extract(data, '$.status') = 'finished'");
  return {
    db,
    /** Every finished game, for the leaderboard. */
    finished() {
      return finishedStmt.all().map((r) => JSON.parse(r.data));
    },
    get(id) {
      const row = getStmt.get(id);
      return row ? JSON.parse(row.data) : null;
    },
    put(game) {
      putStmt.run(game.id, JSON.stringify(game), game.updatedAt);
    },
    addChat(gameId, { seat, name, text }) {
      const t = Date.now();
      const { lastInsertRowid } = chatAdd.run(gameId, seat, name, text, t);
      chatPrune.run(gameId, gameId);
      return { id: Number(lastInsertRowid), seat, name, text, t };
    },
    /**
     * Carry a game's table talk into its rematch, then mark where the new game starts
     * (seat -1 is the divider; the screen draws it as a line, not a message).
     */
    copyChat(fromId, toId) {
      chatCopy.run(toId, fromId);
      chatAdd.run(toId, -1, '', 'New game', Date.now());
      chatPrune.run(toId, toId);
    },
    /** Messages after `afterId`, oldest first. */
    chatSince(gameId, afterId = 0, limit = CHAT_KEEP) {
      return chatSince.all(gameId, afterId, limit).map((r) => ({ ...r }));
    },
    close() {
      db.close();
    },
  };
}
