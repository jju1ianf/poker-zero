import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { PokerDatabase } from '../src/db.js';

function startTestServer(db: PokerDatabase): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const app = createApp(db);
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

async function api(baseUrl: string, method: string, urlPath: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Decision Practice API, Anti-Leak, Anti-Inflation & Migration Safety', () => {
  it('never leaks hidden river cards or opponent hole cards before the user commits a decision', async () => {
    const db = new PokerDatabase(':memory:');
    const srv = await startTestServer(db);

    const ex1Spot = await api(srv.baseUrl, 'POST', '/api/decision-practice/spot', {
      exerciseType: 'ex1_frequency',
      variant: 'fresh',
      seed: 'anti-leak-1',
    });
    expect(ex1Spot.status).toBe(201);
    expect(ex1Spot.data.revealed).toBe(false);
    expect(ex1Spot.data.outcomeDetail).toBeNull();
    expect(ex1Spot.data.outcomeHappened).toBeNull();
    expect(ex1Spot.data.trueProbabilityPct).toBeNull();
    expect(JSON.stringify(ex1Spot.data)).not.toContain('riverCard');

    const ex4Spot = await api(srv.baseUrl, 'POST', '/api/decision-practice/spot', {
      exerciseType: 'ex4_decision_review',
      variant: 'authored_good_loses',
    });
    expect(ex4Spot.status).toBe(201);
    expect(ex4Spot.data.revealed).toBe(false);
    expect(ex4Spot.data.outcomeDetail).toBeNull();
    expect(ex4Spot.data.outcomeHappened).toBeNull();
    expect(JSON.stringify(ex4Spot.data)).not.toContain('opponentHoleCards');
    expect(JSON.stringify(ex4Spot.data)).not.toContain('hiddenHeroWins');

    // Commit decision -> NOW outcome & dual-model evaluation are revealed
    const committed = await api(
      srv.baseUrl,
      'POST',
      `/api/decision-practice/attempt/${ex4Spot.data.attemptId}/commit`,
      {
        userEstimatePct: 30,
        userAction: 'call',
        userReason: 'Top pair ace kicker beats enough bluffs at 4 to 1 odds.',
      },
    );
    expect(committed.status).toBe(200);
    expect(committed.data.attempt.revealed).toBe(true);
    expect(committed.data.attempt.outcomeDetail.opponentHoleCards.length).toBe(2);
    expect(committed.data.attempt.outcomeHappened).toBe(false); // Profitable call that loses!
    expect(committed.data.evaluation.evAtUserEstimate).toBe(10);
    expect(committed.data.evaluation.evAtModelEstimate).toBe(15);

    await srv.close();
    db.close();
  });

  it('prevents retrying an exercise from inflating accuracy, consistency, or calibration', async () => {
    const db = new PokerDatabase(':memory:');
    const srv = await startTestServer(db);

    // First attempt: user makes a pricing mistake (33.3% instead of 25%)
    const first = await api(srv.baseUrl, 'POST', '/api/decision-practice/attempt/record', {
      exerciseType: 'ex2_pricing',
      variantKey: 'rev_60_20',
      isScripted: true,
      userEstimatePct: 33.3,
      trueProbabilityPct: 25,
      arithmeticErrorTag: 'omitted_call_from_final_pot',
    });
    expect(first.data.attempt.isRetry).toBe(false);
    expect(first.data.metrics.calculableCount).toBe(1);
    expect(first.data.metrics.meanAbsoluteEstimateErrorPct).toBe(8.3);

    // Retry the exact same variantKey with perfect answer 25% -> MUST be flagged isRetry=true and NOT improve MAE!
    const retry = await api(srv.baseUrl, 'POST', '/api/decision-practice/attempt/record', {
      exerciseType: 'ex2_pricing',
      variantKey: 'rev_60_20',
      isScripted: true,
      userEstimatePct: 25,
      trueProbabilityPct: 25,
    });
    expect(retry.data.attempt.isRetry).toBe(true);
    expect(retry.data.metrics.calculableCount).toBe(1);
    expect(retry.data.metrics.meanAbsoluteEstimateErrorPct).toBe(8.3);

    await srv.close();
    db.close();
  });

  it('preserves existing v1 SQLite user progress on upgrade and persists Decision Practice sessions across restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-zero-v1-mig-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'existing-v1.db');

    // Simulate an existing user's v1 SQLite file created BEFORE Decision Practice existed
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        reduced_motion INTEGER NOT NULL DEFAULT 0,
        four_color_deck INTEGER NOT NULL DEFAULT 0,
        speak_cards INTEGER NOT NULL DEFAULT 0,
        default_small_blind INTEGER NOT NULL DEFAULT 1,
        default_big_blind INTEGER NOT NULL DEFAULT 2,
        default_seat_count INTEGER NOT NULL DEFAULT 2,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE resume_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        has_started INTEGER NOT NULL DEFAULT 0,
        section TEXT NOT NULL DEFAULT 'welcome',
        route_key TEXT NOT NULL DEFAULT 'welcome',
        label TEXT NOT NULL DEFAULT 'Start',
        state_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE lesson_progress (
        lesson_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'not_started',
        step_index INTEGER NOT NULL DEFAULT 0,
        checkpoint_json TEXT NOT NULL DEFAULT '{}',
        completed_independently INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );
      INSERT INTO schema_meta VALUES ('schema_version', '1');
      INSERT INTO settings VALUES (1, 1, 1, 0, 2, 5, 6, '2026-01-01T00:00:00Z');
      INSERT INTO resume_state VALUES (1, 1, 'learn', 'hand_workshop', 'Hand Workshop', '{}', '2026-01-01T00:00:00Z');
      INSERT INTO lesson_progress VALUES ('first_session', 'completed', 5, '{}', 1, '2026-01-01T00:00:00Z');
    `);
    legacy.close();

    // Open with upgraded PokerDatabase -> existing settings & lesson progress must remain intact!
    const db1 = new PokerDatabase(dbPath);
    expect(db1.getSettings().fourColorDeck).toBe(true);
    expect(db1.getSettings().defaultBigBlind).toBe(5);
    expect(db1.getAllLessonProgress()[0].lessonId).toBe('first_session');
    expect(db1.getAllLessonProgress()[0].status).toBe('completed');

    // Start a Decision Practice session and save progress
    const srv1 = await startTestServer(db1);
    const sess = await api(srv1.baseUrl, 'POST', '/api/decision-practice/session/start', {
      mode: 'five_min_sequence',
      startStep: 0,
    });
    const sessionId = sess.data.sessionId;
    await api(srv1.baseUrl, 'PUT', `/api/decision-practice/session/${sessionId}`, {
      currentStep: 2,
      state: { step: 2, note: 'mid-session' },
    });
    await srv1.close();
    db1.close();

    // Reopen after restart -> Decision Practice session AND original v1 lesson progress both present!
    const db2 = new PokerDatabase(dbPath);
    const srv2 = await startTestServer(db2);
    const summary = await api(srv2.baseUrl, 'GET', '/api/decision-practice/summary');
    expect(summary.data.activeSession.sessionId).toBe(sessionId);
    expect(summary.data.activeSession.currentStep).toBe(2);
    expect(db2.getAllLessonProgress()[0].status).toBe('completed');

    // Also verify legacy v1 JSON backup imports cleanly
    const legacyV1Bundle = {
      app: 'poker-zero',
      schemaVersion: 1,
      exportedAt: '2026-01-01T00:00:00Z',
      data: {
        settings: db2.getSettings(),
        resumeState: db2.getResumeState(),
        lessonProgress: db2.getAllLessonProgress(),
        hands: [],
        activeTables: [],
        skillAttempts: [],
      },
    };
    const imp = await api(srv2.baseUrl, 'POST', '/api/backup/import', legacyV1Bundle);
    expect(imp.status).toBe(200);
    expect(imp.data.importedLessons).toBe(1);

    await srv2.close();
    db2.close();
  });
});
