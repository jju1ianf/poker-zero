import { exerciseLive } from './live-flow.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const SHOT_DIR = process.env.LIVE_SHOT_DIR || null;
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-mobile-e2e-'));
const dbPath = path.join(tmpDir, 'fresh-mobile.db');
const PORT = process.env.E2E_WEBKIT ? 3983 : 3982;
const BASE_URL = process.env.LIVE_URL || `http://127.0.0.1:${PORT}`;

function startServer() {
  return spawn(process.execPath, [path.join(repoRoot, 'packages/server/dist/index.js')], {
    env: {
      ...process.env,
      POKER_DB_PATH: dbPath,
      POKER_STATIC_DIR: path.join(repoRoot, 'packages/web/dist'),
      PORT: String(PORT),
      HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not become healthy');
}

const server = process.env.LIVE_URL ? null : startServer();
let browser;

try {
  if (server) await waitForHealth();
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = process.env.E2E_WEBKIT
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
        headless: true,
        executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
      });

  await exerciseLive(browser, BASE_URL, { offline: !server, shots: SHOT_DIR });
} finally {
  if (browser) await browser.close();
  server?.kill();
  fs.rmSync(tmpDir, { force: true, recursive: true });
}
