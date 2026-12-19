import { backupData, LIVE_ID, liveResume, liveView, runLiveRequest, LiveRequest } from '@poker-zero/poker-engine';
import {
  BOT_PROFILES,
  BotArchetype,
  DecisionAttemptForStats,
  DecisionExerciseType,
  GUIDED_TABLE_SCENARIOS,
  HandRecord,
  PlayerSetup,
  TableState,
  analyzeDecisionForReview,
  applyAction,
  computeDecisionProgressMetrics,
  createHand,
  evaluateDecisionAgainstModels,
  generateFrequencySpot,
  getBeginnerHud,
  getBotActionForState,
  getDecisionReviewSpot,
  getProgressiveHints,
  getReplayView,
  replayHandToStep,
  summarizeMistakePatterns,
  toHandRecord,
} from '@poker-zero/poker-engine';
import type {
  AnalyticsResponse,
  BootstrapData,
  ClientTableView,
  DecisionAttemptClient,
  DecisionPracticeSummaryResponse,
  DecisionSessionClient,
  LessonProgressRow,
  ReplayResponse,
  ResumeState,
  SavedHandListItem,
  UserSettings,
} from './api';

const STORAGE_KEY = 'poker-zero-offline-store-v2';

const BOT_LINEUP: BotArchetype[] = [
  'cautious_beginner',
  'tight_passive',
  'loose_passive',
  'balanced',
  'aggressive',
];

const SKILL_LABELS: Record<string, string> = {
  card_reading: 'Card Reading (Rank & Suit)',
  hand_recognition: 'Hand Recognition',
  hand_comparison: 'Hand Comparisons & Tie-Breakers',
  best_five: 'Selecting the Best Five',
  table_flow: 'Table Flow & Action Order',
  betting_rules: 'Legal Actions & Bet Sizing',
  poker_math: 'Pot Odds, Outs & Math',
  strategic_decisions: 'Postflop & Strategic Decisions',
};

interface StoredActiveTable {
  tableId: string;
  mode: 'guided' | 'independent' | 'branched';
  state: TableState;
  record: HandRecord;
  meta: Record<string, unknown>;
  updatedAt: string;
}

interface StoredSavedHand {
  handId: string;
  mode: HandRecord['mode'];
  seed: string;
  heroSeat: number;
  parentHandId: string | null;
  branchFromActionIndex: number | null;
  isComplete: boolean;
  hasMarkedDecisions: boolean;
  record: HandRecord;
  notes: string;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

interface StoredSkillAttempt {
  skillKey: string;
  source: 'lesson' | 'workshop' | 'drill' | 'table';
  category: string;
  isCorrect: boolean;
  usedHint: boolean;
  mistakeTag: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

interface StoredDecisionAttempt {
  attemptId: string;
  sessionId: string | null;
  exerciseType: DecisionExerciseType;
  variantKey: string;
  seed: string;
  isRetry: boolean;
  isScripted: boolean;
  usedHint: boolean;
  promptSnapshot: Record<string, unknown>;
  hiddenOutcome: Record<string, unknown> | null;
  userEstimatePct: number | null;
  trueProbabilityPct: number | null;
  offeredPotAfterBet: number | null;
  offeredCallCost: number | null;
  userAction: string | null;
  userReason: string;
  evAtUserEstimate: number | null;
  evAtModelEstimate: number | null;
  modelProbabilityPct: number | null;
  actionFollowedUserEstimate: boolean | null;
  arithmeticErrorTag: string | null;
  revealed: boolean;
  outcomeHappened: boolean | null;
  selfAssessment: { verdict?: string; note?: string; assessedAt?: string } | null;
  createdAt: string;
  revealedAt: string | null;
}

interface OfflineStore {
  settings: UserSettings;
  resumeState: ResumeState;
  lessonProgress: LessonProgressRow[];
  activeTables: Record<string, StoredActiveTable>;
  hands: Record<string, StoredSavedHand>;
  skillAttempts: StoredSkillAttempt[];
  decisionSessions: Record<string, DecisionSessionClient>;
  decisionAttempts: Record<string, StoredDecisionAttempt>;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function createEmptyStore(): OfflineStore {
  const now = new Date().toISOString();
  return {
    settings: {
      reducedMotion: false,
      fourColorDeck: false,
      speakCards: false,
      defaultSmallBlind: 1,
      defaultBigBlind: 2,
      defaultSeatCount: 2,
      updatedAt: now,
    },
    resumeState: {
      hasStarted: false,
      section: 'welcome',
      routeKey: 'welcome',
      label: 'Start your first lesson',
      stateJson: {},
      updatedAt: now,
    },
    lessonProgress: [],
    activeTables: {},
    hands: {},
    skillAttempts: [],
    decisionSessions: {},
    decisionAttempts: {},
  };
}

function loadStore(): OfflineStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const empty = createEmptyStore();
    if (raw === null) return empty;
    const parsed = JSON.parse(raw);
    const object = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!object(parsed) || !object(parsed.settings) || !object(parsed.resumeState) ||
        !Array.isArray(parsed.lessonProgress) || !Array.isArray(parsed.skillAttempts) ||
        !object(parsed.hands) || !object(parsed.activeTables) ||
        ['decisionSessions','decisionAttempts'].some(k => k in parsed && !object(parsed[k]))) {
      throw new Error('Invalid save');
    }
    return {...empty, ...parsed, settings: {...empty.settings,...parsed.settings}};
  } catch {
    throw new Error('Cannot read saved progress on this device. Your data has been left untouched. Check browser storage and retry.');
  }
}

