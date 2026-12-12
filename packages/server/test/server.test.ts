import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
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
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Poker Zero SQLite Backend & API', () => {
  it('persists mid-hand state, resume pointer, and lesson progress across DB restart without redealing or double-charging', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-zero-test-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'test.db');

    // Session 1
    const db1 = new PokerDatabase(dbPath);
    const srv1 = await startTestServer(db1);

    const startRes = await api(srv1.baseUrl, 'POST', '/api/table/start', {
      mode: 'guided',
      tableId: 'guided-main',
      scenarioId: 'guided_hu_showdown',
    });
    expect(startRes.status).toBe(201);
    const handId = startRes.data.handId;
    const heroCardsBefore = startRes.data.players[0].visibleHoleCards;
    expect(startRes.data.players[1].visibleHoleCards).toBeNull(); // Opponent hidden!

    // Make one action (call preflop) and mark it
    const actRes = await api(srv1.baseUrl, 'POST', '/api/table/guided-main/action', {
      type: 'call',
      markedForReview: true,
      note: 'Testing preflop call',
    });
    expect(actRes.status).toBe(200);
    const potMidHand = actRes.data.pot;
    const heroStackMidHand = actRes.data.players[0].stack;

    await api(srv1.baseUrl, 'PUT', '/api/lessons/progress/first_session', {
      status: 'in_progress',
      stepIndex: 2,
      checkpoint: { answeredPairTrap: true },
    });
    await api(srv1.baseUrl, 'PUT', '/api/resume', {
      hasStarted: true,
      section: 'play',
      routeKey: 'guided-main',
      label: 'Guided Hand 1',
      stateJson: { tableId: 'guided-main' },
    });

    await srv1.close();
    db1.close();

    // Session 2: reopen exact same SQLite file!
    const db2 = new PokerDatabase(dbPath);
    const srv2 = await startTestServer(db2);

    const boot = await api(srv2.baseUrl, 'GET', '/api/bootstrap');
    expect(boot.data.resumeState.routeKey).toBe('guided-main');
    expect(boot.data.lessonProgress[0].stepIndex).toBe(2);

    const resumedTable = await api(srv2.baseUrl, 'GET', '/api/table/guided-main');
    expect(resumedTable.status).toBe(200);
    expect(resumedTable.data.handId).toBe(handId);
    expect(resumedTable.data.pot).toBe(potMidHand);
    expect(resumedTable.data.players[0].stack).toBe(heroStackMidHand);
    expect(resumedTable.data.players[0].visibleHoleCards).toEqual(heroCardsBefore);

    await srv2.close();
    db2.close();
  });

  it('supports branching a saved hand while preserving the original hand untouched, plus exact retry', async () => {
    const db = new PokerDatabase(':memory:');
    const srv = await startTestServer(db);

    const started = await api(srv.baseUrl, 'POST', '/api/table/start', {
      mode: 'independent',
      tableId: 'ind-main',
      seatCount: 2,
      smallBlind: 1,
      bigBlind: 2,
      seed: 'fixed-seed-abc',
    });
    const origHandId = started.data.handId;
    const origHeroCards = started.data.players[0].visibleHoleCards;

    // Fold immediately
    const folded = await api(srv.baseUrl, 'POST', '/api/table/ind-main/action', {
      type: 'fold',
      markedForReview: true,
    });
    expect(folded.data.isComplete).toBe(true);

    // Branch from step 0 (before the fold!)
    const branched = await api(srv.baseUrl, 'POST', `/api/hands/${origHandId}/branch`, {
      stepIndex: 0,
    });
    expect(branched.status).toBe(201);
    expect(branched.data.handId).not.toBe(origHandId);

    // Take a different action in the branch (call!)
    await api(srv.baseUrl, 'POST', `/api/table/${branched.data.tableId}/action`, {
      type: 'call',
    });

    // Original hand must remain completely untouched with its original fold action!
    const origReplay = await api(srv.baseUrl, 'GET', `/api/hands/${origHandId}/replay?step=1`);
    expect(origReplay.data.actions.length).toBe(1);
    expect(origReplay.data.actions[0].type).toBe('fold');

    // Exact retry deals identical cards
    const retried = await api(srv.baseUrl, 'POST', '/api/table/ind-main/retry', {
      variant: 'exact',
    });
    expect(retried.data.players[0].visibleHoleCards).toEqual(origHeroCards);

    await srv.close();
    db.close();
  });

  it('tracks independent vs hinted attempts separately and detects concrete mistake patterns', async () => {
    const db = new PokerDatabase(':memory:');
    const srv = await startTestServer(db);

    // Record 8 correct independent flushes and 2 missed same-color mixed suits
    for (let i = 0; i < 8; i++) {
      await api(srv.baseUrl, 'POST', '/api/attempts', {
        skillKey: 'hand_recognition',
        source: 'drill',
        category: 'hand_recognition',
        isCorrect: true,
        usedHint: false,
        mistakeTag: 'flush_same_color_mixed_suits',
      });
    }
    for (let i = 0; i < 2; i++) {
      await api(srv.baseUrl, 'POST', '/api/attempts', {
        skillKey: 'hand_recognition',
        source: 'drill',
        category: 'hand_recognition',
        isCorrect: false,
        usedHint: false,
        mistakeTag: 'flush_same_color_mixed_suits',
      });
    }
    // Plus 1 hinted correct attempt
    await api(srv.baseUrl, 'POST', '/api/attempts', {
      skillKey: 'hand_recognition',
      source: 'drill',
      category: 'hand_recognition',
      isCorrect: true,
      usedHint: true,
      mistakeTag: 'one_pair_recognition',
    });

    const analytics = await api(srv.baseUrl, 'GET', '/api/analytics');
    const recSkill = analytics.data.skills.find((s: { skillKey: string }) => s.skillKey === 'hand_recognition');
    expect(recSkill.independentAttempts).toBe(10);
    expect(recSkill.independentCorrect).toBe(8);
    expect(recSkill.independentAccuracyPct).toBe(80);
    expect(recSkill.hintedAttempts).toBe(1);
    expect(recSkill.hintedCorrect).toBe(1);

    expect(analytics.data.mistakePatterns.length).toBe(1);
    expect(analytics.data.mistakePatterns[0].tag).toBe('flush_same_color_mixed_suits');
    expect(analytics.data.mistakePatterns[0].message).toContain('8 of 10');
    expect(analytics.data.mistakePatterns[0].message).toContain('same color');

    await srv.close();
    db.close();
  });

  it('exports versioned JSON and validates imports cleanly', async () => {
    const db = new PokerDatabase(':memory:');
    const srv = await startTestServer(db);

    await api(srv.baseUrl, 'PUT', '/api/settings', { fourColorDeck: true, reducedMotion: true });
    await api(srv.baseUrl, 'PUT', '/api/lessons/progress/first_session', {
      status: 'completed',
      stepIndex: 5,
    });

    const exported = await api(srv.baseUrl, 'GET', '/api/backup/export');
    expect(exported.status).toBe(200);
    expect(exported.data.app).toBe('poker-zero');
    expect(exported.data.schemaVersion).toBe(2);

    // Reject invalid import cleanly
    const bad = await api(srv.baseUrl, 'POST', '/api/backup/import', {
      app: 'wrong-app',
      schemaVersion: 99,
    });
    expect(bad.status).toBe(400);

    // Restore into a fresh DB
    const db2 = new PokerDatabase(':memory:');
    const srv2 = await startTestServer(db2);
    const restored = await api(srv2.baseUrl, 'POST', '/api/backup/import', exported.data);
    expect(restored.status).toBe(200);
    expect(restored.data.importedLessons).toBe(1);

    const boot2 = await api(srv2.baseUrl, 'GET', '/api/bootstrap');
    expect(boot2.data.settings.fourColorDeck).toBe(true);
    expect(boot2.data.settings.reducedMotion).toBe(true);
    expect(boot2.data.lessonProgress[0].status).toBe('completed');

    await srv.close();
    await srv2.close();
    db.close();
    db2.close();
  });
});
