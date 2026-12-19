import { reportStorageError } from './storage';
import type {
  LiveView, LiveRequest,
  ActionRecord,
  BeginnerHud,
  Card,
  DecisionEvaluationResult,
  DecisionExerciseType,
  DecisionProgressMetrics,
  DecisionReviewAnalysis,
  HandResolution,
  MistakePatternSummary,
  ProgressiveHints,
  ReplayView,
  SidePot,
  Street,
  TableConfig,
} from '@poker-zero/poker-engine';

export interface UserSettings {
  reducedMotion: boolean;
  fourColorDeck: boolean;
  speakCards: boolean;
  defaultSmallBlind: number;
  defaultBigBlind: number;
  defaultSeatCount: number;
  updatedAt: string;
}

export interface ResumeState {
  hasStarted: boolean;
  section: 'welcome' | 'learn' | 'play' | 'drills' | 'review';
  routeKey: string;
  label: string;
  stateJson: Record<string, unknown>;
  updatedAt: string;
}

export interface LessonProgressRow {
  lessonId: string;
  status: 'not_started' | 'in_progress' | 'completed';
  stepIndex: number;
  checkpoint: Record<string, unknown>;
  completedIndependently: boolean;
  updatedAt: string;
}

export interface SkillMasterySummary {
  skillKey: string;
  label: string;
  totalAttempts: number;
  independentAttempts: number;
  independentCorrect: number;
  independentAccuracyPct: number;
  hintedAttempts: number;
  hintedCorrect: number;
  hintedAccuracyPct: number;
}

export interface AnalyticsResponse {
  skills: SkillMasterySummary[];
  mistakePatterns: MistakePatternSummary[];
  totals: {
    totalAttempts: number;
    independentAttempts: number;
    independentCorrect: number;
    hintedAttempts: number;
    hintedCorrect: number;
    handsPlayed: number;
    markedHands: number;
    lessonsCompleted: number;
  };
}

export interface ActiveTableSummary {
  tableId: string;
  mode: 'guided' | 'independent' | 'branched';
  handId: string;
  street: Street;
  isComplete: boolean;
  seatCount: number;
  updatedAt: string;
}

export interface BootstrapData {
  settings: UserSettings;
  resumeState: ResumeState;
  lessonProgress: LessonProgressRow[];
  activeTables: ActiveTableSummary[];
  analytics: AnalyticsResponse;
  dbPath: string;
}

export interface ClientTablePlayer {
  seat: number;
  id: string;
  name: string;
  isHuman: boolean;
  archetype?: string;
  archetypeTagline?: string | null;
  archetypeDescription?: string | null;
  positionLabel: string;
  stack: number;
  initialStack: number;
  streetBet: number;
  totalCommitted: number;
  folded: boolean;
  allIn: boolean;
  visibleHoleCards: [Card, Card] | null;
}

export interface ClientTableView {
  tableId: string;
  mode: 'guided' | 'independent' | 'branched';
  handId: string;
  seed: string;
  config: TableConfig;
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  street: Street;
  board: Card[];
  pot: number;
  pots: SidePot[];
  currentBet: number;
  actingSeat: number | null;
  isComplete: boolean;
  resolution: HandResolution | null;
  actions: ActionRecord[];
  heroSeat: number;
  meta: Record<string, unknown>;
  hud: BeginnerHud;
  players: ClientTablePlayer[];
}

export interface SavedHandListItem {
  handId: string;
  mode: 'guided' | 'independent' | 'demo' | 'branched';
  seed: string;
  seatCount: number;
  blinds: string;
  isComplete: boolean;
  hasMarkedDecisions: boolean;
  markedCount: number;
  parentHandId: string | null;
  branchFromActionIndex: number | null;
  actionCount: number;
  endedBy: 'fold' | 'showdown' | null;
  summary: string;
  heroCards: [Card, Card];
  board: Card[];
  pot: number;
  notes: string;
  createdAt: string;
  completedAt: string | null;
}

export interface ReplayResponse {
  handId: string;
  mode: string;
  seed: string;
  heroSeat: number;
  parentHandId: string | null;
  branchFromActionIndex: number | null;
  notes: string;
  actions: ActionRecord[];
  view: ReplayView;
  decisionAnalysis: DecisionReviewAnalysis | null;
}