function saveStore(store: OfflineStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    throw new Error('Could not save on this device. Free up storage and retry before closing the app.');
  }
}

function buildPlayers(seatCount: number, startingStack: number, mode: 'guided' | 'independent'): PlayerSetup[] {
  const players: PlayerSetup[] = [{ seat: 0, id: 'hero', name: 'You', isHuman: true, stack: startingStack }];
  for (let i = 1; i < seatCount; i++) {
    const arch = mode === 'guided' && seatCount === 2 ? 'cautious_beginner' : BOT_LINEUP[(i - 1) % BOT_LINEUP.length];
    const profile = BOT_PROFILES[arch];
    players.push({ seat: i, id: `bot-${i}`, name: profile.name, isHuman: false, archetype: arch, stack: startingStack });
  }
  return players;
}

function advanceBots(state: TableState, heroSeat: number): TableState {
  let cur = state;
  let guard = 0;
  while (!cur.isComplete && cur.actingSeat !== null && cur.actingSeat !== heroSeat && guard < 60) {
    cur = applyAction(cur, getBotActionForState(cur, cur.actingSeat));
    guard += 1;
  }
  return cur;
}

function toClientTableView(row: StoredActiveTable): ClientTableView {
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

function persistHandInStore(store: OfflineStore, record: HandRecord, isComplete: boolean, notes?: string): void {
  const now = new Date().toISOString();
  const existing = store.hands[record.handId];
  const finalNotes = notes ?? existing?.notes ?? record.notes ?? '';
  const hasMarked = record.actions.some((a) => Boolean(a.markedForReview));
  const completedAt = isComplete ? (record.completedAt ?? existing?.completedAt ?? now) : null;
  const rec: HandRecord = { ...record, notes: finalNotes, completedAt: completedAt ?? undefined };
  store.hands[rec.handId] = {
    handId: rec.handId,
    mode: rec.mode,
    seed: rec.seed,
    heroSeat: rec.heroSeat,
    parentHandId: rec.parentHandId ?? null,
    branchFromActionIndex: rec.branchFromActionIndex ?? null,
    isComplete,
    hasMarkedDecisions: hasMarked,
    record: rec,
    notes: finalNotes,
    createdAt: rec.createdAt,
    completedAt,
    updatedAt: now,
  };
}

function computeAnalytics(store: OfflineStore): AnalyticsResponse {
  const bySkill = new Map<string, { indTotal: number; indCorrect: number; hintTotal: number; hintCorrect: number }>();
  for (const key of Object.keys(SKILL_LABELS)) {
    bySkill.set(key, { indTotal: 0, indCorrect: 0, hintTotal: 0, hintCorrect: 0 });
  }
  for (const a of store.skillAttempts) {
    const b = bySkill.get(a.skillKey) ?? { indTotal: 0, indCorrect: 0, hintTotal: 0, hintCorrect: 0 };
    if (a.usedHint) {
      b.hintTotal += 1;
      if (a.isCorrect) b.hintCorrect += 1;
    } else {
      b.indTotal += 1;
      if (a.isCorrect) b.indCorrect += 1;
    }
    bySkill.set(a.skillKey, b);
  }
  const skills = [...bySkill.entries()].map(([skillKey, s]) => ({
    skillKey,
    label: SKILL_LABELS[skillKey] ?? skillKey,
    totalAttempts: s.indTotal + s.hintTotal,
    independentAttempts: s.indTotal,
    independentCorrect: s.indCorrect,
    independentAccuracyPct: s.indTotal > 0 ? Math.round((s.indCorrect / s.indTotal) * 100) : 0,
    hintedAttempts: s.hintTotal,
    hintedCorrect: s.hintCorrect,
    hintedAccuracyPct: s.hintTotal > 0 ? Math.round((s.hintCorrect / s.hintTotal) * 100) : 0,
  }));
  const mistakePatterns = summarizeMistakePatterns(store.skillAttempts);
  const hands = Object.values(store.hands);
  return {
    skills,
    mistakePatterns,
    totals: {
      totalAttempts: store.skillAttempts.length,
      independentAttempts: store.skillAttempts.filter((a) => !a.usedHint).length,
      independentCorrect: store.skillAttempts.filter((a) => !a.usedHint && a.isCorrect).length,
      hintedAttempts: store.skillAttempts.filter((a) => a.usedHint).length,
      hintedCorrect: store.skillAttempts.filter((a) => a.usedHint && a.isCorrect).length,
      handsPlayed: hands.length,
      markedHands: hands.filter((h) => h.hasMarkedDecisions).length,
      lessonsCompleted: store.lessonProgress.filter((l) => l.status === 'completed').length,
    },
  };
}

function sanitizeDpAttempt(row: StoredDecisionAttempt): DecisionAttemptClient {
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

function computeDpMetrics(store: OfflineStore, sessionId?: string) {
  const rows = Object.values(store.decisionAttempts).filter(
    (r) => r.revealed && (!sessionId || r.sessionId === sessionId),
  );
  const statsInput: DecisionAttemptForStats[] = rows.map((r) => ({
    exerciseType: r.exerciseType,
    isRetry: r.isRetry,
    isScripted: r.isScripted,
    usedHint: r.usedHint,
    userEstimatePct: r.userEstimatePct,
    trueProbabilityPct: r.trueProbabilityPct,
    actionFollowedUserEstimate: r.actionFollowedUserEstimate,
    arithmeticErrorTag: r.arithmeticErrorTag,
    revealed: r.revealed,
    outcomeHappened: r.outcomeHappened,
  }));
  return computeDecisionProgressMetrics(statsInput);
}

function startOrCreateTable(
  store: OfflineStore,
  body: {
    mode: 'guided' | 'independent';
    tableId?: string;
    scenarioId?: string;
    seatCount?: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
    openHandRefInitially?: boolean;
  },
): ClientTableView {
  const mode = body.mode === 'independent' ? 'independent' : 'guided';
  const tableId = body.tableId || (mode === 'guided' ? 'guided-main' : 'independent-main');
  let seatCount = Math.min(6, Math.max(2, Number(body.seatCount ?? 2)));
  let smallBlind = Math.max(1, Number(body.smallBlind ?? 1));
  let bigBlind = Math.max(smallBlind * 2, Number(body.bigBlind ?? 2));
  let startingStack = Math.max(bigBlind * 20, Number(body.startingStack ?? bigBlind * 100));
  let buttonSeat = 0;
  let customDeckIds: string[] | undefined;
  let teachingBanner = '';
  let scenarioTitle = mode === 'guided' ? 'Guided Practice Table' : 'Independent Cash Table';

  if (body.scenarioId) {
    const sc = GUIDED_TABLE_SCENARIOS.find((s) => s.id === body.scenarioId);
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

  const seed = makeId('seed');
  const handId = makeId('hand');
  let state = createHand({
    handId,
    seed,
    config: { smallBlind, bigBlind, seatCount },
    buttonSeat,
    players: buildPlayers(seatCount, startingStack, mode),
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

  const row: StoredActiveTable = {
    tableId,
    mode,
    state,
    record,
    meta: {
      scenarioId: body.scenarioId ?? null,
      scenarioTitle,
      teachingBanner,
      handNumber: 1,
      openHandRefInitially: Boolean(body.openHandRefInitially),
    },
    updatedAt: now,
  };
  store.activeTables[tableId] = row;
  persistHandInStore(store, record, state.isComplete);
  saveStore(store);
  return toClientTableView(row);
}

/** 100% in-browser offline backend powered by @poker-zero/poker-engine + localStorage */
export const localBackend = {
  async liveTable(command:LiveRequest) {
    const store=loadStore();
    const prev=store.activeTables[LIVE_ID];
    const now=new Date().toISOString();
    const row=runLiveRequest(prev, command, {id:makeId('live'),seed:makeId('seed'),now});
    const result=liveView(row);
    if(row!==prev){
      store.activeTables[LIVE_ID]={...row,tableId:LIVE_ID,mode:'independent',updatedAt:now};
      if(!result.school.pending)persistHandInStore(store,row.record,row.state.isComplete);
    }
    store.resumeState={...liveResume(row),updatedAt:now};
    saveStore(store);
    return result;
  },

  async bootstrap(): Promise<BootstrapData> {
    const store = loadStore();
    return {
      settings: store.settings,
      resumeState: store.resumeState,
      lessonProgress: store.lessonProgress,
      activeTables: Object.values(store.activeTables).map((t) => ({
        tableId: t.tableId,
        mode: t.mode,
        handId: t.state.handId,
        street: t.state.street,
        isComplete: t.state.isComplete,
        seatCount: t.state.config.seatCount,
        updatedAt: t.updatedAt,
      })),
      analytics: computeAnalytics(store),
      dbPath: 'On-Device Offline Storage (Safari / Browser)',
    };
  },

  async updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
    const store = loadStore();
    store.settings = {
      ...store.settings,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    return store.settings;
  },

  async updateResume(patch: Partial<ResumeState>): Promise<ResumeState> {
    const store = loadStore();
    store.resumeState = {
      ...store.resumeState,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    return store.resumeState;
  },

  async saveLessonProgress(
    lessonId: string,
    body: {
      status: 'not_started' | 'in_progress' | 'completed';
      stepIndex: number;
      checkpoint?: Record<string, unknown>;
      completedIndependently?: boolean;
    },
  ): Promise<LessonProgressRow> {
    const store = loadStore();
    const row: LessonProgressRow = {
      lessonId,
      status: body.status,
      stepIndex: body.stepIndex,
      checkpoint: body.checkpoint ?? {},
      completedIndependently: body.completedIndependently ?? true,
      updatedAt: new Date().toISOString(),
    };
    store.lessonProgress = [...store.lessonProgress.filter((l) => l.lessonId !== lessonId), row];
    saveStore(store);
    return row;
  },

  async recordAttempt(body: {
    skillKey: string;
    source: 'lesson' | 'workshop' | 'drill' | 'table';
    category: string;
    isCorrect: boolean;
    usedHint: boolean;
    mistakeTag?: string | null;
    detail?: Record<string, unknown>;
  }) {
    const store = loadStore();
    const item: StoredSkillAttempt = {
      skillKey: body.skillKey,
      source: body.source,
      category: body.category,
      isCorrect: body.isCorrect,
      usedHint: body.usedHint,
      mistakeTag: body.mistakeTag ?? null,
      detail: body.detail ?? {},
      createdAt: new Date().toISOString(),
    };
    store.skillAttempts.unshift(item);
    saveStore(store);
    return item;
  },

  async getAnalytics(): Promise<AnalyticsResponse> {
    return computeAnalytics(loadStore());
  },

  async getTable(tableId: string): Promise<ClientTableView> {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table session not found');
    return toClientTableView(row);
  },

  async ensureTable(body: {
    mode: 'guided' | 'independent';
    tableId?: string;
    scenarioId?: string;
    seatCount?: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
  }): Promise<ClientTableView> {
    const store = loadStore();
    const tableId = body.tableId || (body.mode === 'independent' ? 'independent-main' : 'guided-main');
    if (store.activeTables[tableId]) return toClientTableView(store.activeTables[tableId]);
    return startOrCreateTable(store, body);
  },

  async startTable(body: {
    mode: 'guided' | 'independent';
    tableId?: string;
    scenarioId?: string;
    seatCount?: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
    openHandRefInitially?: boolean;
  }): Promise<ClientTableView> {
    return startOrCreateTable(loadStore(), body);
  },

  async sendTableAction(
    tableId: string,
    body: {
      type: string;
      amount?: number;
      usedHint?: boolean;
      markedForReview?: boolean;
      note?: string;
    },
  ): Promise<ClientTableView> {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table session not found');
    let nextState = applyAction(row.state, {
      type: body.type as 'fold' | 'check' | 'call' | 'bet' | 'raise',
      amount: body.amount,
      usedHint: body.usedHint,
      markedForReview: body.markedForReview,
      note: body.note,
    });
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
    const updated: StoredActiveTable = {
      ...row,
      state: nextState,
      record: nextRecord,
      updatedAt: now,
    };
    store.activeTables[tableId] = updated;
    persistHandInStore(store, nextRecord, nextState.isComplete);
    saveStore(store);
    return toClientTableView(updated);
  },

  async getTableHint(tableId: string) {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table not found');
    const hints = getProgressiveHints(row.state, row.record.heroSeat);
    if (!hints) throw new Error('No active hint available');
    return hints;
  },

  async markTableDecision(
    tableId: string,
    body: { actionIndex?: number; marked?: boolean; note?: string },
  ): Promise<ClientTableView> {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table not found');
    const idx = body.actionIndex !== undefined ? body.actionIndex : row.state.actions.length - 1;
    if (idx >= 0 && idx < row.state.actions.length) {
      row.state.actions[idx].markedForReview = body.marked ?? true;
      row.record.actions[idx].markedForReview = body.marked ?? true;
      if (body.note !== undefined) {
        row.state.actions[idx].note = body.note;
        row.record.actions[idx].note = body.note;
      }
    }
    row.updatedAt = new Date().toISOString();
    persistHandInStore(store, row.record, row.state.isComplete);
    saveStore(store);
    return toClientTableView(row);
  },

  async nextHand(tableId: string, autoRebuy = true): Promise<ClientTableView> {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table not found');
    const { config } = row.state;
    const defaultStack = config.bigBlind * 100;
    const nextButton = (row.state.buttonSeat + 1) % config.seatCount;
    const nextPlayers: PlayerSetup[] = row.state.players.map((p) => ({
      seat: p.seat,
      id: p.id,
      name: p.name,
      isHuman: p.isHuman,
      archetype: p.archetype,
      stack: p.stack < config.bigBlind && autoRebuy ? defaultStack : Math.max(config.bigBlind, p.stack),
    }));
    let state = createHand({
      handId: makeId('hand'),
      seed: makeId('seed'),
      config,
      buttonSeat: nextButton,
      players: nextPlayers,
    });
    state = advanceBots(state, row.record.heroSeat);
    const now = new Date().toISOString();
    const mode = row.mode === 'branched' ? 'independent' : row.mode;
    const record = toHandRecord(state, {
      mode,
      heroSeat: row.record.heroSeat,
      createdAt: now,
      completedAt: state.isComplete ? now : undefined,
    });
    const updated: StoredActiveTable = {
      tableId,
      mode,
      state,
      record,
      meta: { ...row.meta, scenarioId: null, handNumber: Number(row.meta.handNumber ?? 1) + 1 },
      updatedAt: now,
    };
    store.activeTables[tableId] = updated;
    persistHandInStore(store, record, state.isComplete);
    saveStore(store);
    return toClientTableView(updated);
  },

  async retryHand(tableId: string, variant: 'exact' | 'similar'): Promise<ClientTableView> {
    const store = loadStore();
    const row = store.activeTables[tableId];
    if (!row) throw new Error('Table not found');
    const seed = variant === 'exact' ? row.record.seed : makeId('similar');
    const customDeckIds = variant === 'exact' ? row.record.customDeckIds : undefined;
    let state = createHand({
      handId: makeId('hand'),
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
    const updated: StoredActiveTable = {
      ...row,
      state,
      record,
      meta: { ...row.meta, retryVariant: variant },
      updatedAt: now,
    };
    store.activeTables[tableId] = updated;
    persistHandInStore(store, record, state.isComplete);
    saveStore(store);
    return toClientTableView(updated);
  },

  async listHands(params?: { markedOnly?: boolean; mode?: string }): Promise<SavedHandListItem[]> {
    const store = loadStore();
    return Object.values(store.hands)
      .filter((h) => (!params?.markedOnly || h.hasMarkedDecisions) && (!params?.mode || h.mode === params.mode))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((h) => {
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
  },

  async getReplay(handId: string, step: number, revealHidden = false): Promise<ReplayResponse> {
    const store = loadStore();
    const saved = store.hands[handId];
    if (!saved) throw new Error('Saved hand not found');
    const view = getReplayView(saved.record, step, saved.heroSeat, revealHidden);
    const analysisIndex = step > 0 ? step - 1 : 0;
    const decisionAnalysis =
      saved.record.actions.length > 0
        ? analyzeDecisionForReview(
            saved.record,
            Math.min(analysisIndex, saved.record.actions.length - 1),
            saved.heroSeat,
          )
        : null;
    return {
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
    };
  },

  async saveHandNotes(
    handId: string,
    body: { notes?: string; actionIndex?: number; markedForReview?: boolean; actionNote?: string },
  ) {
    const store = loadStore();
    const saved = store.hands[handId];
    if (!saved) throw new Error('Saved hand not found');
    if (body.actionIndex !== undefined && saved.record.actions[body.actionIndex]) {
      if (body.markedForReview !== undefined) {
        saved.record.actions[body.actionIndex].markedForReview = body.markedForReview;
      }
      if (body.actionNote !== undefined) {
        saved.record.actions[body.actionIndex].note = body.actionNote;
      }
    }
    persistHandInStore(store, saved.record, saved.isComplete, body.notes ?? saved.notes);
    saveStore(store);
    return { ok: true, handId };
  },

  async branchHand(handId: string, stepIndex: number): Promise<ClientTableView> {
    const store = loadStore();
    const saved = store.hands[handId];
    if (!saved) throw new Error('Saved hand not found');
    const clamped = Math.max(0, Math.min(stepIndex, saved.record.actions.length));
    const branchedState = replayHandToStep(saved.record, clamped);
    const newHandId = makeId('branch');
    const tableId = `branch-${newHandId}`;
    const readyState = advanceBots({ ...branchedState, handId: newHandId }, saved.heroSeat);
    const now = new Date().toISOString();
    const branchedRecord = toHandRecord(readyState, {
      mode: 'branched',
      heroSeat: saved.heroSeat,
      createdAt: now,
      completedAt: readyState.isComplete ? now : undefined,
      customDeckIds: saved.record.customDeckIds,
      parentHandId: saved.handId,
      branchFromActionIndex: clamped,
      notes: `Branched from hand ${saved.handId} at step ${clamped}`,
    });
    const row: StoredActiveTable = {
      tableId,
      mode: 'branched',
      state: readyState,
      record: branchedRecord,
      meta: { parentHandId: saved.handId, branchFromActionIndex: clamped },
      updatedAt: now,
    };
    store.activeTables[tableId] = row;
    persistHandInStore(store, branchedRecord, readyState.isComplete);
    saveStore(store);
    return toClientTableView(row);
  },

  async exportBackup() {
    const store = loadStore();
    return {
      app: 'poker-zero',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      data: {
        settings: store.settings,
        resumeState: store.resumeState,
        lessonProgress: store.lessonProgress,
        hands: Object.values(store.hands),
        activeTables: Object.values(store.activeTables),
        skillAttempts: store.skillAttempts,
        decisionSessions: Object.values(store.decisionSessions),
        decisionAttempts: Object.values(store.decisionAttempts),
      },
    };
  },

  async importBackup(raw: unknown) {
    const data = backupData(raw);
    const next = createEmptyStore();
    if (data.settings) next.settings = data.settings as UserSettings;
    if (data.resumeState) next.resumeState = data.resumeState as ResumeState;
    next.lessonProgress = data.lessonProgress as LessonProgressRow[];
    for (const h of data.hands as StoredSavedHand[]) {
      if (h?.handId) next.hands[h.handId] = h;
    }
    if (Array.isArray(data.activeTables)) {
      for (const t of data.activeTables as StoredActiveTable[]) {
        if (t?.tableId) next.activeTables[t.tableId] = t;
      }
    }
    if (Array.isArray(data.skillAttempts)) {
      next.skillAttempts = data.skillAttempts as StoredSkillAttempt[];
    }
    if (Array.isArray(data.decisionSessions)) {
      for (const s of data.decisionSessions as DecisionSessionClient[]) {
        if (s?.sessionId) next.decisionSessions[s.sessionId] = s;
      }
    }
    if (Array.isArray(data.decisionAttempts)) {
      for (const a of data.decisionAttempts as StoredDecisionAttempt[]) {
        if (a?.attemptId) next.decisionAttempts[a.attemptId] = a;
      }
    }
    saveStore(next);
    return {
      ok: true,
      importedHands: Object.keys(next.hands).length,
      importedLessons: next.lessonProgress.length,
      importedAttempts: next.skillAttempts.length,
    };
  },

  // --- Decision Practice (offline localStorage + engine) ---
  async getDecisionPracticeSummary(sessionId?: string): Promise<DecisionPracticeSummaryResponse> {
    const store = loadStore();
    const sessions = Object.values(store.decisionSessions).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    const activeSession = sessionId
      ? (store.decisionSessions[sessionId] ?? null)
      : (sessions.find((s) => s.status === 'in_progress') ?? null);
    const attempts = Object.values(store.decisionAttempts)
      .filter((a) => a.revealed)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(sanitizeDpAttempt);
    return {
      activeSession,
      attempts,
      metrics: computeDpMetrics(store),
      sessionMetrics: sessionId ? computeDpMetrics(store, sessionId) : null,
    };
  },

  async startDecisionSession(body: {
    mode?: 'five_min_sequence' | 'single_exercise';
    startStep?: number;
    resumeExisting?: boolean;
    initialState?: Record<string, unknown>;
  }): Promise<DecisionSessionClient> {
    const store = loadStore();
    if (body.resumeExisting) {
      const existing = Object.values(store.decisionSessions)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .find((s) => s.status === 'in_progress');
      if (existing) return existing;
    }
    const now = new Date().toISOString();
    const startStep = Number(body.startStep ?? 0);
    const sess: DecisionSessionClient = {
      sessionId: makeId('dpsess'),
      mode: body.mode === 'single_exercise' ? 'single_exercise' : 'five_min_sequence',
      currentStep: startStep,
      status: 'in_progress',
      state: body.initialState ?? { startStep },
      createdAt: now,
      completedAt: null,
      updatedAt: now,
    };
    store.decisionSessions[sess.sessionId] = sess;
    store.resumeState = {
      hasStarted: true,
      section: 'drills',
      routeKey: 'decision_practice',
      label: `Decision Practice · Step ${startStep + 1} of 4`,
      stateJson: { mode: 'decision_practice', sessionId: sess.sessionId, step: startStep },
      updatedAt: now,
    };
    saveStore(store);
    return sess;
  },

  async updateDecisionSession(
    sessionId: string,
    body: { currentStep?: number; status?: 'in_progress' | 'completed'; state?: Record<string, unknown> },
  ): Promise<DecisionSessionClient> {
    const store = loadStore();
    const existing = store.decisionSessions[sessionId];
    if (!existing) throw new Error('Decision session not found');
    const now = new Date().toISOString();
    const status = body.status === 'completed' ? 'completed' : 'in_progress';
    const currentStep = body.currentStep !== undefined ? body.currentStep : existing.currentStep;
    const updated: DecisionSessionClient = {
      ...existing,
      currentStep,
      status,
      state: body.state ?? existing.state,
      completedAt: status === 'completed' ? (existing.completedAt ?? now) : null,
      updatedAt: now,
    };
    store.decisionSessions[sessionId] = updated;
    if (status === 'in_progress') {
      store.resumeState = {
        hasStarted: true,
        section: 'drills',
        routeKey: 'decision_practice',
        label: `Decision Practice · Step ${currentStep + 1} of 4`,
        stateJson: { mode: 'decision_practice', sessionId, step: currentStep },
        updatedAt: now,
      };
    }
    saveStore(store);
    return updated;
  },

  async createDecisionSpot(body: {
    exerciseType: 'ex1_frequency' | 'ex4_decision_review';
    sessionId?: string | null;
    variant?: string;
    seed?: string;
    isRetry?: boolean;
  }): Promise<DecisionAttemptClient> {
    const store = loadStore();
    const attemptId = makeId('dpatt');
    const now = new Date().toISOString();
    const priorMatch = (exType: DecisionExerciseType, vk: string) =>
      Object.values(store.decisionAttempts).some(
        (a) => a.exerciseType === exType && a.variantKey === vk && a.revealed,
      );

    if (body.exerciseType === 'ex1_frequency') {
      const isIntro = body.variant === 'intro';
      const seed = body.seed ? String(body.seed) : isIntro ? 'ex1-intro-hearts' : makeId('fseed');
      const spot = generateFrequencySpot(seed, { isScripted: isIntro });
      const variantKey = isIntro ? 'ex1_intro_hearts' : `ex1_fresh_${seed}`;
      const row: StoredDecisionAttempt = {
        attemptId,
        sessionId: body.sessionId ?? null,
        exerciseType: 'ex1_frequency',
        variantKey,
        seed,
        isRetry: Boolean(body.isRetry) || priorMatch('ex1_frequency', variantKey),
        isScripted: spot.isScripted,
        usedHint: false,
        promptSnapshot: {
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
        },
        hiddenOutcome: {
          riverCard: spot.hiddenRiverCard,
          targetSuitHit: spot.hiddenTargetSuitHit,
          exactProbabilityPct: spot.exactProbabilityPct,
        },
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
        createdAt: now,
        revealedAt: null,
      };
      store.decisionAttempts[attemptId] = row;
      saveStore(store);
      return sanitizeDpAttempt(row);
    }

    const variant: 'authored_good_loses' | 'authored_bad_wins' | 'fresh' =
      body.variant === 'authored_good_loses'
        ? 'authored_good_loses'
        : body.variant === 'authored_bad_wins'
          ? 'authored_bad_wins'
          : 'fresh';
    const seed = body.seed ? String(body.seed) : makeId('d4');
    const spot = getDecisionReviewSpot(variant, seed);
    const row: StoredDecisionAttempt = {
      attemptId,
      sessionId: body.sessionId ?? null,
      exerciseType: 'ex4_decision_review',
      variantKey: spot.variantKey,
      seed: spot.seed,
      isRetry: Boolean(body.isRetry) || priorMatch('ex4_decision_review', spot.variantKey),
      isScripted: spot.isScripted,
      usedHint: false,
      promptSnapshot: {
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
      },
      hiddenOutcome: {
        opponentHoleCards: spot.hiddenOpponentHoleCards,
        heroWins: spot.hiddenHeroWins,
        outcomeSummary: spot.hiddenOutcomeSummary,
        modelWinPct: spot.modelWinPct,
        evAtModel: spot.evAtModel,
      },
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
      createdAt: now,
      revealedAt: null,
    };
    store.decisionAttempts[attemptId] = row;
    saveStore(store);
    return sanitizeDpAttempt(row);
  },

  async commitDecisionAttempt(
    attemptId: string,
    body: {
      userEstimatePct: number;
      userAction?: 'call' | 'fold';
      userReason?: string;
      usedHint?: boolean;
    },
  ) {
    const store = loadStore();
    const existing = store.decisionAttempts[attemptId];
    if (!existing) throw new Error('Decision attempt not found');
    if (existing.revealed) {
      return {
        attempt: sanitizeDpAttempt(existing),
        metrics: computeDpMetrics(store, existing.sessionId ?? undefined),
      };
    }
    const now = new Date().toISOString();

    if (existing.exerciseType === 'ex1_frequency') {
      existing.usedHint = Boolean(body.usedHint);
      existing.userEstimatePct = body.userEstimatePct;
      existing.userReason = body.userReason?.trim() ?? '';
      existing.revealed = true;
      existing.outcomeHappened = Boolean(existing.hiddenOutcome?.targetSuitHit);
      existing.revealedAt = now;
      saveStore(store);
      return {
        attempt: sanitizeDpAttempt(existing),
        metrics: computeDpMetrics(store, existing.sessionId ?? undefined),
      };
    }

    const userAction: 'call' | 'fold' = body.userAction === 'fold' ? 'fold' : 'call';
    const evalRes = evaluateDecisionAgainstModels({
      potAfterOpponentBet: existing.offeredPotAfterBet ?? 80,
      callCost: existing.offeredCallCost ?? 20,
      userEstimatePct: body.userEstimatePct,
      userAction,
      modelWinPct: existing.modelProbabilityPct ?? 25,
    });
    existing.usedHint = Boolean(body.usedHint);
    existing.userEstimatePct = body.userEstimatePct;
    existing.userAction = userAction;
    existing.userReason = body.userReason?.trim() ?? '';
    existing.evAtUserEstimate = evalRes.evAtUserEstimate;
    existing.evAtModelEstimate = evalRes.evAtModelEstimate;
    existing.actionFollowedUserEstimate = evalRes.actionFollowedUserEstimate;
    existing.hiddenOutcome = { ...(existing.hiddenOutcome ?? {}), evaluation: evalRes };
    existing.revealed = true;
    existing.outcomeHappened = Boolean(existing.hiddenOutcome?.heroWins);
    existing.revealedAt = now;
    saveStore(store);
    return {
      attempt: sanitizeDpAttempt(existing),
      evaluation: evalRes,
      metrics: computeDpMetrics(store, existing.sessionId ?? undefined),
    };
  },

  async recordDecisionAttempt(body: {
    sessionId?: string | null;
    exerciseType: DecisionExerciseType;
    variantKey: string;
    seed?: string;
    isRetry?: boolean;
    isScripted?: boolean;
    usedHint?: boolean;
    promptSnapshot?: Record<string, unknown>;
    outcomeDetail?: Record<string, unknown> | null;
    userEstimatePct?: number | null;
    trueProbabilityPct?: number | null;
    offeredPotAfterBet?: number | null;
    offeredCallCost?: number | null;
    userAction?: string | null;
    userReason?: string;
    modelProbabilityPct?: number | null;
    actionFollowedUserEstimate?: boolean | null;
    arithmeticErrorTag?: string | null;
    outcomeHappened?: boolean | null;
  }) {
    const store = loadStore();
    const prior = Object.values(store.decisionAttempts).some(
      (a) => a.exerciseType === body.exerciseType && a.variantKey === body.variantKey && a.revealed,
    );
    const now = new Date().toISOString();
    const potAfter = body.offeredPotAfterBet ?? null;
    const callCost = body.offeredCallCost ?? null;
    const userEst = body.userEstimatePct ?? null;
    const trueProb = body.trueProbabilityPct ?? null;
    const modelProb = body.modelProbabilityPct ?? trueProb;
    const userAction = body.userAction ?? null;

    let evUser: number | null = null;
    let evModel: number | null = null;
    let actionFollowed: boolean | null = body.actionFollowedUserEstimate ?? null;
    if (potAfter !== null && callCost !== null && userEst !== null && (userAction === 'call' || userAction === 'fold')) {
      const ev = evaluateDecisionAgainstModels({
        potAfterOpponentBet: potAfter,
        callCost,
        userEstimatePct: userEst,
        userAction,
        modelWinPct: modelProb ?? userEst,
      });
      evUser = ev.evAtUserEstimate;
      evModel = ev.evAtModelEstimate;
      actionFollowed = ev.actionFollowedUserEstimate;
    }

    const row: StoredDecisionAttempt = {
      attemptId: makeId('dpatt'),
      sessionId: body.sessionId ?? null,
      exerciseType: body.exerciseType,
      variantKey: body.variantKey,
      seed: body.seed ?? body.variantKey,
      isRetry: Boolean(body.isRetry) || prior,
      isScripted: Boolean(body.isScripted ?? true),
      usedHint: Boolean(body.usedHint),
      promptSnapshot: body.promptSnapshot ?? {},
      hiddenOutcome: body.outcomeDetail ?? null,
      userEstimatePct: userEst,
      trueProbabilityPct: trueProb,
      offeredPotAfterBet: potAfter,
      offeredCallCost: callCost,
      userAction,
      userReason: body.userReason ?? '',
      evAtUserEstimate: evUser,
      evAtModelEstimate: evModel,
      modelProbabilityPct: modelProb,
      actionFollowedUserEstimate: actionFollowed,
      arithmeticErrorTag: body.arithmeticErrorTag ?? null,
      revealed: true,
      outcomeHappened: body.outcomeHappened ?? null,
      selfAssessment: null,
      createdAt: now,
      revealedAt: now,
    };
    store.decisionAttempts[row.attemptId] = row;
    saveStore(store);
    return {
      attempt: sanitizeDpAttempt(row),
      metrics: computeDpMetrics(store, row.sessionId ?? undefined),
    };
  },

  async assessDecisionAttempt(attemptId: string, body: { verdict: string; note?: string }) {
    const store = loadStore();
    const existing = store.decisionAttempts[attemptId];
    if (!existing) throw new Error('Decision attempt not found');
    existing.selfAssessment = {
      verdict: body.verdict,
      note: body.note ?? '',
      assessedAt: new Date().toISOString(),
    };
    saveStore(store);
    return sanitizeDpAttempt(existing);
  },
};
