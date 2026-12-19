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

## Live $1/$2 table

Open **Live table simulator** on the home screen. You start with $200 in practice chips at a nine-handed table. There is no rake or tipping. Opponents use built-in heuristics. This is a practice table, not a solver.

- **Adaptive** begins with a fixed teaching deal. Follow the action clockwise, estimate what opponents can hold and decide when to calculate pot odds. You can fold or raise at any time on your turn. A raise takes the bots off the teaching line. After the first deal, cards are shuffled, stacks carry over and the button rotates. Questions become less frequent after consecutive correct answers.
- **Every street** keeps the questions on. **Free play** starts with a shuffled hand and leaves the instructor available through the book icon. Changing modes during play preserves the deal.
- **Next action** advances one opponent. **Next stop** and **Auto** stop for questions and your decisions. Tap a seat to see its actions. Use **My plan** to record a read or test the expected value of calling before you act. The estimate assumes betting ends with the call.
- **Review** replays a hand. Reloading resumes the last saved question, feedback or action. Unsubmitted notes attach when you act. Completed hands remain available after a new session.

## Running Tests & Verification

```bash
# Typecheck all 3 workspaces (poker-engine, server, web)
npm run typecheck

# Check portrait layouts, guided hands and the standalone offline build
npm run test:e2e:mobile
npm run test:e2e:v3
npm run test:e2e:live
VITE_STATIC_MODE=true npm --workspace=@poker-zero/web run build
node e2e/offline-iphone.mjs
npm run build

# Run rules engine unit tests + SQLite backend integration tests
npm test

# Run the end-to-end fresh-database Playwright walkthrough (requires local Google Chrome)
npm run build
npm run test:e2e
```

---

## GitHub Pages

After pushing main, run `scripts/deploy-pages.sh` from a clean checkout. It builds in static mode, runs the offline walkthrough including the live table, publishes a fast-forward commit to `gh-pages`, then restores the normal local build. To test a published build in a fresh browser context, run `LIVE_URL=https://jju1ianf.github.io/poker-zero/ npm run test:e2e:live`. The browser goes offline after installing the service worker.

## Where Your Data Lives, Backup & Restore

By default, all your progress, active paused hands, saved hands, notes, skill attempts, and settings are stored locally in:

```text
<repo-root>/data/poker-zero.db
```

### Method 1: Versioned JSON Export & Import (Recommended)

Open **Review → Backup → Export backup (v2)**. To restore, select or paste a version 1 or 2 export and confirm replacement. Phone browser storage and desktop SQLite are separate. Personal estimates in the separate pre-outcome journal stay in the browser.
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
