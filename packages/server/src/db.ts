import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DecisionAttemptForStats,
  DecisionExerciseType,
  DecisionProgressMetrics,
  HandRecord,
  MistakePatternSummary,
  TableState,
  computeDecisionProgressMetrics,
  summarizeMistakePatterns,
} from '@poker-zero/poker-engine';

export const SCHEMA_VERSION = 2;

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

export interface ActiveTableRow {
  tableId: string;
  mode: 'guided' | 'independent' | 'branched';
  state: TableState;
  record: HandRecord;
  meta: Record<string, unknown>;
  updatedAt: string;
}

export interface SavedHandRow {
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

export interface SkillAttemptRow {
  id: number;
  skillKey: string;
  source: 'lesson' | 'workshop' | 'drill' | 'table';
  category: string;
  isCorrect: boolean;
  usedHint: boolean;
  mistakeTag: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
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

export interface DecisionSessionRow {
  sessionId: string;
  mode: 'five_min_sequence' | 'single_exercise';
  currentStep: number;
  status: 'in_progress' | 'completed';
  state: Record<string, unknown>;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface DecisionAttemptRow {
  attemptId: string;
  sessionId: string | null;
  exerciseType: DecisionExerciseType;
  variantKey: string;
  seed: string;
  isRetry: boolean;
  isScripted: boolean;
  usedHint: boolean;
  promptSnapshot: Record<string, unknown>;
  /** Server-side hidden outcome — NEVER send to client while revealed === false */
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
  selfAssessment: Record<string, unknown> | null;
  createdAt: string;
  revealedAt: string | null;
}

export interface ExportBundleV2 {
  app: 'poker-zero';
  schemaVersion: 1 | 2;
  exportedAt: string;
  data: {
    settings: UserSettings;
    resumeState: ResumeState;
    lessonProgress: LessonProgressRow[];
    hands: SavedHandRow[];
    activeTables: ActiveTableRow[];
    skillAttempts: Omit<SkillAttemptRow, 'id'>[];
    decisionSessions?: DecisionSessionRow[];
    decisionAttempts?: DecisionAttemptRow[];
  };
}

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

export class PokerDatabase {
  public readonly dbPath: string;
  private db: DatabaseSync;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        reduced_motion INTEGER NOT NULL DEFAULT 0,
        four_color_deck INTEGER NOT NULL DEFAULT 0,
        speak_cards INTEGER NOT NULL DEFAULT 0,
        default_small_blind INTEGER NOT NULL DEFAULT 1,
        default_big_blind INTEGER NOT NULL DEFAULT 2,
        default_seat_count INTEGER NOT NULL DEFAULT 2,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS resume_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        has_started INTEGER NOT NULL DEFAULT 0,
        section TEXT NOT NULL DEFAULT 'welcome',
        route_key TEXT NOT NULL DEFAULT 'welcome',
        label TEXT NOT NULL DEFAULT 'Start your first lesson',
        state_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS lesson_progress (
        lesson_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'not_started',
        step_index INTEGER NOT NULL DEFAULT 0,
        checkpoint_json TEXT NOT NULL DEFAULT '{}',
        completed_independently INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS active_tables (
        table_id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        state_json TEXT NOT NULL,
        record_json TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hands (
        hand_id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        seed TEXT NOT NULL,
        hero_seat INTEGER NOT NULL,
        parent_hand_id TEXT,
        branch_from_action_index INTEGER,
        is_complete INTEGER NOT NULL DEFAULT 0,
        has_marked_decisions INTEGER NOT NULL DEFAULT 0,
        record_json TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        completed_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS skill_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        skill_key TEXT NOT NULL,
        source TEXT NOT NULL,
        category TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        used_hint INTEGER NOT NULL DEFAULT 0,
        mistake_tag TEXT,
        detail_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_hands_created_at ON hands(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_attempts_skill ON skill_attempts(skill_key);
      CREATE INDEX IF NOT EXISTS idx_attempts_mistake ON skill_attempts(mistake_tag);

      CREATE TABLE IF NOT EXISTS decision_sessions (
        session_id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        current_step INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'in_progress',
        state_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        completed_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS decision_attempts (
        attempt_id TEXT PRIMARY KEY,
        session_id TEXT,
        exercise_type TEXT NOT NULL,
        variant_key TEXT NOT NULL,
        seed TEXT NOT NULL,
        is_retry INTEGER NOT NULL DEFAULT 0,
        is_scripted INTEGER NOT NULL DEFAULT 0,
        used_hint INTEGER NOT NULL DEFAULT 0,
        prompt_snapshot_json TEXT NOT NULL DEFAULT '{}',
        hidden_outcome_json TEXT,
        user_estimate_pct REAL,
        true_probability_pct REAL,
        offered_pot_after_bet REAL,
        offered_call_cost REAL,
        user_action TEXT,
        user_reason TEXT NOT NULL DEFAULT '',
        ev_at_user_estimate REAL,
        ev_at_model_estimate REAL,
        model_probability_pct REAL,
        action_followed_user_estimate INTEGER,
        arithmetic_error_tag TEXT,
        revealed INTEGER NOT NULL DEFAULT 0,
        outcome_happened INTEGER,
        self_assessment_json TEXT,
        created_at TEXT NOT NULL,
        revealed_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_dp_attempts_created ON decision_attempts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_dp_attempts_session ON decision_attempts(session_id);
    `);

    const now = new Date().toISOString();
    this.db
      .prepare(`INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?)`)
      .run(String(SCHEMA_VERSION));

    this.db
      .prepare(
        `INSERT OR IGNORE INTO settings (id, reduced_motion, four_color_deck, speak_cards, default_small_blind, default_big_blind, default_seat_count, updated_at)
         VALUES (1, 0, 0, 0, 1, 2, 2, ?)`,
      )
      .run(now);

    this.db
      .prepare(
        `INSERT OR IGNORE INTO resume_state (id, has_started, section, route_key, label, state_json, updated_at)
         VALUES (1, 0, 'welcome', 'welcome', 'Start your first lesson', '{}', ?)`,
      )
      .run(now);
  }

  public close(): void {
    this.db.close();
  }

  public getSettings(): UserSettings {
    const row = this.db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown>;
    return {
      reducedMotion: Boolean(row.reduced_motion),
      fourColorDeck: Boolean(row.four_color_deck),
      speakCards: Boolean(row.speak_cards),
      defaultSmallBlind: Number(row.default_small_blind),
      defaultBigBlind: Number(row.default_big_blind),
      defaultSeatCount: Number(row.default_seat_count),
      updatedAt: String(row.updated_at),
    };
  }

  public updateSettings(patch: Partial<Omit<UserSettings, 'updatedAt'>>): UserSettings {
    const cur = this.getSettings();
    const next: UserSettings = {
      reducedMotion: patch.reducedMotion ?? cur.reducedMotion,
      fourColorDeck: patch.fourColorDeck ?? cur.fourColorDeck,
      speakCards: patch.speakCards ?? cur.speakCards,
      defaultSmallBlind: Math.max(1, Math.round(patch.defaultSmallBlind ?? cur.defaultSmallBlind)),
      defaultBigBlind: Math.max(2, Math.round(patch.defaultBigBlind ?? cur.defaultBigBlind)),
      defaultSeatCount: Math.min(6, Math.max(2, Math.round(patch.defaultSeatCount ?? cur.defaultSeatCount))),
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE settings
         SET reduced_motion = ?, four_color_deck = ?, speak_cards = ?, default_small_blind = ?, default_big_blind = ?, default_seat_count = ?, updated_at = ?
         WHERE id = 1`,
      )
      .run(
        next.reducedMotion ? 1 : 0,
        next.fourColorDeck ? 1 : 0,
        next.speakCards ? 1 : 0,
        next.defaultSmallBlind,
        next.defaultBigBlind,
        next.defaultSeatCount,
        next.updatedAt,
      );
    return next;
  }

  public getResumeState(): ResumeState {
    const row = this.db.prepare('SELECT * FROM resume_state WHERE id = 1').get() as Record<string, unknown>;
    return {
      hasStarted: Boolean(row.has_started),
      section: row.section as ResumeState['section'],
      routeKey: String(row.route_key),
      label: String(row.label),
      stateJson: JSON.parse(String(row.state_json || '{}')),
      updatedAt: String(row.updated_at),
    };
  }

  public updateResumeState(patch: Partial<Omit<ResumeState, 'updatedAt'>>): ResumeState {
    const cur = this.getResumeState();
    const next: ResumeState = {
      hasStarted: patch.hasStarted ?? cur.hasStarted,
      section: patch.section ?? cur.section,
      routeKey: patch.routeKey ?? cur.routeKey,
      label: patch.label ?? cur.label,
      stateJson: patch.stateJson ?? cur.stateJson,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE resume_state
         SET has_started = ?, section = ?, route_key = ?, label = ?, state_json = ?, updated_at = ?
         WHERE id = 1`,
      )
      .run(
        next.hasStarted ? 1 : 0,
        next.section,
        next.routeKey,
        next.label,
        JSON.stringify(next.stateJson),
        next.updatedAt,
      );
    return next;
  }

  public getAllLessonProgress(): LessonProgressRow[] {
    const rows = this.db
      .prepare('SELECT * FROM lesson_progress ORDER BY lesson_id ASC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      lessonId: String(r.lesson_id),
      status: r.status as LessonProgressRow['status'],
      stepIndex: Number(r.step_index),
      checkpoint: JSON.parse(String(r.checkpoint_json || '{}')),
      completedIndependently: Boolean(r.completed_independently),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertLessonProgress(input: {
    lessonId: string;
    status: LessonProgressRow['status'];
    stepIndex: number;
    checkpoint?: Record<string, unknown>;
    completedIndependently?: boolean;
  }): LessonProgressRow {
    const now = new Date().toISOString();
    const row: LessonProgressRow = {
      lessonId: input.lessonId,
      status: input.status,
      stepIndex: Math.max(0, Math.round(input.stepIndex)),
      checkpoint: input.checkpoint ?? {},
      completedIndependently: input.completedIndependently ?? true,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO lesson_progress (lesson_id, status, step_index, checkpoint_json, completed_independently, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(lesson_id) DO UPDATE SET
           status = excluded.status,
           step_index = excluded.step_index,
           checkpoint_json = excluded.checkpoint_json,
           completed_independently = excluded.completed_independently,
           updated_at = excluded.updated_at`,
      )
      .run(
        row.lessonId,
        row.status,
        row.stepIndex,
        JSON.stringify(row.checkpoint),
        row.completedIndependently ? 1 : 0,
        row.updatedAt,
      );
    return row;
  }

  public saveActiveTable(row: Omit<ActiveTableRow, 'updatedAt'>): ActiveTableRow {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO active_tables (table_id, mode, state_json, record_json, meta_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(table_id) DO UPDATE SET
           mode = excluded.mode,
           state_json = excluded.state_json,
           record_json = excluded.record_json,
           meta_json = excluded.meta_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        row.tableId,
        row.mode,
        JSON.stringify(row.state),
        JSON.stringify(row.record),
        JSON.stringify(row.meta),
        now,
      );
    return { ...row, updatedAt: now };
  }

  public getActiveTable(tableId: string): ActiveTableRow | null {
    const r = this.db
      .prepare('SELECT * FROM active_tables WHERE table_id = ?')
      .get(tableId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      tableId: String(r.table_id),
      mode: r.mode as ActiveTableRow['mode'],
      state: JSON.parse(String(r.state_json)),
      record: JSON.parse(String(r.record_json)),
      meta: JSON.parse(String(r.meta_json || '{}')),
      updatedAt: String(r.updated_at),
    };
  }

  public listActiveTables(): ActiveTableRow[] {
    const rows = this.db
      .prepare('SELECT * FROM active_tables ORDER BY updated_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      tableId: String(r.table_id),
      mode: r.mode as ActiveTableRow['mode'],
      state: JSON.parse(String(r.state_json)),
      record: JSON.parse(String(r.record_json)),
      meta: JSON.parse(String(r.meta_json || '{}')),
      updatedAt: String(r.updated_at),
    }));
  }

  public saveHand(record: HandRecord, isComplete: boolean, notes?: string): SavedHandRow {
    const now = new Date().toISOString();
    const existing = this.getHand(record.handId);
    const finalNotes = notes ?? existing?.notes ?? record.notes ?? '';
    const hasMarked = record.actions.some((a) => Boolean(a.markedForReview));
    const completedAt = isComplete ? (record.completedAt ?? existing?.completedAt ?? now) : null;
    const recordWithMeta: HandRecord = {
      ...record,
      notes: finalNotes,
      completedAt: completedAt ?? undefined,
    };

    this.db
      .prepare(
        `INSERT INTO hands (hand_id, mode, seed, hero_seat, parent_hand_id, branch_from_action_index, is_complete, has_marked_decisions, record_json, notes, created_at, completed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(hand_id) DO UPDATE SET
           is_complete = excluded.is_complete,
           has_marked_decisions = excluded.has_marked_decisions,
           record_json = excluded.record_json,
           notes = excluded.notes,
           completed_at = excluded.completed_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        recordWithMeta.handId,
        recordWithMeta.mode,
        recordWithMeta.seed,
        recordWithMeta.heroSeat,
        recordWithMeta.parentHandId ?? null,
        recordWithMeta.branchFromActionIndex ?? null,
        isComplete ? 1 : 0,
        hasMarked ? 1 : 0,
        JSON.stringify(recordWithMeta),
        finalNotes,
        recordWithMeta.createdAt,
        completedAt,
        now,
      );

    return this.getHand(recordWithMeta.handId)!;
  }

  public getHand(handId: string): SavedHandRow | null {
    const r = this.db
      .prepare('SELECT * FROM hands WHERE hand_id = ?')
      .get(handId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      handId: String(r.hand_id),
      mode: r.mode as HandRecord['mode'],
      seed: String(r.seed),
      heroSeat: Number(r.hero_seat),
      parentHandId: r.parent_hand_id ? String(r.parent_hand_id) : null,
      branchFromActionIndex:
        r.branch_from_action_index !== null && r.branch_from_action_index !== undefined
          ? Number(r.branch_from_action_index)
          : null,
      isComplete: Boolean(r.is_complete),
      hasMarkedDecisions: Boolean(r.has_marked_decisions),
      record: JSON.parse(String(r.record_json)),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      updatedAt: String(r.updated_at),
    };
  }

  public listHands(filter?: { markedOnly?: boolean; mode?: string }): SavedHandRow[] {
    let sql = 'SELECT * FROM hands';
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (filter?.markedOnly) {
      clauses.push('has_marked_decisions = 1');
    }
    if (filter?.mode) {
      clauses.push('mode = ?');
      params.push(filter.mode);
    }
    if (clauses.length > 0) {
      sql += ` WHERE ${clauses.join(' AND ')}`;
    }
    sql += ' ORDER BY created_at DESC LIMIT 200';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => ({
      handId: String(r.hand_id),
      mode: r.mode as HandRecord['mode'],
      seed: String(r.seed),
      heroSeat: Number(r.hero_seat),
      parentHandId: r.parent_hand_id ? String(r.parent_hand_id) : null,
      branchFromActionIndex:
        r.branch_from_action_index !== null && r.branch_from_action_index !== undefined
          ? Number(r.branch_from_action_index)
          : null,
      isComplete: Boolean(r.is_complete),
      hasMarkedDecisions: Boolean(r.has_marked_decisions),
      record: JSON.parse(String(r.record_json)),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      updatedAt: String(r.updated_at),
    }));
  }

  public recordAttempt(input: {
    skillKey: string;
    source: SkillAttemptRow['source'];
    category: string;
    isCorrect: boolean;
    usedHint: boolean;
    mistakeTag?: string | null;
    detail?: Record<string, unknown>;
  }): SkillAttemptRow {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO skill_attempts (skill_key, source, category, is_correct, used_hint, mistake_tag, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.skillKey,
        input.source,
        input.category,
        input.isCorrect ? 1 : 0,
        input.usedHint ? 1 : 0,
        input.mistakeTag ?? null,
        JSON.stringify(input.detail ?? {}),
        now,
      );
    return {
      id: Number(res.lastInsertRowid),
      skillKey: input.skillKey,
      source: input.source,
      category: input.category,
      isCorrect: input.isCorrect,
      usedHint: input.usedHint,
      mistakeTag: input.mistakeTag ?? null,
      detail: input.detail ?? {},
      createdAt: now,
    };
  }

  public listAttempts(): SkillAttemptRow[] {
    const rows = this.db
      .prepare('SELECT * FROM skill_attempts ORDER BY created_at DESC LIMIT 2000')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: Number(r.id),
      skillKey: String(r.skill_key),
      source: r.source as SkillAttemptRow['source'],
      category: String(r.category),
      isCorrect: Boolean(r.is_correct),
      usedHint: Boolean(r.used_hint),
      mistakeTag: r.mistake_tag ? String(r.mistake_tag) : null,
      detail: JSON.parse(String(r.detail_json || '{}')),
      createdAt: String(r.created_at),
    }));
  }

  public getAnalytics(): {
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
  } {
    const attempts = this.listAttempts();
    const bySkill = new Map<
      string,
      {
        indTotal: number;
        indCorrect: number;
        hintTotal: number;
        hintCorrect: number;
      }
    >();

    for (const key of Object.keys(SKILL_LABELS)) {
      bySkill.set(key, { indTotal: 0, indCorrect: 0, hintTotal: 0, hintCorrect: 0 });
    }

    for (const a of attempts) {
      const bucket = bySkill.get(a.skillKey) ?? {
        indTotal: 0,
        indCorrect: 0,
        hintTotal: 0,
        hintCorrect: 0,
      };
      if (a.usedHint) {
        bucket.hintTotal += 1;
        if (a.isCorrect) bucket.hintCorrect += 1;
      } else {
        bucket.indTotal += 1;
        if (a.isCorrect) bucket.indCorrect += 1;
      }
      bySkill.set(a.skillKey, bucket);
    }

    const skills: SkillMasterySummary[] = [...bySkill.entries()].map(([skillKey, s]) => ({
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

    const mistakePatterns = summarizeMistakePatterns(attempts);

    const hands = this.listHands();
    const lessons = this.getAllLessonProgress();

    return {
      skills,
      mistakePatterns,
      totals: {
        totalAttempts: attempts.length,
        independentAttempts: attempts.filter((a) => !a.usedHint).length,
        independentCorrect: attempts.filter((a) => !a.usedHint && a.isCorrect).length,
        hintedAttempts: attempts.filter((a) => a.usedHint).length,
        hintedCorrect: attempts.filter((a) => a.usedHint && a.isCorrect).length,
        handsPlayed: hands.length,
        markedHands: hands.filter((h) => h.hasMarkedDecisions).length,
        lessonsCompleted: lessons.filter((l) => l.status === 'completed').length,
      },
    };
  }

  public saveDecisionSession(input: {
    sessionId: string;
    mode: 'five_min_sequence' | 'single_exercise';
    currentStep: number;
    status: 'in_progress' | 'completed';
    state: Record<string, unknown>;
    createdAt?: string;
    completedAt?: string | null;
  }): DecisionSessionRow {
    const now = new Date().toISOString();
    const existing = this.getDecisionSession(input.sessionId);
    const createdAt = input.createdAt ?? existing?.createdAt ?? now;
    const completedAt =
      input.status === 'completed'
        ? (input.completedAt ?? existing?.completedAt ?? now)
        : null;

    this.db
      .prepare(
        `INSERT INTO decision_sessions (session_id, mode, current_step, status, state_json, created_at, completed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           current_step = excluded.current_step,
           status = excluded.status,
           state_json = excluded.state_json,
           completed_at = excluded.completed_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        input.sessionId,
        input.mode,
        input.currentStep,
        input.status,
        JSON.stringify(input.state),
        createdAt,
        completedAt,
        now,
      );
    return this.getDecisionSession(input.sessionId)!;
  }

  public getDecisionSession(sessionId: string): DecisionSessionRow | null {
    const r = this.db
      .prepare('SELECT * FROM decision_sessions WHERE session_id = ?')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      sessionId: String(r.session_id),
      mode: r.mode as DecisionSessionRow['mode'],
      currentStep: Number(r.current_step),
      status: r.status as DecisionSessionRow['status'],
      state: JSON.parse(String(r.state_json || '{}')),
      createdAt: String(r.created_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      updatedAt: String(r.updated_at),
    };
  }

  public listDecisionSessions(): DecisionSessionRow[] {
    const rows = this.db
      .prepare('SELECT * FROM decision_sessions ORDER BY updated_at DESC LIMIT 50')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      sessionId: String(r.session_id),
      mode: r.mode as DecisionSessionRow['mode'],
      currentStep: Number(r.current_step),
      status: r.status as DecisionSessionRow['status'],
      state: JSON.parse(String(r.state_json || '{}')),
      createdAt: String(r.created_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      updatedAt: String(r.updated_at),
    }));
  }

