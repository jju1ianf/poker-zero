import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { Express, Request, Response } from 'express';
import {
  BOT_PROFILES,
  BotArchetype,
  DecisionExerciseType,
  GUIDED_TABLE_SCENARIOS,
  HandRecord,
  PlayerActionInput,
  PlayerSetup,
  TableState,
  analyzeDecisionForReview,
  applyAction,
  createHand,
  evaluateDecisionAgainstModels,
  generateFrequencySpot,
  getBeginnerHud,
  getBotActionForState,
  getDecisionReviewSpot,
  getProgressiveHints,
  getReplayView,
  replayHandToStep,
  toHandRecord,
} from '@poker-zero/poker-engine';
import { ActiveTableRow, DecisionAttemptRow, PokerDatabase, SCHEMA_VERSION } from './db.js';

const BOT_LINEUP: BotArchetype[] = [
  'cautious_beginner',
  'tight_passive',
  'loose_passive',
  'balanced',
  'aggressive',
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function param(req: Request, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? v[0] : String(v ?? '');
}

function buildPlayers(seatCount: number, startingStack: number, mode: 'guided' | 'independent'): PlayerSetup[] {
  const players: PlayerSetup[] = [
    {
      seat: 0,
      id: 'hero',
      name: 'You',
      isHuman: true,
      stack: startingStack,
    },
  ];
  for (let i = 1; i < seatCount; i++) {
    const arch = mode === 'guided' && seatCount === 2 ? 'cautious_beginner' : BOT_LINEUP[(i - 1) % BOT_LINEUP.length];
    const profile = BOT_PROFILES[arch];
    players.push({
      seat: i,
      id: `bot-${i}`,
      name: profile.name,
      isHuman: false,
      archetype: arch,
      stack: startingStack,
    });
  }
  return players;
}

/** Advance computer opponents until it is the human player's turn or the hand completes */
function advanceBots(state: TableState, heroSeat: number): TableState {
  let cur = state;
  let guard = 0;
  while (!cur.isComplete && cur.actingSeat !== null && cur.actingSeat !== heroSeat && guard < 60) {
    const botAction = getBotActionForState(cur, cur.actingSeat);
    cur = applyAction(cur, botAction);
    guard += 1;
  }
  return cur;
}

/** Sanitize TableState for the client: hide deck and opponent hole cards until showdown */
function buildClientTableView(row: ActiveTableRow) {
  const { state, record, meta, mode, tableId } = row;
  const heroSeat = record.heroSeat;
  const isShowdown = state.isComplete && state.resolution?.endedBy === 'showdown';
  const hud = getBeginnerHud(state, heroSeat);

  return {
    tableId,
    mode,
    handId: state.handId,
    seed: state.seed,
    config: state.config,
    buttonSeat: state.buttonSeat,
    sbSeat: state.sbSeat,
    bbSeat: state.bbSeat,
    street: state.street,
    board: state.board,
    pot: state.pot,
    pots: state.pots,
    currentBet: state.currentBet,
    actingSeat: state.actingSeat,
    isComplete: state.isComplete,
    resolution: state.resolution,
    actions: state.actions,
    heroSeat,
    meta,
    hud,
    players: state.players.map((p) => {
      const revealCards = p.seat === heroSeat || (isShowdown && !p.folded);
      const profile = p.archetype ? BOT_PROFILES[p.archetype] : null;
      return {
        seat: p.seat,
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        archetype: p.archetype,
        archetypeTagline: profile?.tagline ?? null,
        archetypeDescription: profile?.description ?? null,
        positionLabel: p.positionLabel,
        stack: p.stack,
        initialStack: p.initialStack,
        streetBet: p.streetBet,
        totalCommitted: p.totalCommitted,
        folded: p.folded,
        allIn: p.allIn,
        visibleHoleCards: revealCards ? p.holeCards : null,
      };
    }),
  };
}

/** Strip server-side hidden outcome whenever an attempt has not yet been revealed */
function sanitizeDecisionAttempt(row: DecisionAttemptRow) {
  return {
    attemptId: row.attemptId,
    sessionId: row.sessionId,
    exerciseType: row.exerciseType,
    variantKey: row.variantKey,
    seed: row.seed,
    isRetry: row.isRetry,
    isScripted: row.isScripted,
    usedHint: row.usedHint,
    promptSnapshot: row.promptSnapshot,
    outcomeDetail: row.revealed ? row.hiddenOutcome : null,
    userEstimatePct: row.userEstimatePct,
    trueProbabilityPct: row.revealed ? row.trueProbabilityPct : null,
    offeredPotAfterBet: row.offeredPotAfterBet,
    offeredCallCost: row.offeredCallCost,
    userAction: row.userAction,
    userReason: row.userReason,
    evAtUserEstimate: row.revealed ? row.evAtUserEstimate : null,
    evAtModelEstimate: row.revealed ? row.evAtModelEstimate : null,
    modelProbabilityPct: row.revealed ? row.modelProbabilityPct : null,
    actionFollowedUserEstimate: row.revealed ? row.actionFollowedUserEstimate : null,
    arithmeticErrorTag: row.revealed ? row.arithmeticErrorTag : null,
    revealed: row.revealed,
    outcomeHappened: row.revealed ? row.outcomeHappened : null,
    selfAssessment: row.selfAssessment,
    createdAt: row.createdAt,
    revealedAt: row.revealedAt,
  };
}

export function createApp(db: PokerDatabase, options?: { staticDir?: string }): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, dbPath: db.dbPath, schemaVersion: SCHEMA_VERSION });
  });

  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const settings = db.getSettings();
    const resumeState = db.getResumeState();
    const lessonProgress = db.getAllLessonProgress();
    const activeTables = db.listActiveTables().map((t) => ({
      tableId: t.tableId,
      mode: t.mode,
      handId: t.state.handId,
      street: t.state.street,
      isComplete: t.state.isComplete,
      seatCount: t.state.config.seatCount,
      updatedAt: t.updatedAt,
    }));
    const analytics = db.getAnalytics();
    res.json({
      settings,
      resumeState,
      lessonProgress,
      activeTables,
      analytics,
      dbPath: db.dbPath,
    });
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    const updated = db.updateSettings(req.body ?? {});
    res.json(updated);
  });

  app.put('/api/resume', (req: Request, res: Response) => {
    const updated = db.updateResumeState(req.body ?? {});
    res.json(updated);
  });

  app.get('/api/lessons/progress', (_req: Request, res: Response) => {
    res.json(db.getAllLessonProgress());
  });

  app.put('/api/lessons/progress/:lessonId', (req: Request, res: Response) => {
    const lessonId = param(req, 'lessonId');
    const { status, stepIndex, checkpoint, completedIndependently } = req.body ?? {};
    const saved = db.upsertLessonProgress({
      lessonId,
      status: status ?? 'in_progress',
      stepIndex: Number(stepIndex ?? 0),
      checkpoint: checkpoint ?? {},
      completedIndependently: completedIndependently ?? true,
    });
    res.json(saved);
  });

  app.post('/api/attempts', (req: Request, res: Response) => {
    const { skillKey, source, category, isCorrect, usedHint, mistakeTag, detail } = req.body ?? {};
    if (!skillKey || !source || !category || typeof isCorrect !== 'boolean') {
      res.status(400).json({ error: 'Missing required fields: skillKey, source, category, isCorrect' });
      return;
    }
    const saved = db.recordAttempt({
      skillKey: String(skillKey),
      source,
      category: String(category),
      isCorrect,
      usedHint: Boolean(usedHint),
      mistakeTag: mistakeTag ?? null,
      detail: detail ?? {},
    });
    res.status(201).json(saved);
  });

  app.get('/api/analytics', (_req: Request, res: Response) => {
    res.json(db.getAnalytics());
  });

  app.post('/api/live-table', (req, res) => {
    try {
      res.json(db.liveTable(req.body,makeId('live'),makeId('seed')));
    } catch (error) {
      res.status(400).json({ error:(error as Error).message });
    }
  });

  // --- Table endpoints ---
  app.get('/api/table/:tableId', (req: Request, res: Response) => {
    const row = db.getActiveTable(param(req, 'tableId'));
    if (!row) {
      res.status(404).json({ error: 'Table session not found' });
      return;
    }
    res.json(buildClientTableView(row));
  });

  app.post('/api/table/ensure', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const mode: 'guided' | 'independent' = body.mode === 'independent' ? 'independent' : 'guided';
      const tableId: string = body.tableId || (mode === 'guided' ? 'guided-main' : 'independent-main');
      const existing = db.getActiveTable(tableId);
      if (existing) {
        res.json(buildClientTableView(existing));
        return;
      }
      // Create fresh table if not yet present
      const scenarioId: string | undefined = body.scenarioId;
      let seatCount = Math.min(6, Math.max(2, Number(body.seatCount ?? 2)));
      let smallBlind = Math.max(1, Number(body.smallBlind ?? 1));
      let bigBlind = Math.max(smallBlind * 2, Number(body.bigBlind ?? 2));
      let startingStack = Math.max(bigBlind * 20, Number(body.startingStack ?? bigBlind * 100));
      let buttonSeat = Number(body.buttonSeat ?? 0) % seatCount;
      let customDeckIds: string[] | undefined = Array.isArray(body.customDeckIds) ? body.customDeckIds : undefined;
      let teachingBanner = '';
      let scenarioTitle = mode === 'guided' ? 'Guided Practice Table' : 'Independent Cash Table';
      if (scenarioId) {
        const sc = GUIDED_TABLE_SCENARIOS.find((s) => s.id === scenarioId);
        if (sc) {
          seatCount = sc.seatCount;
          smallBlind = sc.smallBlind;
          bigBlind = sc.bigBlind;
          startingStack = sc.startingStack;
          buttonSeat = sc.buttonSeat;
          customDeckIds = [...sc.customDeckIds];
          teachingBanner = sc.teachingBanner;
          scenarioTitle = sc.title;
        }
      }
      const seed = body.seed ? String(body.seed) : makeId('seed');
      const handId = makeId('hand');
      const players = buildPlayers(seatCount, startingStack, mode);
      let state = createHand({
        handId,
        seed,
        config: { smallBlind, bigBlind, seatCount },
        buttonSeat,
        players,
        customDeckIds,
      });
      state = advanceBots(state, 0);
      const now = new Date().toISOString();
      const record = toHandRecord(state, {
        mode,
        heroSeat: 0,
        createdAt: now,
        completedAt: state.isComplete ? now : undefined,
        customDeckIds,
      });
      const savedTable = db.saveActiveTable({
        tableId,
        mode,
        state,
        record,
        meta: { scenarioId: scenarioId ?? null, scenarioTitle, teachingBanner, handNumber: 1 },
      });
      db.saveHand(record, state.isComplete);
      res.json(buildClientTableView(savedTable));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/table/start', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const mode: 'guided' | 'independent' = body.mode === 'independent' ? 'independent' : 'guided';
      const tableId: string = body.tableId || (mode === 'guided' ? 'guided-main' : 'independent-main');
      const scenarioId: string | undefined = body.scenarioId;

      let seatCount = Math.min(6, Math.max(2, Number(body.seatCount ?? 2)));
      let smallBlind = Math.max(1, Number(body.smallBlind ?? 1));
      let bigBlind = Math.max(smallBlind * 2, Number(body.bigBlind ?? 2));
      let startingStack = Math.max(bigBlind * 20, Number(body.startingStack ?? bigBlind * 100));
      let buttonSeat = Number(body.buttonSeat ?? 0) % seatCount;
      let customDeckIds: string[] | undefined = Array.isArray(body.customDeckIds) ? body.customDeckIds : undefined;
      let teachingBanner = '';
      let scenarioTitle = mode === 'guided' ? 'Guided Practice Table' : 'Independent Cash Table';

      if (scenarioId) {
        const sc = GUIDED_TABLE_SCENARIOS.find((s) => s.id === scenarioId);
        if (sc) {
          seatCount = sc.seatCount;
          smallBlind = sc.smallBlind;
          bigBlind = sc.bigBlind;
          startingStack = sc.startingStack;
          buttonSeat = sc.buttonSeat;
          customDeckIds = [...sc.customDeckIds];
          teachingBanner = sc.teachingBanner;
          scenarioTitle = sc.title;
        }
      }

      const seed = body.seed ? String(body.seed) : makeId('seed');
      const handId = makeId('hand');
      const players = buildPlayers(seatCount, startingStack, mode);

      let state = createHand({
        handId,
        seed,
        config: { smallBlind, bigBlind, seatCount },
        buttonSeat,
        players,
        customDeckIds,
      });
      state = advanceBots(state, 0);

      const now = new Date().toISOString();
      const record = toHandRecord(state, {
        mode,
        heroSeat: 0,
        createdAt: now,
        completedAt: state.isComplete ? now : undefined,
        customDeckIds,
      });

      const savedTable = db.saveActiveTable({
        tableId,
        mode,
        state,
        record,
        meta: {
          scenarioId: scenarioId ?? null,
          scenarioTitle,
          teachingBanner,
          handNumber: 1,
          openHandRefInitially: Boolean(body.openHandRefInitially),
        },
      });
      db.saveHand(record, state.isComplete);
      res.status(201).json(buildClientTableView(savedTable));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/table/:tableId/action', (req: Request, res: Response) => {
    try {
      const row = db.getActiveTable(param(req, 'tableId'));
      if (!row) {
        res.status(404).json({ error: 'Table session not found' });
        return;
      }
      if (row.state.isComplete) {
        res.status(400).json({ error: 'Hand is already complete' });
        return;
      }
      if (row.state.actingSeat !== row.record.heroSeat) {
        res.status(400).json({ error: 'It is not currently your turn' });
        return;
      }

      const input: PlayerActionInput = {
        type: req.body?.type,
        amount: req.body?.amount !== undefined ? Number(req.body.amount) : undefined,
        usedHint: Boolean(req.body?.usedHint),
        markedForReview: Boolean(req.body?.markedForReview),
        note: req.body?.note ? String(req.body.note) : undefined,
      };

      let nextState = applyAction(row.state, input);
      nextState = advanceBots(nextState, row.record.heroSeat);

      const now = new Date().toISOString();
      const nextRecord = toHandRecord(nextState, {
        mode: row.record.mode,
        heroSeat: row.record.heroSeat,
        createdAt: row.record.createdAt,
        completedAt: nextState.isComplete ? now : undefined,
        customDeckIds: row.record.customDeckIds,
        parentHandId: row.record.parentHandId,
        branchFromActionIndex: row.record.branchFromActionIndex,
        notes: row.record.notes,
      });

      const updatedTable = db.saveActiveTable({
        tableId: row.tableId,
        mode: row.mode,
        state: nextState,
        record: nextRecord,
        meta: row.meta,
      });
      db.saveHand(nextRecord, nextState.isComplete);

      res.json(buildClientTableView(updatedTable));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/table/:tableId/hint', (req: Request, res: Response) => {
    const row = db.getActiveTable(param(req, 'tableId'));
    if (!row) {
      res.status(404).json({ error: 'Table session not found' });
      return;
    }
    const hints = getProgressiveHints(row.state, row.record.heroSeat);
    if (!hints) {
      res.status(400).json({ error: 'No active decision available for hints right now' });
      return;
    }
    res.json(hints);
  });

  app.post('/api/table/:tableId/mark', (req: Request, res: Response) => {
    const row = db.getActiveTable(param(req, 'tableId'));
    if (!row) {
      res.status(404).json({ error: 'Table session not found' });
      return;
    }
    const { actionIndex, marked, note } = req.body ?? {};
    const targetIdx =
      actionIndex !== undefined
        ? Number(actionIndex)
        : row.state.actions.length > 0
          ? row.state.actions.length - 1
          : -1;

    if (targetIdx >= 0 && targetIdx < row.state.actions.length) {
      row.state.actions[targetIdx].markedForReview = marked ?? true;
      if (note !== undefined) row.state.actions[targetIdx].note = String(note);
      row.record.actions[targetIdx].markedForReview = marked ?? true;
      if (note !== undefined) row.record.actions[targetIdx].note = String(note);
    } else if (note !== undefined) {
      row.record.notes = String(note);
    }

    const updated = db.saveActiveTable({
      tableId: row.tableId,
      mode: row.mode,
      state: row.state,
      record: row.record,
      meta: row.meta,
    });
    db.saveHand(row.record, row.state.isComplete, row.record.notes);
    res.json(buildClientTableView(updated));
  });

  app.post('/api/table/:tableId/next-hand', (req: Request, res: Response) => {
    try {
      const row = db.getActiveTable(param(req, 'tableId'));
      if (!row) {
        res.status(404).json({ error: 'Table session not found' });
        return;
      }
      const { config } = row.state;
      const defaultStack = config.bigBlind * 100;
      const nextButton = (row.state.buttonSeat + 1) % config.seatCount;
      const autoRebuy = req.body?.autoRebuy !== false;

      const nextPlayers: PlayerSetup[] = row.state.players.map((p) => ({
        seat: p.seat,
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        archetype: p.archetype,
        stack: p.stack < config.bigBlind && autoRebuy ? defaultStack : Math.max(config.bigBlind, p.stack),
      }));

      const seed = makeId('seed');
      const handId = makeId('hand');
      let state = createHand({
        handId,
        seed,
        config,
        buttonSeat: nextButton,
        players: nextPlayers,
      });
      state = advanceBots(state, row.record.heroSeat);

      const now = new Date().toISOString();
      const record = toHandRecord(state, {
        mode: row.mode === 'branched' ? 'independent' : row.mode,
        heroSeat: row.record.heroSeat,
        createdAt: now,
        completedAt: state.isComplete ? now : undefined,
      });

      const saved = db.saveActiveTable({
        tableId: row.tableId,
        mode: row.mode === 'branched' ? 'independent' : row.mode,
        state,
        record,
        meta: {
          ...row.meta,
          scenarioId: null,
          handNumber: Number(row.meta.handNumber ?? 1) + 1,
        },
      });
      db.saveHand(record, state.isComplete);
      res.json(buildClientTableView(saved));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/table/:tableId/retry', (req: Request, res: Response) => {
    try {
      const row = db.getActiveTable(param(req, 'tableId'));
      if (!row) {
        res.status(404).json({ error: 'Table session not found' });
        return;
      }
      const variant: 'exact' | 'similar' = req.body?.variant === 'similar' ? 'similar' : 'exact';
      const seed = variant === 'exact' ? row.record.seed : makeId('similar');
      const customDeckIds = variant === 'exact' ? row.record.customDeckIds : undefined;
      const handId = makeId('hand');

      let state = createHand({
        handId,
        seed,
        config: row.record.config,
        buttonSeat: row.record.buttonSeat,
        players: row.record.initialPlayers,
        customDeckIds,
      });
      state = advanceBots(state, row.record.heroSeat);

      const now = new Date().toISOString();
      const record = toHandRecord(state, {
        mode: row.record.mode,
        heroSeat: row.record.heroSeat,
        createdAt: now,
        completedAt: state.isComplete ? now : undefined,
        customDeckIds,
      });

      const saved = db.saveActiveTable({
        tableId: row.tableId,
        mode: row.mode,
        state,
        record,
        meta: {
          ...row.meta,
          retryVariant: variant,
        },
      });
      db.saveHand(record, state.isComplete);
      res.json(buildClientTableView(saved));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Saved Hands & Replayer endpoints ---
  app.get('/api/hands', (req: Request, res: Response) => {
    const markedOnly = req.query.marked === '1' || req.query.marked === 'true';
    const mode = req.query.mode ? String(req.query.mode) : undefined;
    const hands = db.listHands({ markedOnly, mode }).map((h) => {
      const finalState = replayHandToStep(h.record, h.record.actions.length);
      return {
        handId: h.handId,
        mode: h.mode,
        seed: h.seed,
        seatCount: h.record.config.seatCount,
        blinds: `${h.record.config.smallBlind}/${h.record.config.bigBlind}`,
        isComplete: h.isComplete,
        hasMarkedDecisions: h.hasMarkedDecisions,
        markedCount: h.record.actions.filter((a) => a.markedForReview).length,
        parentHandId: h.parentHandId,
        branchFromActionIndex: h.branchFromActionIndex,
        actionCount: h.record.actions.length,
        endedBy: finalState.resolution?.endedBy ?? null,
        summary: finalState.resolution?.summary ?? 'In progress',
        heroCards: finalState.players[h.heroSeat].holeCards,
        board: finalState.board,
        pot: finalState.pot,
        notes: h.notes,
        createdAt: h.createdAt,
        completedAt: h.completedAt,
      };
    });
    res.json(hands);
  });

  app.get('/api/hands/:handId/replay', (req: Request, res: Response) => {
    const saved = db.getHand(param(req, 'handId'));
    if (!saved) {
      res.status(404).json({ error: 'Saved hand not found' });
      return;
    }
    const step = req.query.step !== undefined ? Number(req.query.step) : 0;
    const revealHidden = req.query.reveal === '1' || req.query.reveal === 'true';
    const view = getReplayView(saved.record, step, saved.heroSeat, revealHidden);
    const analysisIndex = step > 0 ? step - 1 : 0;
    const decisionAnalysis =
      saved.record.actions.length > 0
        ? analyzeDecisionForReview(saved.record, Math.min(analysisIndex, saved.record.actions.length - 1), saved.heroSeat)
        : null;

    res.json({
      handId: saved.handId,
      mode: saved.mode,
      seed: saved.seed,
      heroSeat: saved.heroSeat,
      parentHandId: saved.parentHandId,
      branchFromActionIndex: saved.branchFromActionIndex,
      notes: saved.notes,
      actions: saved.record.actions,
      view,
      decisionAnalysis,
    });
  });

  app.put('/api/hands/:handId/notes', (req: Request, res: Response) => {
    const saved = db.getHand(param(req, 'handId'));
    if (!saved) {
      res.status(404).json({ error: 'Saved hand not found' });
      return;
    }
    const { notes, actionIndex, markedForReview, actionNote } = req.body ?? {};
    const record = { ...saved.record, actions: saved.record.actions.map((a) => ({ ...a })) };
    if (actionIndex !== undefined) {
      const idx = Number(actionIndex);
      if (idx >= 0 && idx < record.actions.length) {
        if (markedForReview !== undefined) record.actions[idx].markedForReview = Boolean(markedForReview);
        if (actionNote !== undefined) record.actions[idx].note = String(actionNote);
      }
    }
    const updated = db.saveHand(record, saved.isComplete, notes !== undefined ? String(notes) : saved.notes);
    res.json({ ok: true, handId: updated.handId, notes: updated.notes, hasMarkedDecisions: updated.hasMarkedDecisions });
  });

  app.post('/api/hands/:handId/branch', (req: Request, res: Response) => {
    try {
      const saved = db.getHand(param(req, 'handId'));
      if (!saved) {
        res.status(404).json({ error: 'Saved hand not found' });
        return;
      }
      const stepIndex = Math.max(0, Math.min(Number(req.body?.stepIndex ?? 0), saved.record.actions.length));
      const branchedState = replayHandToStep(saved.record, stepIndex);
      const newHandId = makeId('branch');
      const tableId = `branch-${newHandId}`;
      const stateWithNewId: TableState = {
        ...branchedState,
        handId: newHandId,
      };
      const readyState = advanceBots(stateWithNewId, saved.heroSeat);
      const now = new Date().toISOString();
      const branchedRecord = toHandRecord(readyState, {
        mode: 'branched',
        heroSeat: saved.heroSeat,
        createdAt: now,
        completedAt: readyState.isComplete ? now : undefined,
        customDeckIds: saved.record.customDeckIds,
        parentHandId: saved.handId,
        branchFromActionIndex: stepIndex,
        notes: `Branched from hand ${saved.handId} at step ${stepIndex}`,
      });

      const savedTable = db.saveActiveTable({
        tableId,
        mode: 'branched',
        state: readyState,
        record: branchedRecord,
        meta: {
          parentHandId: saved.handId,
          branchFromActionIndex: stepIndex,
          scenarioTitle: `What-If Branch (from step ${stepIndex})`,
        },
      });
      // Original hand remains completely untouched!
      db.saveHand(branchedRecord, readyState.isComplete);
      res.status(201).json(buildClientTableView(savedTable));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Decision Practice API (anti-leak pre-reveal lock + honest progress & calibration) ---
  app.get('/api/decision-practice/summary', (req: Request, res: Response) => {
    const sessionId = req.query.sessionId ? String(req.query.sessionId) : undefined;
    const activeSession = sessionId
      ? db.getDecisionSession(sessionId)
      : db.getLatestInProgressDecisionSession();
    const attempts = db.listDecisionAttempts({ revealedOnly: true }).map(sanitizeDecisionAttempt);
    const overallMetrics = db.getDecisionMetrics();
    const sessionMetrics = sessionId ? db.getDecisionMetrics(sessionId) : null;
    res.json({
      activeSession,
      attempts,
      metrics: overallMetrics,
      sessionMetrics,
    });
  });

  app.post('/api/decision-practice/session/start', (req: Request, res: Response) => {
    const body = req.body ?? {};
    const resumeExisting = Boolean(body.resumeExisting);
    if (resumeExisting) {
      const existing = db.getLatestInProgressDecisionSession();
      if (existing) {
        res.json(existing);
        return;
      }
    }
    const mode: 'five_min_sequence' | 'single_exercise' =
      body.mode === 'single_exercise' ? 'single_exercise' : 'five_min_sequence';
    const sessionId = makeId('dpsess');
    const startStep = Number(body.startStep ?? 0);
    const saved = db.saveDecisionSession({
      sessionId,
      mode,
      currentStep: startStep,
      status: 'in_progress',
      state: body.initialState ?? { startStep },
    });
    db.updateResumeState({
      hasStarted: true,
      section: 'drills',
      routeKey: 'decision_practice',
      label: `Decision Practice · Step ${startStep + 1} of 4`,
      stateJson: { mode: 'decision_practice', sessionId, step: startStep },
    });
    res.status(201).json(saved);
  });

  app.put('/api/decision-practice/session/:sessionId', (req: Request, res: Response) => {
    const sessionId = param(req, 'sessionId');
    const existing = db.getDecisionSession(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'Decision Practice session not found' });
      return;
    }
    const body = req.body ?? {};
    const status = body.status === 'completed' ? 'completed' : 'in_progress';
    const currentStep = body.currentStep !== undefined ? Number(body.currentStep) : existing.currentStep;
    const updated = db.saveDecisionSession({
      sessionId,
      mode: existing.mode,
      currentStep,
      status,
      state: body.state !== undefined ? body.state : existing.state,
    });
    if (status === 'in_progress') {
      db.updateResumeState({
        hasStarted: true,
        section: 'drills',
        routeKey: 'decision_practice',
        label: `Decision Practice · Step ${currentStep + 1} of 4`,
        stateJson: { mode: 'decision_practice', sessionId, step: currentStep },
      });
    }
    res.json(updated);
  });

  // Create a pre-reveal server-locked spot (Exercise 1 river frequency OR Exercise 4 decision review)
  // Outcome is stored ONLY in SQLite until /commit is called!
  app.post('/api/decision-practice/spot', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const exerciseType = body.exerciseType as DecisionExerciseType;
      const sessionId = body.sessionId ? String(body.sessionId) : null;
      const attemptId = makeId('dpatt');
      const explicitRetry = Boolean(body.isRetry);

      if (exerciseType === 'ex1_frequency') {
        const isIntro = body.variant === 'intro';
        const seed = body.seed ? String(body.seed) : isIntro ? 'ex1-intro-hearts' : makeId('fseed');
        const spot = generateFrequencySpot(seed, { isScripted: isIntro });
        const variantKey = isIntro ? 'ex1_intro_hearts' : `ex1_fresh_${seed}`;
        const isRetry = explicitRetry || db.hasPriorAttemptForVariant('ex1_frequency', variantKey);

        const promptSnapshot = {
          id: spot.id,
          targetSuit: spot.targetSuit,
          holeCards: spot.holeCards,
          turnBoard: spot.turnBoard,
          visibleTargetSuitIds: spot.visibleTargetSuitIds,
          totalDeckCards: spot.totalDeckCards,
          visibleCardCount: spot.visibleCardCount,
          unseenCardCount: spot.unseenCardCount,
          targetSuitInDeck: spot.targetSuitInDeck,
          targetSuitVisible: spot.targetSuitVisible,
          targetSuitRemaining: spot.targetSuitRemaining,
          prompt: spot.prompt,
        };
        const hiddenOutcome = {
          riverCard: spot.hiddenRiverCard,
          targetSuitHit: spot.hiddenTargetSuitHit,
          exactProbabilityPct: spot.exactProbabilityPct,
        };

        const row = db.upsertDecisionAttempt({
          attemptId,
          sessionId,
          exerciseType: 'ex1_frequency',
          variantKey,
          seed,
          isRetry,
          isScripted: spot.isScripted,
          usedHint: false,
          promptSnapshot,
          hiddenOutcome,
          userEstimatePct: null,
          trueProbabilityPct: spot.exactProbabilityPct,
          offeredPotAfterBet: null,
          offeredCallCost: null,
          userAction: null,
          userReason: '',
          evAtUserEstimate: null,
          evAtModelEstimate: null,
          modelProbabilityPct: spot.exactProbabilityPct,
          actionFollowedUserEstimate: null,
          arithmeticErrorTag: null,
          revealed: false,
          outcomeHappened: null,
          selfAssessment: null,
          revealedAt: null,
        });

        res.status(201).json(sanitizeDecisionAttempt(row));
        return;
      }

      if (exerciseType === 'ex4_decision_review') {
        const variant: 'authored_good_loses' | 'authored_bad_wins' | 'fresh' =
          body.variant === 'authored_good_loses'
            ? 'authored_good_loses'
            : body.variant === 'authored_bad_wins'
              ? 'authored_bad_wins'
              : 'fresh';
        const seed = body.seed ? String(body.seed) : makeId('d4');
        const spot = getDecisionReviewSpot(variant, seed);
        const isRetry = explicitRetry || db.hasPriorAttemptForVariant('ex4_decision_review', spot.variantKey);

        const promptSnapshot = {
          id: spot.id,
          title: spot.title,
          authoredType: spot.authoredType,
          heroHoleCards: spot.heroHoleCards,
          boardFive: spot.boardFive,
          potAfterOpponentBet: spot.potAfterOpponentBet,
          callCost: spot.callCost,
          finalPotIfCall: spot.finalPotIfCall,
          breakEvenPct: spot.breakEvenPct,
          opponentProfileLabel: spot.opponentProfileLabel,
          modelAssumptionNote: spot.modelAssumptionNote,
          potClarityLine: `${spot.potAfterOpponentBet} chips in the middle (includes opponent’s ${spot.callCost}-chip bet). Calling adds ${spot.callCost}, making a final pot of ${spot.finalPotIfCall}.`,
        };
        const hiddenOutcome = {
          opponentHoleCards: spot.hiddenOpponentHoleCards,
          heroWins: spot.hiddenHeroWins,
          outcomeSummary: spot.hiddenOutcomeSummary,
          modelWinPct: spot.modelWinPct,
          evAtModel: spot.evAtModel,
        };

        const row = db.upsertDecisionAttempt({
          attemptId,
          sessionId,
          exerciseType: 'ex4_decision_review',
          variantKey: spot.variantKey,
          seed: spot.seed,
          isRetry,
          isScripted: spot.isScripted,
          usedHint: false,
          promptSnapshot,
          hiddenOutcome,
          userEstimatePct: null,
          trueProbabilityPct: null,
          offeredPotAfterBet: spot.potAfterOpponentBet,
          offeredCallCost: spot.callCost,
          userAction: null,
          userReason: '',
          evAtUserEstimate: null,
          evAtModelEstimate: spot.evAtModel,
          modelProbabilityPct: spot.modelWinPct,
          actionFollowedUserEstimate: null,
          arithmeticErrorTag: null,
          revealed: false,
          outcomeHappened: null,
          selfAssessment: null,
          revealedAt: null,
        });

        res.status(201).json(sanitizeDecisionAttempt(row));
        return;
      }

      res.status(400).json({ error: `Unsupported pre-reveal spot exerciseType: ${String(exerciseType)}` });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Lock user's estimate + action + optional reason FIRST, save to SQLite, and THEN reveal outcome
  app.post('/api/decision-practice/attempt/:attemptId/commit', (req: Request, res: Response) => {
    const attemptId = param(req, 'attemptId');
    const existing = db.getDecisionAttempt(attemptId);
    if (!existing) {
      res.status(404).json({ error: 'Decision attempt not found' });
      return;
    }
    if (existing.revealed) {
      res.json({
        attempt: sanitizeDecisionAttempt(existing),
        metrics: db.getDecisionMetrics(existing.sessionId ?? undefined),
      });
      return;
    }

    const body = req.body ?? {};
    const userEstimatePct = Number(body.userEstimatePct);
    if (Number.isNaN(userEstimatePct) || userEstimatePct < 0 || userEstimatePct > 100) {
      res.status(400).json({ error: 'userEstimatePct must be a number between 0 and 100' });
      return;
    }
    const usedHint = Boolean(body.usedHint);
    const userReason = body.userReason ? String(body.userReason).trim() : '';
    const now = new Date().toISOString();

    if (existing.exerciseType === 'ex1_frequency') {
      const hidden = existing.hiddenOutcome ?? {};
      const hit = Boolean(hidden.targetSuitHit);
      const updated = db.upsertDecisionAttempt({
        ...existing,
        usedHint,
        userEstimatePct,
        userReason,
        revealed: true,
        outcomeHappened: hit,
        revealedAt: now,
      });
      res.json({
        attempt: sanitizeDecisionAttempt(updated),
        metrics: db.getDecisionMetrics(existing.sessionId ?? undefined),
      });
      return;
    }

    if (existing.exerciseType === 'ex4_decision_review') {
      const userAction: 'call' | 'fold' = body.userAction === 'fold' ? 'fold' : 'call';
      const hidden = existing.hiddenOutcome ?? {};
      const heroWins = Boolean(hidden.heroWins);
      const evalRes = evaluateDecisionAgainstModels({
        potAfterOpponentBet: existing.offeredPotAfterBet ?? 80,
        callCost: existing.offeredCallCost ?? 20,
        userEstimatePct,
        userAction,
        modelWinPct: existing.modelProbabilityPct ?? 25,
      });

      const updated = db.upsertDecisionAttempt({
        ...existing,
        usedHint,
        userEstimatePct,
        userAction,
        userReason,
        evAtUserEstimate: evalRes.evAtUserEstimate,
        evAtModelEstimate: evalRes.evAtModelEstimate,
        actionFollowedUserEstimate: evalRes.actionFollowedUserEstimate,
        hiddenOutcome: {
          ...hidden,
          evaluation: evalRes,
        },
        revealed: true,
        outcomeHappened: heroWins,
        revealedAt: now,
      });

      res.json({
        attempt: sanitizeDecisionAttempt(updated),
        evaluation: evalRes,
        metrics: db.getDecisionMetrics(existing.sessionId ?? undefined),
      });
      return;
    }

    res.status(400).json({ error: 'Attempt type does not support /commit' });
  });

  // Record deterministic/calculable attempts (Exercise 2 pricing, Exercise 3 updating, Trading debriefs)
  app.post('/api/decision-practice/attempt/record', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const exerciseType = body.exerciseType as DecisionExerciseType;
      const variantKey = String(body.variantKey || `${exerciseType}_default`);
      const explicitRetry = Boolean(body.isRetry);
      const isRetry = explicitRetry || db.hasPriorAttemptForVariant(exerciseType, variantKey);
      const now = new Date().toISOString();

      const potAfter = body.offeredPotAfterBet !== undefined && body.offeredPotAfterBet !== null ? Number(body.offeredPotAfterBet) : null;
      const callCost = body.offeredCallCost !== undefined && body.offeredCallCost !== null ? Number(body.offeredCallCost) : null;
      const userEst = body.userEstimatePct !== undefined && body.userEstimatePct !== null ? Number(body.userEstimatePct) : null;
      const trueProb = body.trueProbabilityPct !== undefined && body.trueProbabilityPct !== null ? Number(body.trueProbabilityPct) : null;
      const modelProb = body.modelProbabilityPct !== undefined && body.modelProbabilityPct !== null ? Number(body.modelProbabilityPct) : trueProb;
      const userAction = body.userAction ? String(body.userAction) : null;

      let evUser: number | null = null;
      let evModel: number | null = null;
      let actionFollowed: boolean | null =
        body.actionFollowedUserEstimate !== undefined && body.actionFollowedUserEstimate !== null
          ? Boolean(body.actionFollowedUserEstimate)
          : null;

      if (potAfter !== null && callCost !== null && userEst !== null && (userAction === 'call' || userAction === 'fold')) {
        const evalRes = evaluateDecisionAgainstModels({
          potAfterOpponentBet: potAfter,
          callCost,
          userEstimatePct: userEst,
          userAction,
          modelWinPct: modelProb ?? userEst,
        });
        evUser = evalRes.evAtUserEstimate;
        evModel = evalRes.evAtModelEstimate;
        actionFollowed = evalRes.actionFollowedUserEstimate;
      }

      const row = db.upsertDecisionAttempt({
        attemptId: makeId('dpatt'),
        sessionId: body.sessionId ? String(body.sessionId) : null,
        exerciseType,
        variantKey,
        seed: String(body.seed || variantKey),
        isRetry,
        isScripted: Boolean(body.isScripted ?? true),
        usedHint: Boolean(body.usedHint),
        promptSnapshot: body.promptSnapshot ?? {},
        hiddenOutcome: body.outcomeDetail ?? null,
        userEstimatePct: userEst,
        trueProbabilityPct: trueProb,
        offeredPotAfterBet: potAfter,
        offeredCallCost: callCost,
        userAction,
        userReason: body.userReason ? String(body.userReason) : '',
        evAtUserEstimate: evUser,
        evAtModelEstimate: evModel,
        modelProbabilityPct: modelProb,
        actionFollowedUserEstimate: actionFollowed,
        arithmeticErrorTag: body.arithmeticErrorTag ? String(body.arithmeticErrorTag) : null,
        revealed: true,
        outcomeHappened:
          body.outcomeHappened !== undefined && body.outcomeHappened !== null
            ? Boolean(body.outcomeHappened)
            : null,
        selfAssessment: null,
        revealedAt: now,
      });

      res.status(201).json({
        attempt: sanitizeDecisionAttempt(row),
        metrics: db.getDecisionMetrics(row.sessionId ?? undefined),
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/decision-practice/attempt/:attemptId/assess', (req: Request, res: Response) => {
    const attemptId = param(req, 'attemptId');
    const existing = db.getDecisionAttempt(attemptId);
    if (!existing) {
      res.status(404).json({ error: 'Decision attempt not found' });
      return;
    }
    const updated = db.upsertDecisionAttempt({
      ...existing,
      selfAssessment: {
        verdict: req.body?.verdict ?? null,
        note: req.body?.note ? String(req.body.note) : '',
        assessedAt: new Date().toISOString(),
      },
    });
    res.json(sanitizeDecisionAttempt(updated));
  });

  // --- Backup Export / Import endpoints ---
  app.get('/api/backup/export', (_req: Request, res: Response) => {
    const bundle = db.exportAllData();
    res.setHeader('Content-Disposition', 'attachment; filename="poker-zero-backup-v1.json"');
    res.json(bundle);
  });

  app.post('/api/backup/import', (req: Request, res: Response) => {
    try {
      const result = db.importAllData(req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Serve built frontend bundle if present
  if (options?.staticDir && fs.existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(options.staticDir!, 'index.html'));
    });
  }

  return app;
}
