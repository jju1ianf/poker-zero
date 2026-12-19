import {
  applyAction,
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
  | { type: 'mode'; mode: InstructorMode }
  | { type: 'answer'; choice: number }
  | { type: 'continue' }
  | { type: 'step' | 'fast' }
  | { type: 'play'; action: PlayerActionInput; equity?: number }
  | { type: 'deal'; rebuy?: boolean }
  | { type: 'restart'; mode: InstructorMode };
export type LiveRequest =
  | { type: 'open'; mode?: InstructorMode }
  | { type: 'move'; handId: string; revision: number; move: LiveMove };

function validateMode(mode: InstructorMode) {
  if (!['auto', 'always', 'off'].includes(mode)) throw Error('Unknown instructor setting.');
  return mode;
}
function deal(input: Deal, mode: InstructorMode, prior?: { state: TableState; session: Session }) {
  const prev = prior?.session;
  const hand = (prev?.hand ?? 0) + 1;
  const scripted = hand === 1 && mode !== 'off';
  const seats = LIVE_NAMES.length;
  const stack = prior?.state.players[0].stack ?? LIVE_BUY_IN;
  const session: Session = {
    hand,
    scripted,
    mode,
    skills: prev?.skills ?? {},
    startingSkills: prev?.skills ?? {},
    invested: (prev?.invested ?? LIVE_BUY_IN) + (stack < 2 ? LIVE_BUY_IN - stack : 0),
    answers: [],
    feedback: false,
    revision: 0,
  };
  const customDeckIds = scripted ? tutorialDeck : undefined;
  const state = createHand({
    handId: input.id,
    seed: input.seed,
    config: { seatCount: seats, smallBlind: 1, bigBlind: 2 },
    buttonSeat: (hand - 1) % seats,
    customDeckIds,
    players: LIVE_NAMES.map((name, seat) => {
      const chips = prior?.state.players[seat].stack ?? LIVE_BUY_IN;
      return {
        seat,
        name,
        id: 'live-' + seat,
        isHuman: seat === 0,
        archetype: seat ? styles[seat - 1] : undefined,
        stack: chips < 2 ? LIVE_BUY_IN : chips,
      };
    }),
  });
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
    mode: s.mode,
    skills: s.startingSkills,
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
  if (request.type === 'open') return row ?? deal(input, validateMode(request.mode ?? 'auto'));
  if (!row || request.type !== 'move') throw Error('Open the live table first.');
  let { state, record } = row;
  const s = { ...(row.meta.session as Session) };
  if (request.handId !== state.handId || request.revision !== s.revision)
    throw Error('This hand changed. Reload the table before acting.');
  const m = request.move;
  const q = lesson(state, s)?.question;
  s.revision++;
  if (m.type === 'mode') {
    s.mode = validateMode(m.mode);
    s.feedback = false;
  } else if (m.type === 'restart' || m.type === 'deal') {
    if (!state.isComplete) throw Error('Finish this hand before dealing again.');
    if (m.type === 'restart') return deal(input, validateMode(m.mode));
    if (state.players[0].stack < 2 && !m.rebuy) throw Error('Confirm the practice rebuy first.');
    return deal(input, s.mode, { state, session: s });
  } else if (m.type === 'answer') {
    if (s.feedback || !q || !Number.isInteger(m.choice) || !q.options[m.choice])
      throw Error('No such question or option.');
    const right = m.choice === q.correct;
    const stat = s.skills[q.skill] ?? { right: 0, total: 0, streak: 0 };
    s.skills = {
      ...s.skills,
      [q.skill]: {
        total: stat.total + 1,
        right: stat.right + Number(right),
        streak: right ? stat.streak + 1 : 0,
      },
    };
    s.answers = [
      ...s.answers,
      {
        at: state.actions.length,
        street: state.street,
        skill: q.skill,
        prompt: q.prompt,
        chosen: q.options[m.choice],
        answer: q.options[q.correct],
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
      state = applyAction(state, {
        type: m.action.type,
        amount: m.action.amount,
        note: note.filter(Boolean).join(' ') || undefined,
        usedHint: !!m.action.usedHint,
        markedForReview: !!m.action.markedForReview || missed || note.some(Boolean),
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
    label: `$1/$2 · Hand ${s.hand} · ${row.state.isComplete ? 'Review' : row.state.street}`,
    stateJson: { tableId: LIVE_ID, mode: 'independent' },
  };
}

// This is the sole presentation boundary for both the HTTP and on-device simulator.
export function liveView(row: Row) {
  const { state: t } = row,
    s = row.meta.session as Session;
  const l = lesson(t, s);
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
    hand: s.hand,
    mode: s.mode,
    scripted: s.scripted,
    invested: s.invested,
    revision: s.revision,
    skills: s.skills,
    answers: s.answers,
    feedback: s.feedback ? s.answers.at(-1) : undefined,
    question: q && !s.feedback ? { skill: q.skill, prompt: q.prompt, options: q.options } : undefined,
    advice: l ? { cue: l.cue, guide: l.guide, price: l.priceLine, range: l.rangeLine } : null,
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
