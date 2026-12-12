# Poker Zero — Local-First No-Limit Texas Hold’em Studio

Poker Zero is a local-first, full-stack web application that teaches No-Limit Texas Hold’em from absolute zero and gives you a quiet, distraction-free place to practice and review your decisions.

It runs completely on your laptop using **TypeScript**, **React**, a **local Node/Express backend**, and **SQLite** (via Node’s built-in `node:sqlite`) — with **no account, API key, subscription, or internet connection** needed after installation. All lesson content, SVG cards, and fonts (`Fraunces`, `Inter`, `JetBrains Mono`) are bundled locally.

---

## Requirements

- **Node.js 22.5+** (tested on Node v26.12.0 and Node v24.x — uses built-in `node:sqlite`, so no native C++ compilation is needed)
- **npm 10+**

---

## Install

```bash
cd poker-zero
npm install
```

---

## Build & Launch

### Option A: Single-command production launch (recommended for daily offline use)

```bash
npm run build
npm start
```

Open **http://127.0.0.1:3847** in your browser.

### Option B: Development mode (hot-reloading frontend + backend)

```bash
npm run dev
```

- Frontend dev server: **http://localhost:5173** (proxies `/api` to `http://127.0.0.1:3847`)
- Backend API server: **http://127.0.0.1:3847**

### Optional Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3847` | HTTP port for the local Node server |
| `HOST` | `127.0.0.1` | Bind address (localhost only by default) |
| `POKER_DATA_DIR` | `./data` | Directory where the SQLite database lives |
| `POKER_DB_PATH` | `./data/poker-zero.db` | Exact SQLite file path override |

---

## Running Tests & Verification

```bash
# Typecheck all 3 workspaces (poker-engine, server, web)
npm run typecheck

# Run rules engine unit tests + SQLite backend integration tests
npm test

# Run the end-to-end fresh-database Playwright walkthrough (requires local Google Chrome)
npm run build
npm run test:e2e
```

---

## Where Your Data Lives, Backup & Restore

By default, all your progress, active paused hands, saved hands, notes, skill attempts, and settings are stored locally in:

```text
<repo-root>/data/poker-zero.db
```

### Method 1: Versioned JSON Export & Import (Recommended)

- **In the app:** Go to **Review → Backup & Local Data** and click **Export Versioned JSON Backup (v1)**. To restore, upload or paste the JSON file and click **Validate & Restore Backup**.
- **Via command line (while server is running):**

```bash
# Back up all data to a timestamped versioned JSON file
curl -s http://127.0.0.1:3847/api/backup/export -o poker-zero-backup.json

# Restore from a versioned JSON backup (validated before writing)
curl -X POST http://127.0.0.1:3847/api/backup/import \
  -H "Content-Type: application/json" \
  --data-binary @poker-zero-backup.json
```

### Method 2: Direct SQLite File Backup

Stop the server first (or use SQLite’s online `.backup` command) so WAL journals are cleanly flushed:

```bash
# Safe online SQLite backup
sqlite3 data/poker-zero.db ".backup 'data/poker-zero-backup.db'"

# Restore (stop the app first, then copy back)
cp data/poker-zero-backup.db data/poker-zero.db
```

---

## Architecture Overview

- `packages/poker-engine` — Shared, zero-dependency TypeScript No-Limit Texas Hold’em rules engine:
  - 5-card & best-5-of-7 evaluator (including equivalent best-5 detection & playing the board)
  - Full NLHE state machine (heads-up & 6-max action order, big blind’s option, minimum raises, short all-in re-opening rules, multi-way side pots, folded dead money, split pots & odd-chip rule, strict chip conservation)
  - Strictly scoped `BotObservation` AI (bots physically cannot read opponent hole cards or future deck cards)
  - Beginner HUD, 3-tier progressive hints, pot odds & EV math engine, glossary, validated curriculum, and 8 focused drill generators
- `packages/server` — Local Node/Express API + SQLite persistence (`node:sqlite`), fog-of-war hand replayer, branching what-if tables, skill analytics & mistake-pattern detection, and versioned backup export/import
- `packages/web` — React + Vite frontend with four sections (**Learn**, **Play**, **Drills**, **Review**), one-click persistent Hand Reference drawer (`?`), inline glossary popovers, custom SVG cards, and keyboard controls
- `e2e/walkthrough.mjs` — Fresh-database Playwright end-to-end verification covering the full beginner journey and server restart recovery