  public getLatestInProgressDecisionSession(): DecisionSessionRow | null {
    const r = this.db
      .prepare(`SELECT * FROM decision_sessions WHERE status = 'in_progress' ORDER BY updated_at DESC LIMIT 1`)
      .get() as Record<string, unknown> | undefined;
    if (!r) return null;
    return this.getDecisionSession(String(r.session_id));
  }

  private mapDecisionAttempt(r: Record<string, unknown>): DecisionAttemptRow {
    return {
      attemptId: String(r.attempt_id),
      sessionId: r.session_id ? String(r.session_id) : null,
      exerciseType: r.exercise_type as DecisionExerciseType,
      variantKey: String(r.variant_key),
      seed: String(r.seed),
      isRetry: Boolean(r.is_retry),
      isScripted: Boolean(r.is_scripted),
      usedHint: Boolean(r.used_hint),
      promptSnapshot: JSON.parse(String(r.prompt_snapshot_json || '{}')),
      hiddenOutcome: r.hidden_outcome_json ? JSON.parse(String(r.hidden_outcome_json)) : null,
      userEstimatePct: r.user_estimate_pct !== null && r.user_estimate_pct !== undefined ? Number(r.user_estimate_pct) : null,
      trueProbabilityPct:
        r.true_probability_pct !== null && r.true_probability_pct !== undefined
          ? Number(r.true_probability_pct)
          : null,
      offeredPotAfterBet:
        r.offered_pot_after_bet !== null && r.offered_pot_after_bet !== undefined
          ? Number(r.offered_pot_after_bet)
          : null,
      offeredCallCost:
        r.offered_call_cost !== null && r.offered_call_cost !== undefined ? Number(r.offered_call_cost) : null,
      userAction: r.user_action ? String(r.user_action) : null,
      userReason: String(r.user_reason || ''),
      evAtUserEstimate:
        r.ev_at_user_estimate !== null && r.ev_at_user_estimate !== undefined
          ? Number(r.ev_at_user_estimate)
          : null,
      evAtModelEstimate:
        r.ev_at_model_estimate !== null && r.ev_at_model_estimate !== undefined
          ? Number(r.ev_at_model_estimate)
          : null,
      modelProbabilityPct:
        r.model_probability_pct !== null && r.model_probability_pct !== undefined
          ? Number(r.model_probability_pct)
          : null,
      actionFollowedUserEstimate:
        r.action_followed_user_estimate !== null && r.action_followed_user_estimate !== undefined
          ? Boolean(r.action_followed_user_estimate)
          : null,
      arithmeticErrorTag: r.arithmetic_error_tag ? String(r.arithmetic_error_tag) : null,
      revealed: Boolean(r.revealed),
      outcomeHappened:
        r.outcome_happened !== null && r.outcome_happened !== undefined ? Boolean(r.outcome_happened) : null,
      selfAssessment: r.self_assessment_json ? JSON.parse(String(r.self_assessment_json)) : null,
      createdAt: String(r.created_at),
      revealedAt: r.revealed_at ? String(r.revealed_at) : null,
    };
  }

