import {
  applyAction,
  replayHandToStep,
  createHand,
  HandRecord,
  PlayerActionInput,
  TableState,
  toHandRecord,
  BotArchetype,
} from './table.js';
import { getBeginnerHud } from './coach.js';
import { getBotActionForState } from './bot.js';
import { InstructorMode, liveLesson, LiveSkill, SkillLog } from './liveInstructor.js';

import {
  School,
  House,
  Rating,
  Scenario,
  defaultHouse,
  newSchool,
  checkHouse,
  validLevel,
  trainingCards,
  setUpSpot,
  finishSchool,
  observations,
  updateSkills,
  snapshot,
  remainingCombos,
  recommended,
  lessons,
} from './liveSchool.js';
import { startingHandNotation } from './cards.js';
export const LIVE_ID = 'live-1-2';
export const LIVE_BUY_IN = 200;
export const LIVE_NAMES = ['You', 'Leo', 'Ivy', 'Devon', 'Sam', 'Nora', 'Rina', 'Maya', 'Max'];
const styles: BotArchetype[] = [
  'cautious_beginner',
  'tight_passive',
  'loose_passive',
  'balanced',
  'loose_passive',
  'aggressive',
  'tight_passive',
  'balanced',
];
// A labelled example. A player who raises takes the hand off the teaching line.
const tutorialDeck = [
  'Ah',
  'Qh',
  '6c',
  '3s',
  'Td',
  '5c',
  '3h',
  '9s',
  '8d',
  '4c',
  'Ts',
  '6d',
  '7s',
  '2d',
  'Ks',
  'Kd',
  '8c',
  '5d',
  'Jh',
  '7h',
  '2c',
  '4s',
  'Qc',
];

type Answer = {
  at: number;
  skill: LiveSkill;
  street: string;
  prompt: string;
  chosen: string;
  answer: string;
  why: string;
  right: boolean;
};
type Session = {
  school: School;
  hand: number;
  scripted: boolean;
  mode: InstructorMode;
  invested: number;
  skills: SkillLog;
  startingSkills: SkillLog;
  answers: Answer[];
  feedback: boolean;
  revision: number;
};
type Row = { state: TableState; record: HandRecord; meta: Record<string, unknown> };
type Deal = { id: string; seed: string; now: string };
export type LiveMove =
  | { type: 'settings'; house: House }
  | { type: 'level'; level: number }
  | { type: 'range'; seat: number; weights: Record<string, number> }
  | { type: 'rate'; rating: Rating }
  | { type: 'retry'; id: string; at: number; choice: string }
  | { type: 'cashout' }
  | { type: 'mode'; mode: InstructorMode }
  | { type: 'answer'; choice: number }
  | { type: 'continue' }
  | { type: 'step' | 'fast' }
  | { type: 'play'; action: PlayerActionInput; equity?: number }
  | { type: 'deal'; rebuy?: boolean; scenario?: Scenario }
  | { type: 'restart'; mode: InstructorMode; scenario?: Scenario; house?: House; level?: number };
export type LiveRequest =
  | { type: 'open'; mode?: InstructorMode; scenario?: Scenario; level?: number; house?: House }
  | { type: 'move'; handId: string; revision: number; move: LiveMove };

