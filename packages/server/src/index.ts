import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { PokerDatabase } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');

const dataDir = process.env.POKER_DATA_DIR || path.join(repoRoot, 'data');
const dbPath = process.env.POKER_DB_PATH || path.join(dataDir, 'poker-zero.db');
const staticDir = process.env.POKER_STATIC_DIR || path.join(repoRoot, 'packages/web/dist');
const port = Number(process.env.PORT || 3847);
const host = process.env.HOST || '127.0.0.1';

const db = new PokerDatabase(dbPath);
const app = createApp(db, { staticDir });

const server = app.listen(port, host, () => {
  console.log(`Poker Zero server listening at http://${host}:${port}`);
  console.log(`SQLite database: ${db.dbPath}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