  public upsertDecisionAttempt(attempt: Omit<DecisionAttemptRow, 'createdAt'> & { createdAt?: string }): DecisionAttemptRow {
    const existing = this.getDecisionAttempt(attempt.attemptId);
    const createdAt = attempt.createdAt ?? existing?.createdAt ?? new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO decision_attempts (
          attempt_id, session_id, exercise_type, variant_key, seed,
          is_retry, is_scripted, used_hint, prompt_snapshot_json, hidden_outcome_json,
          user_estimate_pct, true_probability_pct, offered_pot_after_bet, offered_call_cost,
          user_action, user_reason, ev_at_user_estimate, ev_at_model_estimate, model_probability_pct,
          action_followed_user_estimate, arithmetic_error_tag, revealed, outcome_happened,
          self_assessment_json, created_at, revealed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(attempt_id) DO UPDATE SET
          is_retry = excluded.is_retry,
          used_hint = excluded.used_hint,
          user_estimate_pct = excluded.user_estimate_pct,
          user_action = excluded.user_action,
          user_reason = excluded.user_reason,
          ev_at_user_estimate = excluded.ev_at_user_estimate,
          ev_at_model_estimate = excluded.ev_at_model_estimate,
          action_followed_user_estimate = excluded.action_followed_user_estimate,
          arithmetic_error_tag = excluded.arithmetic_error_tag,
          revealed = excluded.revealed,
          outcome_happened = excluded.outcome_happened,
          self_assessment_json = excluded.self_assessment_json,
          revealed_at = excluded.revealed_at`,
      )
      .run(
        attempt.attemptId,
        attempt.sessionId,
        attempt.exerciseType,
        attempt.variantKey,
        attempt.seed,
        attempt.isRetry ? 1 : 0,
        attempt.isScripted ? 1 : 0,
        attempt.usedHint ? 1 : 0,
        JSON.stringify(attempt.promptSnapshot ?? {}),
        attempt.hiddenOutcome ? JSON.stringify(attempt.hiddenOutcome) : null,
        attempt.userEstimatePct,
        attempt.trueProbabilityPct,
        attempt.offeredPotAfterBet,
        attempt.offeredCallCost,
        attempt.userAction,
        attempt.userReason ?? '',
        attempt.evAtUserEstimate,
        attempt.evAtModelEstimate,
        attempt.modelProbabilityPct,
        attempt.actionFollowedUserEstimate === null ? null : attempt.actionFollowedUserEstimate ? 1 : 0,
        attempt.arithmeticErrorTag,
        attempt.revealed ? 1 : 0,
        attempt.outcomeHappened === null ? null : attempt.outcomeHappened ? 1 : 0,
        attempt.selfAssessment ? JSON.stringify(attempt.selfAssessment) : null,
        createdAt,
        attempt.revealedAt,
      );

    return this.getDecisionAttempt(attempt.attemptId)!;
  }

  public getDecisionAttempt(attemptId: string): DecisionAttemptRow | null {
    const r = this.db
      .prepare('SELECT * FROM decision_attempts WHERE attempt_id = ?')
      .get(attemptId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return this.mapDecisionAttempt(r);
  }

  public listDecisionAttempts(filter?: { sessionId?: string; revealedOnly?: boolean }): DecisionAttemptRow[] {
    let sql = 'SELECT * FROM decision_attempts';
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (filter?.sessionId) {
      clauses.push('session_id = ?');
      params.push(filter.sessionId);
    }
    if (filter?.revealedOnly) {
      clauses.push('revealed = 1');
    }
    if (clauses.length > 0) sql += ` WHERE ${clauses.join(' AND ')}`;
    sql += ' ORDER BY created_at DESC LIMIT 500';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapDecisionAttempt(r));
  }

  public hasPriorAttemptForVariant(exerciseType: DecisionExerciseType, variantKey: string, excludeAttemptId?: string): boolean {
    const row = excludeAttemptId
      ? (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM decision_attempts WHERE exercise_type = ? AND variant_key = ? AND revealed = 1 AND attempt_id != ?`,
          )
          .get(exerciseType, variantKey, excludeAttemptId) as { cnt: number })
      : (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM decision_attempts WHERE exercise_type = ? AND variant_key = ? AND revealed = 1`,
          )
          .get(exerciseType, variantKey) as { cnt: number });
    return Number(row?.cnt ?? 0) > 0;
  }

  public getDecisionMetrics(sessionId?: string): DecisionProgressMetrics {
    const rows = this.listDecisionAttempts({ sessionId, revealedOnly: true });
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

  public exportAllData(): ExportBundleV2 {
    const attempts = this.listAttempts().map(({ id: _id, ...rest }) => rest);
    return {
      app: 'poker-zero',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      data: {
        settings: this.getSettings(),
        resumeState: this.getResumeState(),
        lessonProgress: this.getAllLessonProgress(),
        hands: this.listHands(),
        activeTables: this.listActiveTables(),
        skillAttempts: attempts,
        decisionSessions: this.listDecisionSessions(),
        decisionAttempts: this.listDecisionAttempts(),
      },
    };
  }

  public importAllData(raw: unknown): { importedHands: number; importedLessons: number; importedAttempts: number } {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Import payload must be a JSON object.');
    }
    const obj = raw as Record<string, unknown>;
    if (obj.app !== 'poker-zero') {
      throw new Error('Invalid backup file: expected app === "poker-zero".');
    }
    if (obj.schemaVersion !== 1 && obj.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`Unsupported schemaVersion: expected 1 or ${SCHEMA_VERSION}, got ${String(obj.schemaVersion)}.`);
    }
    if (!obj.data || typeof obj.data !== 'object') {
      throw new Error('Invalid backup file: missing "data" section.');
    }

    const data = obj.data as Record<string, unknown>;
    if (
      !data.settings ||
      !data.resumeState ||
      !Array.isArray(data.lessonProgress) ||
      !Array.isArray(data.hands) ||
      !Array.isArray(data.activeTables) ||
      !Array.isArray(data.skillAttempts)
    ) {
      throw new Error('Invalid backup file: missing required collections (settings, resumeState, lessonProgress, hands, activeTables, skillAttempts).');
    }

    // Validate hand records structurally before touching the DB
    for (const h of data.hands as SavedHandRow[]) {
      if (!h.handId || !h.record || !Array.isArray(h.record.initialPlayers) || !Array.isArray(h.record.actions)) {
        throw new Error(`Invalid hand entry in backup: ${String(h?.handId)}`);
      }
    }

    this.db.exec('BEGIN TRANSACTION');
    try {
      this.db.exec('DELETE FROM lesson_progress');
      this.db.exec('DELETE FROM active_tables');
      this.db.exec('DELETE FROM hands');
      this.db.exec('DELETE FROM skill_attempts');
      this.db.exec('DELETE FROM decision_sessions');
      this.db.exec('DELETE FROM decision_attempts');

      const s = data.settings as UserSettings;
      this.updateSettings({
        reducedMotion: Boolean(s.reducedMotion),
        fourColorDeck: Boolean(s.fourColorDeck),
        speakCards: Boolean(s.speakCards),
        defaultSmallBlind: Number(s.defaultSmallBlind) || 1,
        defaultBigBlind: Number(s.defaultBigBlind) || 2,
        defaultSeatCount: Number(s.defaultSeatCount) || 2,
      });

      const r = data.resumeState as ResumeState;
      this.updateResumeState({
        hasStarted: Boolean(r.hasStarted),
        section: r.section || 'welcome',
        routeKey: r.routeKey || 'welcome',
        label: r.label || 'Resume',
        stateJson: r.stateJson && typeof r.stateJson === 'object' ? r.stateJson : {},
      });

      for (const lp of data.lessonProgress as LessonProgressRow[]) {
        this.upsertLessonProgress({
          lessonId: String(lp.lessonId),
          status: lp.status,
          stepIndex: Number(lp.stepIndex) || 0,
          checkpoint: lp.checkpoint ?? {},
          completedIndependently: Boolean(lp.completedIndependently),
        });
      }

      for (const h of data.hands as SavedHandRow[]) {
        this.saveHand(h.record, Boolean(h.isComplete), h.notes ?? '');
      }

      for (const t of data.activeTables as ActiveTableRow[]) {
        if (t.tableId && t.state && t.record) {
          this.saveActiveTable({
            tableId: t.tableId,
            mode: t.mode,
            state: t.state,
            record: t.record,
            meta: t.meta ?? {},
          });
        }
      }

      for (const a of data.skillAttempts as Omit<SkillAttemptRow, 'id'>[]) {
        this.recordAttempt({
          skillKey: String(a.skillKey),
          source: a.source,
          category: String(a.category),
          isCorrect: Boolean(a.isCorrect),
          usedHint: Boolean(a.usedHint),
          mistakeTag: a.mistakeTag ?? null,
          detail: a.detail ?? {},
        });
      }

      if (Array.isArray(data.decisionSessions)) {
        for (const ds of data.decisionSessions as DecisionSessionRow[]) {
          if (ds.sessionId) {
            this.saveDecisionSession({
              sessionId: ds.sessionId,
              mode: ds.mode,
              currentStep: ds.currentStep,
              status: ds.status,
              state: ds.state ?? {},
              createdAt: ds.createdAt,
              completedAt: ds.completedAt,
            });
          }
        }
      }

      if (Array.isArray(data.decisionAttempts)) {
        for (const da of data.decisionAttempts as DecisionAttemptRow[]) {
          if (da.attemptId) {
            this.upsertDecisionAttempt(da);
          }
        }
      }

      this.db.exec('COMMIT');
      return {
        importedHands: (data.hands as unknown[]).length,
        importedLessons: (data.lessonProgress as unknown[]).length,
        importedAttempts: (data.skillAttempts as unknown[]).length,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
}
