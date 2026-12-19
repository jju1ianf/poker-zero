import { Card, createDeck, formatCard, startingHandNotation } from './cards.js';
import { shuffleDeck, createRng } from './prng.js';
import { applyAction, TableState, ActionType, Street } from './table.js';
import type { LiveSkill, SkillLog } from './liveInstructor.js';
import { getBeginnerHud } from './coach.js';

export const stages = [
  ['First orbit', 'Identify the next player, blinds and legal actions.'],
  ['Read the table', 'Recognize position and your best five cards.'],
  ['Poker math', 'Price a call, count outs and compare EV.'],
  ['Read opponents', 'Update a range as bets and cards arrive.'],
  ['Strategy', 'Identify value bets, bluffs and blockers.'],
  ['Live $1/$2', 'Plan independently and practice casino etiquette.'],
  ['Game theory', 'Compare bluff frequencies, balance and adjustments.'],
] as const;
export const lessons = [
  ['open', 'A big preflop raise', 'How much will it cost to continue with a marginal hand?', 1],
  ['draw', 'Flop a flush draw', 'Count your outs and decide how many cards this bet buys.', 3],
  ['kicker', 'Top pair, weak kicker', 'Which hands with the same top pair beat yours?', 2],
  ['turn', 'A dangerous turn', 'Which hands improved when the fourth card landed?', 4],
  ['overbet', 'A river overbet', 'Compare the bluff rate you need with what you expect.', 7],
  ['multi', 'A limped family pot', 'Follow five opponents and keep watching if you fold.', 4],
  ['fade', 'An overpair under pressure', 'Reassess the hand as the board changes.', 5],
  ['release', 'Letting go of a favorite', 'Ignore money already in. Name hands you still beat.', 5],
  ['locked', 'Flop facing an all-in', 'Both cards are included. Compare draw odds with pot share.', 3],
  ['straddle', 'A live straddle', 'Locate the extra blind and announce a legal raise.', 6],
  ['bluff', 'A checked river', 'What better hands could fold? Size a pure bluff.', 5],
] as const;
export type Scenario = (typeof lessons)[number][0];
export type House = {
  rakePct: number;
  rakeCap: number;
  tip: number;
  straddle: boolean;
  timer: number;
  etiquette: boolean;
};
export const defaultHouse: House = {
  rakePct: 0,
  rakeCap: 5,
  tip: 0,
  straddle: false,
  timer: 0,
  etiquette: false,
};
export function checkHouse(p: House) {
  for (const [n, max] of [
    [p.rakePct, 10],
    [p.rakeCap, 20],
    [p.tip, 5],
    [p.timer, 120],
  ])
    if (!Number.isInteger(n) || n < 0 || n > max) throw Error('Check table limits.');
  if (typeof p.straddle !== 'boolean' || typeof p.etiquette !== 'boolean')
    throw Error('Invalid house options.');
  return { ...p };
}
export function validLevel(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 7) throw Error('Choose level 1 through 7.');
  return n;
}
export type Read = { seat: number; street: Street; at: number; weights: Record<string, number> };
export const ranks = 'AKQJT98765432'.split('');
export const rangeGrid = ranks.map((a, i) =>
  ranks.map((b, j) => (i === j ? a + b : i < j ? a + b + 's' : b + a + 'o')),
);
export function remainingCombos(visible: Card[]) {
  const counts: Record<string, number> = {};
  const unseen = createDeck().filter((c) => !visible.some((v) => v.id === c.id));
  for (let i = 0; i < unseen.length; i++)
    for (let j = i + 1; j < unseen.length; j++) {
      const key = startingHandNotation(unseen[i], unseen[j]);
      counts[key] = (counts[key] ?? 0) + 1;
    }
  return counts;
}
export type Rating = 'Sound' | 'Unsure' | 'Rethink' | 'Skip';
export type Snapshot = {
  id: string;
  hand: number;
  at: number;
  date: string;
  street: Street;
  cards: string;
  board: string;
  pot: number;
  cost: number;
  seat: string;
  line: string;
  action: string;
  note: string;
  marked: boolean;
  math: string;
  missed: boolean;
  options: string[];
  rating?: Rating;
  net?: number;
  revisit?: string;
};
export type TableStats = { hands: number; entered: number; raised: number; bets: number; actions: number };
export type School = {
  legacyLesson?: boolean;
  level: number;
  score: number;
  mastered: number[];
  house: House;
  start: string;
  last: string;
  seconds: number;
  scenario?: Scenario;
  setup: number;
  pending: boolean;
  ended: boolean;
  cash: { stacks: number[]; button: number; count: number };
  fees: number;
  completed: number;
  decisions: number;
  stats: TableStats[];
  reads: Read[];
  journal: Snapshot[];
  reflect: string[];
  sessionSkills: SkillLog;
  missed: Partial<Record<LiveSkill, string>>;
  assessed: number;
  rethink: number;
  previous?: string;
};
export function newSchool(now: string, level = 1, house = defaultHouse, old?: School): School {
  return {
    level: validLevel(level),
    score: 0,
    mastered: old?.mastered ?? [],
    house: checkHouse(house),
    start: now,
    last: now,
    seconds: 0,
    setup: 0,
    pending: false,
    ended: false,
    cash: { stacks: Array(9).fill(200), button: 8, count: 0 },
    fees: 0,
    completed: 0,
    decisions: 0,
    stats: [],
    reads: [],
    journal: old?.journal ?? [],
    reflect: [],
    sessionSkills: {},
    missed: {},
    assessed: 0,
    rethink: 0,
    previous: old?.completed
      ? `${old.completed} hands · ${old.decisions} decisions · $${old.cash.stacks[0]} left · ${old.assessed} rated`
      : undefined,
  };
}
export function recommended(stats: SkillLog, level: number): Scenario {
  const worst = Object.entries(stats)
    .filter(([, s]) => s.total > s.right && s.streak < 2)
    .sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total)[0]?.[0];
  const targets: Record<string, Scenario> = {
    Order: 'straddle',
    Hand: 'kicker',
    Price: 'overbet',
    Draws: 'draw',
    Reading: 'turn',
    Ranges: 'multi',
    Strategy: 'bluff',
    Etiquette: 'straddle',
    Theory: 'overbet',
    Position: 'multi',
    Basics: 'open',
    Value: 'fade',
    EV: 'locked',
  };
  return (
    targets[worst] ??
    (['open', 'kicker', 'draw', 'turn', 'fade', 'straddle', 'overbet'] as Scenario[])[level - 1]
  );
}
// Specify only the cards already visible at the exercise's decision. Shuffle everything else.
const layouts: Record<Scenario, string> = {
  open: 'Ad 9c',
  draw: 'Ah Qh Jh 7h 2c',
  kicker: 'Ks 6s Kh 8d 3c',
  turn: 'Ac Ad 9h 8h 2s Th',
  overbet: 'Qs Js Qh 8h 4c 2s 6d',
  multi: '8d 8c 9s 7s 3c',
  fade: 'Kc Kd 7h 8h 2c 9h As',
  release: 'Ah As Qc Jc 6d Tc 9c',
  locked: 'Ac Qc Jc 8c 3s',
  straddle: 'Ad Jd',
  bluff: '5h 6h 7c 8h Kh 2s Qd',
};
export function trainingCards(id: Scenario, seed: string) {
  if (!lessons.some((l) => l[0] === id)) throw Error('Unknown exercise.');
  const cards = layouts[id].split(' ');
  // Vary the bettor's possible hands, including bluffs. These illustrative mixes are not population estimates.
  const pools: Partial<Record<Scenario, string[]>> = {
    open: ['Kc Kd', 'As Qh', 'Jd Jh', '7h 6h'],
    draw: ['Ks Kd', 'Js Qd', '9h Th', 'As Kd'],
    kicker: ['Ac Kd', 'Kc 5c', '8s 8c', 'As Qc'],
    turn: ['Qd Js', 'Kh Qh', 'Tc Ts', 'As Kh'],
    overbet: ['Kh Jh', 'Ad Qd', '8s 8d', '5s 7s'],
    fade: ['Ac Qd', 'Jh Qh', 'Qc Qs', '6c 5c'],
    release: ['Kc Ks', '8s 8h', 'Kd Qh', 'Ac Qd'],
    locked: ['Kd Ks', 'Jd Js', 'Kh Qh', 'Kc Tc'],
    bluff: ['Ad Qc', '8d 9d', 'Ah Jh', 'Kd Qs'],
  };
  const pool = pools[id];
  const bettor = pool
    ? createRng(seed + '-mix')
        .pick(pool)
        .split(' ')
    : [];
  const rest = shuffleDeck(seed)
    .map((c) => c.id)
    .filter((c) => !cards.includes(c) && !bettor.includes(c));
  rest.splice(12, 0, ...bettor);
  return [...cards.slice(0, 2), ...rest.slice(0, 16), ...cards.slice(2)];
}
export function setUpSpot(state: TableState, id: Scenario) {
  const target = layouts[id].split(' ').length - 2;
  for (let i = 0; i < 60; i++) {
    const seat = state.actingSeat;
    if (seat === null) throw Error('Exercise ended before the decision.');
    if (seat === 0 && state.board.length === target) return state;
    if (state.street === 'preflop') {
      const limp = id === 'multi' && [3, 5, 7, 1].includes(seat);
      if (id === 'straddle' && seat === 5) state = applyAction(state, { type: 'call' });
      else if (seat === 7 && id !== 'multi' && id !== 'straddle')
        state = applyAction(state, { type: 'raise', amount: id === 'open' ? 22 : 8 });
      else if (seat === 0 || limp || (seat === 2 && id === 'multi'))
        state = applyAction(state, {
          type: state.currentBet === state.players[seat].streetBet ? 'check' : 'call',
        });
      else state = applyAction(state, { type: 'fold' });
    } else if (seat === 0) state = applyAction(state, { type: state.currentBet ? 'call' : 'check' });
    else if (id === 'multi')
      state = applyAction(state, seat === 7 ? { type: 'bet', amount: 6 } : { type: 'check' });
    else if (id === 'bluff' && state.street === 'river') state = applyAction(state, { type: 'check' });
    else
      state = applyAction(state, {
        type: 'bet',
        amount:
          id === 'locked'
            ? 192
            : state.street === 'flop'
              ? 6
              : state.street === 'turn'
                ? 20
                : id === 'overbet'
                  ? 105
                  : 58,
      });
  }
  throw Error('Exercise setup failed.');
}
export function updateSkills(log: SkillLog, key: LiveSkill, right: boolean): SkillLog {
  const prev = log[key] ?? { right: 0, total: 0, streak: 0 };
  return {
    ...log,
    [key]: { right: prev.right + Number(right), total: prev.total + 1, streak: right ? prev.streak + 1 : 0 },
  };
}
export function snapshot(
  t: TableState,
  hand: number,
  now: string,
  action: ActionType,
  amount: number | undefined,
  note: string,
  marked: boolean,
  missed: boolean,
  equity?: number,
): Snapshot {
  const h = getBeginnerHud(t, 0),
    l = h.legalActions!,
    p = h.potOddsWhenFacingBet;
  const math = p
    ? `$${p.callCost} ÷ $${p.finalPot} = ${p.requiredEquityPct}% break-even if betting ends. ` +
      (equity === undefined
        ? 'Your actual equity depends on the hands they bet.'
        : `Your ${equity}% estimate gives $${((equity * p.finalPot) / 100 - p.callCost).toFixed(2)} call EV. The estimate is a judgment.${action === 'call' && (equity * p.finalPot) / 100 < p.callCost ? ' Your own estimate falls short of the price.' : action === 'fold' && (equity * p.finalPot) / 100 > p.callCost ? ' Your estimate clears the price. What made you fold?' : ''}`)
    : 'Checking cost nothing. Compare the upside of a bet with giving another card or taking a showdown.';
  const options = [
    l.canCheck ? 'Check' : 'Fold',
    ...(l.canCall ? ['Call'] : []),
    ...(l.canRaise ? ['Raise'] : l.canBet ? ['Bet'] : []),
  ];
  return {
    id: t.handId,
    hand,
    at: t.actions.length,
    date: now,
    street: t.street,
    cards: t.players[0].holeCards.map(formatCard).join(' '),
    board: t.board.map(formatCard).join(' '),
    pot: t.pot,
    cost: l.callAmount,
    seat: t.players[0].positionLabel,
    line: t.actions
      .filter((a) => a.type !== 'fold')
      .slice(-6)
      .map(
        (a) =>
          `${a.playerName} ${{ raise: 'raised to', bet: 'bet', call: 'called', check: 'checked', fold: 'folded' }[a.type]}${a.addedAmount ? ' $' + (a.type === 'call' ? a.addedAmount : a.totalBet) : ''}`,
      )
      .join(' · '),
    action: action + (amount ? ' $' + amount : ''),
    note,
    marked,
    math,
    missed,
    options,
  };
}
export function finishSchool(c: School, t: TableState) {
  c.completed++;
  const fees = t.resolution?.fees;
  c.fees += (fees?.rake ?? 0) + (fees?.tip ?? 0);
  if (!c.scenario) {
    c.cash = { count: c.cash.count + 1, stacks: t.players.map((p) => p.stack), button: t.buttonSeat };
  }
  c.journal = c.journal.map((j) =>
    j.id === t.handId ? { ...j, net: t.players[0].stack - t.players[0].initialStack } : j,
  );
}
export function observations(c: School, t: TableState) {
  c.stats = t.players.map((p, i) => {
    const prev = c.stats[i] ?? { hands: 0, entered: 0, raised: 0, bets: 0, actions: 0 };
    const own = t.actions.filter((a) => a.seat === i),
      pre = own.filter((a) => a.street === 'preflop');
    return {
      hands: prev.hands + 1,
      entered: prev.entered + Number(pre.some((a) => a.type === 'call' || a.type === 'raise')),
      raised: prev.raised + Number(pre.some((a) => a.type === 'raise')),
      bets: prev.bets + own.filter((a) => a.type === 'bet' || a.type === 'raise').length,
      actions: prev.actions + own.length,
    };
  });
}