export interface DecisionSessionClient {
  sessionId: string;
  mode: 'five_min_sequence' | 'single_exercise';
  currentStep: number;
  status: 'in_progress' | 'completed';
  state: Record<string, unknown>;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface DecisionAttemptClient {
  attemptId: string;
  sessionId: string | null;
  exerciseType: DecisionExerciseType;
  variantKey: string;
  seed: string;
  isRetry: boolean;
  isScripted: boolean;
  usedHint: boolean;
  promptSnapshot: Record<string, unknown>;
  outcomeDetail: Record<string, unknown> | null;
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

export interface DecisionPracticeSummaryResponse {
  activeSession: DecisionSessionClient | null;
  attempts: DecisionAttemptClient[];
  metrics: DecisionProgressMetrics;
  sessionMetrics: DecisionProgressMetrics | null;
}

import { localBackend } from './localBackend';

let backendMode: 'unknown' | 'server' | 'offline' = 'unknown';
let detectionPromise: Promise<'server' | 'offline'> | null = null;

async function detectBackendMode(): Promise<'server' | 'offline'> {
  if (backendMode !== 'unknown') return backendMode;
  if (detectionPromise) return detectionPromise;

  detectionPromise = (async () => {
    // Only probe /api/health if browser is online AND we are on a local host or http(s) origin
    if (import.meta.env.VITE_STATIC_MODE === 'true' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      backendMode = 'offline';
      return 'offline';
    }
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isLikelyStaticHost = host.endsWith('github.io') || host.endsWith('pages.dev') || host.endsWith('netlify.app');
    if (isLikelyStaticHost) {
      backendMode = 'offline';
      return 'offline';
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const res = await fetch('/api/health', { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok === true) {
          backendMode = 'server';
          return 'server';
        }
      }
    } catch {
      // No local Node server reachable -> run 100% locally in-browser!
    }
    backendMode = 'offline';
    return 'offline';
  })();

  return detectionPromise;
}

export function getActiveStorageMode(): 'server' | 'offline' | 'unknown' {
  return backendMode;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function route<T>(serverCall: () => Promise<T>, offlineCall: () => Promise<T>): Promise<T> {
  const mode = await detectBackendMode();
  try {
    return await (mode === 'offline' ? offlineCall() : serverCall());
  } catch (err) {
    // A dropped response may already have committed. Never repeat the write in another database.
    if (mode === 'server' && err instanceof TypeError) {
      reportStorageError('Lost the local server. Reconnect and reload to check your last save.');
    } else if (err instanceof Error && /^(Cannot read saved progress|Could not save on this device)/.test(err.message)) {
      reportStorageError(err.message);
    }
    throw err;
  }
}

// Rapid taps must reach SQLite in order. A failed write must not block the next one.
let pending = Promise.resolve();
function saveInOrder<T>(write: () => Promise<T>) {
  const result = pending.then(write);
  pending = result.then(() => {}, () => {});
  return result;
}

export const api = {
  liveTable: (command:LiveRequest) => saveInOrder(()=>route(
    ()=>request<LiveView>('/api/live-table',{method:'POST',body:JSON.stringify(command)}),
    ()=>localBackend.liveTable(command),
  )),
  bootstrap: async () => {
    await pending;
    return route(() => request<BootstrapData>('/api/bootstrap'), () => localBackend.bootstrap());
  },
  updateSettings: (patch: Partial<UserSettings>) =>
    route(
      () => request<UserSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(patch) }),
      () => localBackend.updateSettings(patch),
    ),
  updateResume: (patch: Partial<ResumeState>) =>
    saveInOrder(() => route(
      () => request<ResumeState>('/api/resume', { method: 'PUT', body: JSON.stringify(patch) }),
      () => localBackend.updateResume(patch),
    )),
  saveLessonProgress: (
    lessonId: string,
    body: {
      status: 'not_started' | 'in_progress' | 'completed';
      stepIndex: number;
      checkpoint?: Record<string, unknown>;
      completedIndependently?: boolean;
    },
  ) =>
    saveInOrder(() => route(
      () =>
        request<LessonProgressRow>(`/api/lessons/progress/${encodeURIComponent(lessonId)}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => localBackend.saveLessonProgress(lessonId, body),
    )),
  recordAttempt: (body: {
    skillKey: string;
    source: 'lesson' | 'workshop' | 'drill' | 'table';
    category: string;
    isCorrect: boolean;
    usedHint: boolean;
    mistakeTag?: string | null;
    detail?: Record<string, unknown>;
  }) =>
    route(
      () => request('/api/attempts', { method: 'POST', body: JSON.stringify(body) }),
      () => localBackend.recordAttempt(body),
    ),
  getAnalytics: () =>
    route(() => request<AnalyticsResponse>('/api/analytics'), () => localBackend.getAnalytics()),

  getTable: (tableId: string) =>
    route(
      () => request<ClientTableView>(`/api/table/${encodeURIComponent(tableId)}`),
      () => localBackend.getTable(tableId),
    ),
  ensureTable: (body: {
    mode: 'guided' | 'independent';
    tableId?: string;
    scenarioId?: string;
    seatCount?: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
  }) =>
    route(
      () => request<ClientTableView>('/api/table/ensure', { method: 'POST', body: JSON.stringify(body) }),
      () => localBackend.ensureTable(body),
    ),
  startTable: (body: {
    mode: 'guided' | 'independent';
    tableId?: string;
    scenarioId?: string;
    seatCount?: number;
    smallBlind?: number;
    bigBlind?: number;
    startingStack?: number;
    openHandRefInitially?: boolean;
  }) =>
    route(
      () => request<ClientTableView>('/api/table/start', { method: 'POST', body: JSON.stringify(body) }),
      () => localBackend.startTable(body),
    ),
  sendTableAction: (
    tableId: string,
    body: {
      type: string;
      amount?: number;
      usedHint?: boolean;
      markedForReview?: boolean;
      note?: string;
    },
  ) =>
    route(
      () =>
        request<ClientTableView>(`/api/table/${encodeURIComponent(tableId)}/action`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => localBackend.sendTableAction(tableId, body),
    ),
  getTableHint: (tableId: string) =>
    route(
      () =>
        request<ProgressiveHints>(`/api/table/${encodeURIComponent(tableId)}/hint`, {
          method: 'POST',
        }),
      () => localBackend.getTableHint(tableId),
    ),
  markTableDecision: (
    tableId: string,
    body: { actionIndex?: number; marked?: boolean; note?: string },
  ) =>
    route(
      () =>
        request<ClientTableView>(`/api/table/${encodeURIComponent(tableId)}/mark`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => localBackend.markTableDecision(tableId, body),
    ),
  nextHand: (tableId: string, autoRebuy = true) =>
    route(
      () =>
        request<ClientTableView>(`/api/table/${encodeURIComponent(tableId)}/next-hand`, {
          method: 'POST',
          body: JSON.stringify({ autoRebuy }),
        }),
      () => localBackend.nextHand(tableId, autoRebuy),
    ),
  retryHand: (tableId: string, variant: 'exact' | 'similar') =>
    route(
      () =>
        request<ClientTableView>(`/api/table/${encodeURIComponent(tableId)}/retry`, {
          method: 'POST',
          body: JSON.stringify({ variant }),
        }),
      () => localBackend.retryHand(tableId, variant),
    ),

  listHands: (params?: { markedOnly?: boolean; mode?: string }) =>
    route(
      () => {
        const qs = new URLSearchParams();
        if (params?.markedOnly) qs.set('marked', '1');
        if (params?.mode) qs.set('mode', params.mode);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return request<SavedHandListItem[]>(`/api/hands${suffix}`);
      },
      () => localBackend.listHands(params),
    ),
  getReplay: (handId: string, step: number, revealHidden = false) =>
    route(
      () =>
        request<ReplayResponse>(
          `/api/hands/${encodeURIComponent(handId)}/replay?step=${step}&reveal=${revealHidden ? '1' : '0'}`,
        ),
      () => localBackend.getReplay(handId, step, revealHidden),
    ),
  saveHandNotes: (
    handId: string,
    body: { notes?: string; actionIndex?: number; markedForReview?: boolean; actionNote?: string },
  ) =>
    route(
      () =>
        request(`/api/hands/${encodeURIComponent(handId)}/notes`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => localBackend.saveHandNotes(handId, body),
    ),
  branchHand: (handId: string, stepIndex: number) =>
    route(
      () =>
        request<ClientTableView>(`/api/hands/${encodeURIComponent(handId)}/branch`, {
          method: 'POST',
          body: JSON.stringify({ stepIndex }),
        }),
      () => localBackend.branchHand(handId, stepIndex),
    ),

  exportBackup: () =>
    route(() => request<unknown>('/api/backup/export'), () => localBackend.exportBackup()),
  importBackup: (bundle: unknown) =>
    route(
      () =>
        request<{ ok: boolean; importedHands: number; importedLessons: number; importedAttempts: number }>(
          '/api/backup/import',
          { method: 'POST', body: JSON.stringify(bundle) },
        ),
      () => localBackend.importBackup(bundle),
    ),

  // Decision Practice endpoints
  getDecisionPracticeSummary: (sessionId?: string) =>
    route(
      () =>
        request<DecisionPracticeSummaryResponse>(
          `/api/decision-practice/summary${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''}`,
        ),
      () => localBackend.getDecisionPracticeSummary(sessionId),
    ),
  startDecisionSession: (body: {
    mode?: 'five_min_sequence' | 'single_exercise';
    startStep?: number;
    resumeExisting?: boolean;
    initialState?: Record<string, unknown>;
  }) =>
    route(
      () =>
        request<DecisionSessionClient>('/api/decision-practice/session/start', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => localBackend.startDecisionSession(body),
    ),
  updateDecisionSession: (
    sessionId: string,
    body: { currentStep?: number; status?: 'in_progress' | 'completed'; state?: Record<string, unknown> },
  ) =>
    route(
      () =>
        request<DecisionSessionClient>(`/api/decision-practice/session/${encodeURIComponent(sessionId)}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => localBackend.updateDecisionSession(sessionId, body),
    ),
  createDecisionSpot: (body: {
    exerciseType: 'ex1_frequency' | 'ex4_decision_review';
    sessionId?: string | null;
    variant?: string;
    seed?: string;
    isRetry?: boolean;
  }) =>
    route(
      () =>
        request<DecisionAttemptClient>('/api/decision-practice/spot', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => localBackend.createDecisionSpot(body),
    ),
  commitDecisionAttempt: (
    attemptId: string,
    body: {
      userEstimatePct: number;
      userAction?: 'call' | 'fold';
      userReason?: string;
      usedHint?: boolean;
    },
  ) =>
    route(
      () =>
        request<{
          attempt: DecisionAttemptClient;
          evaluation?: DecisionEvaluationResult;
          metrics: DecisionProgressMetrics;
        }>(`/api/decision-practice/attempt/${encodeURIComponent(attemptId)}/commit`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => localBackend.commitDecisionAttempt(attemptId, body),
    ),
  recordDecisionAttempt: (body: {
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
  }) =>
    route(
      () =>
        request<{ attempt: DecisionAttemptClient; metrics: DecisionProgressMetrics }>(
          '/api/decision-practice/attempt/record',
          { method: 'POST', body: JSON.stringify(body) },
        ),
      () => localBackend.recordDecisionAttempt(body),
    ),
  assessDecisionAttempt: (attemptId: string, body: { verdict: string; note?: string }) =>
    route(
      () =>
        request<DecisionAttemptClient>(`/api/decision-practice/attempt/${encodeURIComponent(attemptId)}/assess`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => localBackend.assessDecisionAttempt(attemptId, body),
    ),
};

// ============================================================================
// Pre-Outcome Decision Store (Duke "Thinking in Bets" — persists across reloads with outcome hidden!)
// ============================================================================

export interface PreOutcomeDecisionRecord {
  id: string;
  handId: string;
  createdAt: string;
  street: string;
  heroHoleCards: [Card, Card];
  board: Card[];
  potBeforeCall: number;
  callCost: number;
  opponentSummary: string;
  originalEstimateOutOf10: number;
  originalReason: string;
  originalAction: 'call' | 'fold';
  revisedAssessment: {
    revisedAction: 'call' | 'fold';
    revisedEstimateOutOf10: number;
    revisedAt: string;
  } | null;
  revealed: boolean;
  outcomeSummary: string | null;
}

const PRE_OUTCOME_KEY = 'poker_zero_pre_outcome_decisions_v1';

export const preOutcomeStore = {
  list(): PreOutcomeDecisionRecord[] {
    try {
      const raw = window.localStorage.getItem(PRE_OUTCOME_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PreOutcomeDecisionRecord[]) : [];
    } catch {
      return [];
    }
  },
  save(record: PreOutcomeDecisionRecord): PreOutcomeDecisionRecord[] {
    const existing = this.list().filter((r) => r.id !== record.id);
    const next = [record, ...existing].slice(0, 60);
    try {
      window.localStorage.setItem(PRE_OUTCOME_KEY, JSON.stringify(next));
    } catch {
      reportStorageError();
    }
    return next;
  },
  update(id: string, patch: Partial<PreOutcomeDecisionRecord>): PreOutcomeDecisionRecord[] {
    const next = this.list().map((r) => (r.id === id ? { ...r, ...patch } : r));
    try {
      window.localStorage.setItem(PRE_OUTCOME_KEY, JSON.stringify(next));
    } catch {
      reportStorageError();
    }
    return next;
  },
};