function validateMode(mode: InstructorMode) {
  if (!['auto', 'always', 'off'].includes(mode)) throw Error('Unknown instructor setting.');
  return mode;
}
type Start = { scenario?: Scenario; level?: number; house?: House };
function schoolFor(row: Row, s: Session) {
  if (s.school) return s.school;
  const school = newSchool(row.record.createdAt);
  school.cash = {
    stacks: row.state.players.map((p) => (row.state.isComplete ? p.stack : p.initialStack)),
    button: row.state.isComplete ? row.state.buttonSeat : (row.state.buttonSeat + 8) % 9,
    count: s.hand - Number(!row.state.isComplete),
  };
  school.completed = s.hand - Number(!row.state.isComplete);
  school.legacyLesson = s.scripted && s.mode === 'auto';
  return school;
}
function deal(input: Deal, mode: InstructorMode, options: Start = {}, prev?: Session, reset = false) {
  const scenario = options.scenario;
  const old = prev?.school;
  const fresh = !prev || reset;
  const c: School = fresh
    ? newSchool(input.now, options.level ?? old?.level ?? 1, options.house ?? old?.house ?? defaultHouse, old)
    : { ...old!, legacyLesson: false, setup: 0, reads: [], reflect: [], pending: false };
  if (!fresh && c.score >= 3 && c.level < 7) {
    c.level++;
    c.score = 0;
  }
  c.scenario = scenario;
  const hand = fresh ? 1 : prev.hand + 1;
  const scripted = !scenario && fresh && mode !== 'off' && !c.house.straddle;
  const isolated = !!scenario || scripted;
  const buttonSeat = isolated ? 0 : (c.cash.button + 1) % 9;
  const stack = c.cash.stacks[0];
  const skills = prev?.skills ?? {};
  const session: Session = {
    school: c,
    hand,
    scripted,
    mode: scenario && mode === 'off' ? 'auto' : mode,
    skills,
    startingSkills: skills,
    invested: fresh ? LIVE_BUY_IN : prev.invested + (!scenario && stack < 2 ? LIVE_BUY_IN - stack : 0),
    answers: [],
    feedback: false,
    revision: 0,
  };
  const customDeckIds = scenario ? trainingCards(scenario, input.seed) : scripted ? tutorialDeck : undefined;
  const stacks = c.cash.stacks.map((n) => (isolated || n < 2 ? LIVE_BUY_IN : n));
  const straddle =
    scenario === 'straddle' || (!isolated && c.house.straddle && stacks[(buttonSeat + 3) % 9] >= 4) ? 4 : 0;
  const { rakePct, rakeCap, tip } = c.house;
  let state = createHand({
    handId: input.id,
    seed: input.seed,
    config: {
      seatCount: 9,
      smallBlind: 1,
      bigBlind: 2,
      straddle,
      ...(isolated ? {} : { rakePct, rakeCap, tip }),
    },
    buttonSeat,
    customDeckIds,
    players: LIVE_NAMES.map((name, seat) => ({
      seat,
      name,
      id: 'live-' + seat,
      isHuman: seat === 0,
      archetype: seat ? styles[seat - 1] : undefined,
      stack: stacks[seat],
    })),
  });
  if (scenario) {
    state = setUpSpot(state, scenario);
    c.setup = state.actions.length;
  }
  const record = toHandRecord(state, {
    mode: 'independent',
    heroSeat: 0,
    createdAt: input.now,
    customDeckIds,
  });
  return { state, record, meta: { session } };
}

function lesson(state: TableState, s: Session) {
  if (state.isComplete || state.actingSeat === null) return null;
  const { players, actions, board, street, actingSeat, pot } = state;
  const shared = players.map(({ name, positionLabel, folded, allIn, streetBet }) => ({
    name,
    positionLabel,
    folded,
    allIn,
    streetBet,
  }));
  const info = liveLesson({
    players: shared,
    actions,
    board,
    street,
    actor: actingSeat,
    pot,
    hero: players[0].holeCards,
    hud: getBeginnerHud(state, 0),
    hand: s.hand,
    scripted: s.scripted,
    mode: s.school.legacyLesson && s.mode === 'auto' ? 'always' : s.mode,
    skills: s.startingSkills,
    level: s.school.level,
    scenario: s.school.scenario,
    straddle: state.config.straddle,
    etiquette: s.school.house.etiquette,
    watched: s.answers.some((a) => a.street === street && a.skill === 'Watch'),
  });
  const answered = s.answers.filter((a) => a.at === actions.length);
  return { ...info, question: info.checks.find((c) => !answered.some((a) => a.skill === c.skill)) };
}

function opponentAction(state: TableState, s: Session): PlayerActionInput {
  const seat = state.actingSeat!;
  if (s.scripted && !state.actions.some((a) => a.seat === 0 && a.type === 'raise')) {
    if (state.street === 'preflop') return seat === 7 ? { type: 'raise', amount: 8 } : { type: 'fold' };
    if (seat === 7 && state.street !== 'showdown')
      return { type: 'bet', amount: { flop: 6, turn: 10, river: 18 }[state.street] };
  }
  return getBotActionForState(state, seat);
}

export function runLiveRequest(row: Row | null | undefined, request: LiveRequest, input: Deal): Row {
  if (request.type === 'open') return row ?? deal(input, validateMode(request.mode ?? 'auto'), request);
  if (!row || request.type !== 'move') throw Error('Open the live table first.');
  let { state, record } = row;
  const s = { ...(row.meta.session as Session) };
  if (request.handId !== state.handId || request.revision !== s.revision)
    throw Error('This hand changed. Reload the table before acting.');
  const c = (s.school = { ...schoolFor(row, s) });
  const m = request.move;
  if (c.pending && m.type !== 'rate') throw Error('Review the decision before revealing this result.');
  if (c.ended && m.type !== 'restart' && m.type !== 'retry')
    throw Error('Start a new session after cashing out.');
  c.seconds += Math.min(120, Math.max(0, (Date.parse(input.now) - Date.parse(c.last)) / 1000 || 0));
  c.last = input.now;
  const q = lesson(state, s)?.question;
  s.revision++;
  if (m.type === 'settings') {
    c.house = checkHouse(m.house);
  } else if (m.type === 'level') {
    c.level = validLevel(m.level);
    c.legacyLesson = false;
    c.score = 0;
    s.mode = 'auto';
    s.feedback = false;
  } else if (m.type === 'range') {
    const opponent = state.players[m.seat];
    if (!opponent || !m.seat || opponent.folded || state.isComplete) throw Error('Choose a live opponent.');
    const valid = remainingCombos([...state.board, ...state.players[0].holeCards]);
    const entries = Object.entries(m.weights);
    if (!entries.length || !entries.every(([key, n]) => Object.hasOwn(valid, key) && (n === 1 || n === 2)))
      throw Error('Choose possible hands only.');
    const at = state.actions.length;
    c.reads = [
      ...c.reads.filter((r) => r.seat !== m.seat || r.at !== at),
      { seat: m.seat, street: state.street, at, weights: { ...m.weights } },
    ].slice(-36);
  } else if (m.type === 'rate') {
    if (!c.pending || !['Sound', 'Unsure', 'Rethink', 'Skip'].includes(m.rating))
      throw Error('No pending decision to rate.');
    const j = c.journal.at(-1)!;
    c.journal = [
      ...c.journal.slice(0, -1),
      { ...j, rating: m.rating, marked: j.marked || ['Unsure', 'Rethink'].includes(m.rating) },
    ];
    if (m.rating !== 'Skip') c.assessed++;
    if (m.rating === 'Rethink') c.rethink++;
    if (['Unsure', 'Rethink'].includes(m.rating)) {
      record = {
        ...record,
        actions: record.actions.map((a, i) => (i === j.at ? { ...a, markedForReview: true } : a)),
      };
      state = { ...state, actions: record.actions };
    }
    c.pending = false;
    finishSchool(c, state);
    if (!s.scripted && !c.scenario) observations(c, state);
  } else if (m.type === 'retry') {
    const j = c.journal.find((x) => x.id === m.id && x.at === m.at);
    if (!j || !j.options.includes(m.choice)) throw Error('Choose a legal action for this spot.');
    c.journal = c.journal.map((x) => (x === j ? { ...j, revisit: m.choice } : x));
  } else if (m.type === 'cashout') {
    if (!state.isComplete) throw Error('Finish the current hand first.');
    c.ended = true;
  } else if (m.type === 'mode') {
    s.mode = validateMode(m.mode);
    c.legacyLesson = false;
    s.feedback = false;
  } else if (m.type === 'restart' || m.type === 'deal') {
    if (!state.isComplete) throw Error('Finish this hand before dealing again.');
    if (m.type === 'restart') return deal(input, validateMode(m.mode), m, s, true);
    if (!m.scenario && c.cash.stacks[0] < 2 && !m.rebuy) throw Error('Confirm the practice rebuy first.');
    return deal(input, s.mode, m, s);
  } else if (m.type === 'answer') {
    if (s.feedback || !q || !Number.isInteger(m.choice) || !q.options[m.choice])
      throw Error('No such question or option.');
    const right = m.choice === q.correct;
    if (q.skill === 'Watch') {
      c.reflect = [...c.reflect, q.prompt + ' · ' + q.options[m.choice]];
    } else {
      s.skills = updateSkills(s.skills, q.skill, right);
      c.sessionSkills = updateSkills(c.sessionSkills, q.skill, right);
      if (!right) c.missed = { ...c.missed, [q.skill]: q.why };
      const focus = [
        'Order Basics',
        'Hand Position',
        'Price Draws EV',
        'Reading Ranges',
        'Strategy',
        'Etiquette',
        'Theory',
      ][c.level - 1].split(' ');
      if (focus.includes(q.skill) && c.score < 3) {
        c.score = right ? c.score + 1 : 0;
        if (c.score === 3 && !c.mastered.includes(c.level)) c.mastered = [...c.mastered, c.level];
      }
    }
    s.answers = [
      ...s.answers,
      {
        at: state.actions.length,
        street: state.street,
        skill: q.skill,
        prompt: q.prompt,
        chosen: q.options[m.choice],
        answer: q.options[q.correct] ?? 'Observation',
        why: q.why,
        right,
      },
    ];
    s.feedback = true;
  } else if (m.type === 'continue') {
    if (!s.feedback) throw Error('No feedback to dismiss.');
    s.feedback = false;
  } else {
    if (q || s.feedback) throw Error('Finish the question or turn the instructor off.');
    if (state.isComplete) throw Error('This hand is over.');
    if (m.type === 'play') {
      if (state.actingSeat !== 0) throw Error('Wait for your turn.');
      const price = getBeginnerHud(state, 0).potOddsWhenFacingBet;
      const note = [
        String(m.action.note ?? '')
          .trim()
          .slice(0, 240),
      ];
      if (m.equity !== undefined) {
        if (!price || !Number.isFinite(m.equity) || m.equity < 0 || m.equity > 100)
          throw Error('Enter a pot share from 0 to 100%.');
        const ev = (m.equity * price.finalPot) / 100 - price.callCost;
        note.push(
          `My equity ${m.equity}% · need ${price.requiredEquityPct}% · call EV ${ev >= 0 ? '+' : ''}${ev.toFixed(2)} if betting stops.`,
        );
      }
      const missed = s.answers.some((a) => a.at === state.actions.length && !a.right);
      const marked = !!m.action.markedForReview || missed || note.some(Boolean);
      const missedMath = s.answers.some(
        (a) => a.at === state.actions.length && !a.right && ['Price', 'Draws', 'EV'].includes(a.skill),
      );
      const j = snapshot(
        state,
        s.hand,
        input.now,
        m.action.type,
        m.action.amount,
        note.filter(Boolean).join(' '),
        marked,
        missedMath,
        m.equity,
      );
      const recent = [...c.journal, j];
      if (recent.length > 150) {
        const idx = recent.findIndex((x) => !x.marked && x !== j);
        recent.splice(Math.max(0, idx), 1);
      }
      c.journal = recent;
      c.decisions++;
      state = applyAction(state, {
        type: m.action.type,
        amount: m.action.amount,
        note: note.filter(Boolean).join(' ') || undefined,
        usedHint: !!m.action.usedHint,
        markedForReview: marked,
      });
    } else if (m.type === 'step' || m.type === 'fast') {
      if (state.actingSeat === 0) throw Error('You must make your own decision.');
      do {
        state = applyAction(state, opponentAction(state, s));
      } while (
        m.type === 'fast' &&
        !state.isComplete &&
        state.actingSeat !== 0 &&
        !lesson(state, s)?.question
      );
    } else throw Error('Unknown table action.');
    if (state.isComplete) {
      c.pending = s.mode !== 'off' && c.journal.at(-1)?.id === state.handId;
      if (!c.pending) {
        finishSchool(c, state);
        if (!s.scripted && !c.scenario) observations(c, state);
      }
    }
    record = toHandRecord(state, {
      mode: 'independent',
      heroSeat: 0,
      createdAt: record.createdAt,
      customDeckIds: record.customDeckIds,
      notes: record.notes,
      completedAt: state.isComplete ? input.now : undefined,
    });
  }
  return { state, record, meta: { session: s } };
}

export function liveResume(row: Row) {
  const s = row.meta.session as Session;
  return {
    section: 'play' as const,
    hasStarted: true,
    routeKey: LIVE_ID,
    label: `$1/$2 · Hand ${s.hand} · ${s.school?.pending ? 'Rate decision' : s.school?.ended ? 'Session report' : row.state.isComplete ? 'Review' : row.state.street}`,
    stateJson: { tableId: LIVE_ID, mode: 'independent' },
  };
}

// This is the sole presentation boundary for both the HTTP and on-device simulator.
export function liveView(row: Row) {
  const s = { ...(row.meta.session as Session) };
  const school = (s.school = schoolFor(row, s));
  // Reconstruct exactly the public information before the last decision. No board runout or payouts.
  const t = school.pending ? replayHandToStep(row.record, school.journal.at(-1)!.at) : row.state;
  const l = school.pending ? null : lesson(t, s);
  const q = l?.question;
  const hud = getBeginnerHud(t, 0);
  const { handId, street, board, actions, actingSeat, buttonSeat, pot, currentBet, isComplete, resolution } =
    t;
  return {
    handId,
    street,
    board,
    actions,
    actingSeat,
    buttonSeat,
    pot,
    currentBet,
    isComplete,
    resolution,
    school,
    scenario: lessons.find((l) => l[0] === school.scenario),
    suggested: recommended(school.sessionSkills, school.level),
    straddle: t.config.straddle ?? 0,
    best: hud.evaluatedBestFive,
    draws: hud.draws,
    shownReads: isComplete
      ? school.reads.map((r) => {
          const p = resolution?.showdownHands.find((h) => h.seat === r.seat);
          const actual = p ? startingHandNotation(...p.holeCards) : null;
          return {
            seat: r.seat,
            street: r.street,
            at: r.at,
            actual,
            weight: actual ? (r.weights[actual] ?? 0) : 0,
          };
        })
      : [],
    hand: s.hand,
    mode: s.mode,
    scripted: s.scripted,
    invested: s.invested,
    revision: s.revision,
    skills: s.skills,
    answers: s.answers,
    feedback: s.feedback ? s.answers.at(-1) : undefined,
    question: q && !s.feedback ? { skill: q.skill, prompt: q.prompt, options: q.options } : undefined,
    advice: l ? { cue: l.cue, topic: l.topic, guide: l.guide, price: l.priceLine, range: l.rangeLine } : null,
    legal: hud.legalActions,
    price: hud.potOddsWhenFacingBet,
    holding: hud.holdingHeadline,
    players: t.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      pos: p.positionLabel,
      stack: p.stack,
      start: p.initialStack,
      folded: p.folded,
      allIn: p.allIn,
      bet: p.streetBet,
      cards: p.seat === 0 || (resolution?.endedBy === 'showdown' && !p.folded) ? p.holeCards : null,
    })),
  };
}
export type LiveView = ReturnType<typeof liveView>;
