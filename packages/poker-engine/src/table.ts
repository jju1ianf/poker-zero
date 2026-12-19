import { Card } from './cards.js';
import { EvaluatedHand, evaluateBestFive } from './evaluator.js';
import { shuffleDeck } from './prng.js';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise';
export type BotArchetype =
  | 'tight_passive'
  | 'loose_passive'
  | 'balanced'
  | 'aggressive'
  | 'cautious_beginner';

export interface TableConfig {
  smallBlind: number;
  bigBlind: number;
  /** Number of seats (2 to 9) */
  seatCount: number;
  straddle?: number;
  rakePct?: number;
  rakeCap?: number;
  tip?: number;
}

export interface PlayerSetup {
  seat: number;
  id: string;
  name: string;
  isHuman: boolean;
  archetype?: BotArchetype;
  stack: number;
}

export interface PlayerState {
  seat: number;
  id: string;
  name: string;
  isHuman: boolean;
  archetype?: BotArchetype;
  positionLabel: string;
  initialStack: number;
  stack: number;
  holeCards: [Card, Card];
  streetBet: number;
  totalCommitted: number;
  folded: boolean;
  allIn: boolean;
  hasActedThisStreet: boolean;
  canRaiseThisStreet: boolean;
}

export interface SidePot {
  id: string;
  label: string;
  amount: number;
  eligibleSeats: number[];
}

export interface ActionRecord {
  index: number;
  street: Exclude<Street, 'showdown'>;
  seat: number;
  playerName: string;
  type: ActionType;
  /** Chips added to pot by this action */
  addedAmount: number;
  /** Resulting total bet on this street after the action */
  totalBet: number;
  /** Pot size immediately before this action */
  potBefore: number;
  /** Pot size immediately after this action */
  potAfter: number;
  isAllIn: boolean;
  /** Whether the user asked for a hint before making this action */
  usedHint?: boolean;
  /** Whether the user marked this decision for review */
  markedForReview?: boolean;
  note?: string;
}

export interface PotPayout {
  potId: string;
  potLabel: string;
  potAmount: number;
  eligibleSeats: number[];
  winnerSeats: number[];
  payouts: { seat: number; amount: number }[];
  winningHandLabel?: string;
  winningHandDescription?: string;
  isSplit: boolean;
}

export interface ShowdownPlayerResult {
  seat: number;
  playerName: string;
  holeCards: [Card, Card];
  bestFive: EvaluatedHand;
  totalWon: number;
}

export interface HandResolution {
  fees?: {rake:number; tip:number};
  endedBy: 'fold' | 'showdown';
  pots: PotPayout[];
  showdownHands: ShowdownPlayerResult[];
  summary: string;
}

export interface LegalActions {
  seat: number;
  toCall: number;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  callIsAllIn: boolean;
  canBet: boolean;
  minBet: number;
  maxBet: number;
  canRaise: boolean;
  /** Minimum total street bet when raising */
  minRaiseTo: number;
  /** Maximum total street bet when raising (all-in) */
  maxRaiseTo: number;
  /** True if raising is blocked because of a short all-in that did not reopen action */
  raiseBlockedByShortAllIn: boolean;
}

export interface TableState {
  handId: string;
  seed: string;
  config: TableConfig;
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  street: Street;
  /** Full 52-card shuffled deck (kept server/engine-side; NEVER sent to bots or hidden replay views) */
  deck: Card[];
  /** Currently revealed community cards (0, 3, 4, or 5) */
  board: Card[];
  players: PlayerState[];
  /** Active seat whose turn it is, or null if hand is complete */
  actingSeat: number | null;
  currentBet: number;
  lastFullBetLevel: number;
  lastFullRaiseSize: number;
  /** Total chips committed across all streets so far */
  pot: number;
  pots: SidePot[];
  actions: ActionRecord[];
  isComplete: boolean;
  resolution: HandResolution | null;
  totalInitialChips: number;
}

export interface PlayerActionInput {
  type: ActionType;
  /**
   * For 'bet': total bet amount on this street.
   * For 'raise': total street bet amount to raise TO (not the increment).
   */
  amount?: number;
  usedHint?: boolean;
  markedForReview?: boolean;
  note?: string;
}

export interface HandRecord {
  handId: string;
  seed: string;
  mode: 'guided' | 'independent' | 'demo' | 'branched';
  config: TableConfig;
  buttonSeat: number;
  initialPlayers: PlayerSetup[];
  actions: ActionRecord[];
  /** Optional custom deck order (card IDs) for scripted teaching deals */
  customDeckIds?: string[];
  parentHandId?: string;
  branchFromActionIndex?: number;
  createdAt: string;
  completedAt?: string;
  heroSeat: number;
  notes?: string;
}

export interface ReplayView {
  stepIndex: number;
  totalSteps: number;
  street: Street;
  board: Card[];
  pot: number;
  pots: SidePot[];
  actingSeat: number | null;
  lastAction: ActionRecord | null;
  nextAction: ActionRecord | null;
  players: Array<{
    seat: number;
    id: string;
    name: string;
    isHuman: boolean;
    archetype?: BotArchetype;
    positionLabel: string;
    stack: number;
    streetBet: number;
    totalCommitted: number;
    folded: boolean;
    allIn: boolean;
    /** Only populated for hero, at showdown for non-folded players, or if revealHidden=true */
    visibleHoleCards: [Card, Card] | null;
  }>;
  isComplete: boolean;
  resolution: HandResolution | null;
  legalActionsAtStep: LegalActions | null;
}

export function assignPositionLabels(seatCount: number, buttonSeat: number): string[] {
  const labels = new Array<string>(seatCount).fill('');
  if (seatCount === 2) {
    labels[buttonSeat] = 'BTN / SB';
    labels[(buttonSeat + 1) % 2] = 'BB';
    return labels;
  }
  const orderByCount: Record<number, string[]> = {
    3: ['BTN', 'SB', 'BB'],
    4: ['BTN', 'SB', 'BB', 'UTG'],
    5: ['BTN', 'SB', 'BB', 'UTG', 'CO'],
    6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
    7: ['BTN','SB','BB','UTG','LJ','HJ','CO'],
    8: ['BTN','SB','BB','UTG','UTG+1','LJ','HJ','CO'],
    9: ['BTN','SB','BB','UTG','UTG+1','MP','LJ','HJ','CO'],
  };
  const seq = orderByCount[seatCount] ?? ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];
  for (let offset = 0; offset < seatCount; offset++) {
    labels[(buttonSeat + offset) % seatCount] = seq[offset] ?? `Seat ${offset + 1}`;
  }
  return labels;
}

/** Calculate main pot and side pots from totalCommitted across ALL players (including folded dead money) */
export function calculateSidePots(players: readonly PlayerState[]): SidePot[] {
  const activeLevels = [
    ...new Set(
      players
        .filter((p) => !p.folded && p.totalCommitted > 0)
        .map((p) => p.totalCommitted),
    ),
  ].sort((a, b) => a - b);

  // Edge case: if all committed players folded except one who put in 0 (shouldn't happen in NLHE) or 1 live player
  if (activeLevels.length === 0) {
    const total = players.reduce((s, p) => s + p.totalCommitted, 0);
    if (total === 0) return [];
    const liveSeats = players.filter((p) => !p.folded).map((p) => p.seat);
    return [{ id: 'pot-0', label: 'Main Pot', amount: total, eligibleSeats: liveSeats }];
  }

  const maxActiveLevel = activeLevels[activeLevels.length - 1];
  const rawPots: { amount: number; eligibleSeats: number[] }[] = [];

  let prevLevel = 0;
  for (const level of activeLevels) {
    let sliceAmount = 0;
    for (const p of players) {
      if (p.totalCommitted > prevLevel) {
        sliceAmount += Math.min(p.totalCommitted, level) - prevLevel;
      }
    }
    const eligibleSeats = players
      .filter((p) => !p.folded && p.totalCommitted >= level)
      .map((p) => p.seat);

    if (sliceAmount > 0 && eligibleSeats.length > 0) {
      const last = rawPots[rawPots.length - 1];
      if (
        last &&
        last.eligibleSeats.length === eligibleSeats.length &&
        last.eligibleSeats.every((s, i) => s === eligibleSeats[i])
      ) {
        last.amount += sliceAmount;
      } else {
        rawPots.push({ amount: sliceAmount, eligibleSeats });
      }
    }
    prevLevel = level;
  }

  // Any dead money committed above maxActiveLevel by folded players belongs in the final active pot
  let excessFolded = 0;
  for (const p of players) {
    if (p.folded && p.totalCommitted > maxActiveLevel) {
      excessFolded += p.totalCommitted - maxActiveLevel;
    }
  }
  if (excessFolded > 0 && rawPots.length > 0) {
    rawPots[rawPots.length - 1].amount += excessFolded;
  }

  return rawPots.map((pot, idx) => ({
    id: `pot-${idx}`,
    label: idx === 0 ? 'Main Pot' : `Side Pot ${idx}`,
    amount: pot.amount,
    eligibleSeats: pot.eligibleSeats,
  }));
}

function findNextActingSeat(
  players: readonly PlayerState[],
  startAfterSeat: number,
  currentBet: number,
): number | null {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (startAfterSeat + offset) % n;
    const p = players[idx];
    if (p.folded || p.allIn) continue;
    if (!p.hasActedThisStreet || p.streetBet < currentBet) {
      return idx;
    }
  }
  return null;
}

function findFirstPostflopSeat(players: readonly PlayerState[], buttonSeat: number): number | null {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (buttonSeat + offset) % n;
    const p = players[idx];
    if (!p.folded && !p.allIn) {
      return idx;
    }
  }
  return null;
}

function buildCustomDeck(customDeckIds: string[], seed: string): Card[] {
  const baseDeck = shuffleDeck(seed);
  const byId = new Map(baseDeck.map((c) => [c.id, c]));
  const used = new Set<string>();
  const prefix: Card[] = [];
  for (const id of customDeckIds) {
    const card = byId.get(id);
    if (!card) throw new Error(`Unknown card id in customDeckIds: ${id}`);
    if (used.has(id)) throw new Error(`Duplicate card id in customDeckIds: ${id}`);
    used.add(id);
    prefix.push(card);
  }
  const rest = baseDeck.filter((c) => !used.has(c.id));
  return [...prefix, ...rest];
}

export function createHand(params: {
  handId: string;
  seed: string;
  config: TableConfig;
  buttonSeat: number;
  players: PlayerSetup[];
  customDeckIds?: string[];
}): TableState {
  const { handId, seed, config, buttonSeat, players: setups, customDeckIds } = params;
  if (setups.length < 2 || setups.length > 9) {
    throw new Error(`NLHE table supports 2 to 9 players, received ${setups.length}`);
  }
  const n = setups.length;
  const deck = customDeckIds ? buildCustomDeck(customDeckIds, seed) : shuffleDeck(seed);
  const posLabels = assignPositionLabels(n, buttonSeat);

  // Deal 2 cards per player deterministically (first 2*N cards from deck)
  const players: PlayerState[] = setups.map((s, idx) => {
    if (s.stack <= 0) {
      throw new Error(`Player ${s.name} must start with positive chips, got ${s.stack}`);
    }
    const c1 = deck[idx * 2];
    const c2 = deck[idx * 2 + 1];
    return {
      seat: idx,
      id: s.id,
      name: s.name,
      isHuman: s.isHuman,
      archetype: s.archetype,
      positionLabel: posLabels[idx],
      initialStack: s.stack,
      stack: s.stack,
      holeCards: [c1, c2],
      streetBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      hasActedThisStreet: false,
      canRaiseThisStreet: true,
    };
  });

  const totalInitialChips = players.reduce((s, p) => s + p.initialStack, 0);

  // Heads-up: Button posts SB and acts first preflop; other seat posts BB.
  // 3+ players: left of Button posts SB, next posts BB; left of BB (UTG) acts first preflop.
  const sbSeat = n === 2 ? buttonSeat : (buttonSeat + 1) % n;
  const bbSeat = n === 2 ? (buttonSeat + 1) % n : (buttonSeat + 2) % n;

  const postBlind = (seat: number, amount: number): number => {
    const p = players[seat];
    const posted = Math.min(p.stack, amount);
    p.stack -= posted;
    p.streetBet += posted;
    p.totalCommitted += posted;
    if (p.stack === 0) p.allIn = true;
    return posted;
  };

  const sbPosted = postBlind(sbSeat, config.smallBlind);
  const bbPosted = postBlind(bbSeat, config.bigBlind);

  const utg=(bbSeat+1)%n;
  if(config.straddle && (n<4 || config.straddle!==config.bigBlind*2 || players[utg].stack<config.straddle))
    throw Error('A live straddle requires a funded seat left of the big blind.');
  const straddle=config.straddle?postBlind(utg,config.straddle):0;

  // The bring-in remains a full blind when a short BB posts for less in a multiway pot.
  const actionPossible = players.filter(p => !p.allIn).length > 1;
  const currentBet = straddle || (actionPossible ? config.bigBlind : Math.max(sbPosted, bbPosted));
  const pot = sbPosted + bbPosted + straddle;
  const pots = calculateSidePots(players);

  // In HU: (bbSeat + 1) % 2 === sbSeat === buttonSeat.
  // In 3+: (bbSeat + 1) % n === UTG.
  const actingSeat = findNextActingSeat(players, straddle?utg:bbSeat, currentBet);

  const state: TableState = {
    handId,
    seed,
    config: { ...config },
    buttonSeat,
    sbSeat,
    bbSeat,
    street: 'preflop',
    deck,
    board: [],
    players,
    actingSeat,
    currentBet,
    lastFullBetLevel: currentBet,
    lastFullRaiseSize: straddle || config.bigBlind,
    pot,
    pots,
    actions: [],
    isComplete: false,
    resolution: null,
    totalInitialChips,
  };

  // Edge case: if blinds already put everyone all-in (e.g. micro stacks), run out directly
  const nonAllIn = players.filter((p) => !p.folded && !p.allIn);
  if (nonAllIn.length <= 1 && actingSeat === null) {
    return runOutToShowdown(state);
  }
  if (nonAllIn.length === 1 && nonAllIn[0].streetBet >= currentBet) {
    return runOutToShowdown(state);
  }

  return state;
}

export function getLegalActions(state: TableState): LegalActions | null {
  if (state.isComplete || state.actingSeat === null) return null;
  const player = state.players[state.actingSeat];
  if (player.folded || player.allIn) return null;

  const toCall = Math.max(0, state.currentBet - player.streetBet);
  const maxTotalBet = player.streetBet + player.stack;
  const canFold = toCall > 0;
  const canCheck = toCall === 0;
  const canCall = toCall > 0 && player.stack > 0;
  const callAmount = canCall ? Math.min(toCall, player.stack) : 0;
  const callIsAllIn = canCall && player.stack <= toCall;

  // Can bet when no live bet exists on this street
  const canBet = state.currentBet === 0 && player.stack > 0;
  const minBet = canBet ? Math.min(state.config.bigBlind, player.stack) : 0;
  const maxBet = canBet ? player.stack : 0;

  // Can raise when facing a bet, has chips beyond calling, AND raising wasn't closed by a short all-in
  const opponentCanRespond = state.players.some(p => p.seat !== player.seat && !p.folded && !p.allIn);
  const hasChipsBeyondCall = opponentCanRespond && state.currentBet > 0 && player.stack > toCall;
  const raiseBlockedByShortAllIn = hasChipsBeyondCall && !player.canRaiseThisStreet;
  const canRaise = hasChipsBeyondCall && player.canRaiseThisStreet;

  const rawMinRaiseTo = state.currentBet + state.lastFullRaiseSize;
  const minRaiseTo = canRaise ? Math.min(rawMinRaiseTo, maxTotalBet) : 0;
  const maxRaiseTo = canRaise ? maxTotalBet : 0;

  return {
    seat: player.seat,
    toCall,
    canFold,
    canCheck,
    canCall,
    callAmount,
    callIsAllIn,
    canBet,
    minBet,
    maxBet,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    raiseBlockedByShortAllIn,
  };
}

function cloneState(state: TableState): TableState {
  return {
    ...state,
    config: { ...state.config },
    board: [...state.board],
    players: state.players.map((p) => ({ ...p, holeCards: [p.holeCards[0], p.holeCards[1]] })),
    pots: state.pots.map((pot) => ({ ...pot, eligibleSeats: [...pot.eligibleSeats] })),
    actions: state.actions.map((a) => ({ ...a })),
  };
}

function dealBoardForStreet(state: TableState): void {
  const boardOffset = state.players.length * 2;
  if (state.street === 'flop' && state.board.length === 0) {
    state.board = [
      state.deck[boardOffset],
      state.deck[boardOffset + 1],
      state.deck[boardOffset + 2],
    ];
  } else if (state.street === 'turn' && state.board.length === 3) {
    state.board.push(state.deck[boardOffset + 3]);
  } else if (state.street === 'river' && state.board.length === 4) {
    state.board.push(state.deck[boardOffset + 4]);
  }
}

// Simulation house rule. Charge the matched main pot once, after a flop, before splitting.
export function tableFees(config: TableConfig,matchedMain:number){
 const rake=Math.min(Math.floor(matchedMain*(config.rakePct??0)/100),config.rakeCap??0);
 const tip=Math.min(config.tip??0,Math.max(0,matchedMain-rake-1));
 return {rake,tip};
}
function resolveFoldWin(state: TableState): TableState {
  const winner = state.players.find((p) => !p.folded);
  if (!winner) {
    throw new Error('Invariant violation: no non-folded player remaining');
  }
  const gross = state.players.reduce((s, p) => s + p.totalCommitted, 0);
  const [first,second]=state.players.map(p=>p.totalCommitted).sort((a,b)=>b-a);
  const fees=tableFees(state.config,state.board.length?gross-first+second:0);
  const potAmount=gross-fees.rake-fees.tip;
  winner.stack += potAmount;

  const payout: PotPayout = {
    potId: 'pot-0',
    potLabel: 'Main Pot',
    potAmount,
    eligibleSeats: [winner.seat],
    winnerSeats: [winner.seat],
    payouts: [{ seat: winner.seat, amount: potAmount }],
    isSplit: false,
  };

  state.pots = [{ id: 'pot-0', label: 'Main Pot', amount: potAmount, eligibleSeats: [winner.seat] }];
  state.pot = gross;
  state.actingSeat = null;
  state.isComplete = true;
  state.resolution = {
    endedBy: 'fold',fees,
    pots: [payout],
    showdownHands: [],
    summary: `${winner.name === 'You' ? 'You win' : `${winner.name} wins`} ${potAmount} chips because everyone else folded (no cards need to be shown).`,
  };
  assertChipConservation(state);
  return state;
}

function resolveShowdown(state: TableState): TableState {
  // Ensure full 5-card board is dealt
  const boardOffset = state.players.length * 2;
  if (state.board.length < 5) {
    state.board = [
      state.deck[boardOffset],
      state.deck[boardOffset + 1],
      state.deck[boardOffset + 2],
      state.deck[boardOffset + 3],
      state.deck[boardOffset + 4],
    ];
  }
  state.street = 'showdown';
  state.actingSeat = null;

  const pots = calculateSidePots(state.players);
  state.pots = pots;
  state.pot = pots.reduce((s, p) => s + p.amount, 0);

  const evalBySeat = new Map<number, EvaluatedHand>();
  const wonBySeat = new Map<number, number>();
  for (const p of state.players) {
    if (!p.folded) {
      evalBySeat.set(p.seat, evaluateBestFive([...p.holeCards, ...state.board]).best);
      wonBySeat.set(p.seat, 0);
    }
  }

  const potPayouts: PotPayout[] = [];
  const n = state.players.length;

  const fees=tableFees(state.config,pots[0].amount);
  for (const grossPot of pots) {
    const pot = grossPot===pots[0]?{...grossPot,amount:grossPot.amount-fees.rake-fees.tip}:grossPot;
    if (pot.eligibleSeats.length === 1) {
      const seat = pot.eligibleSeats[0];
      state.players[seat].stack += pot.amount;
      wonBySeat.set(seat, (wonBySeat.get(seat) ?? 0) + pot.amount);
      const best = evalBySeat.get(seat)!;
      potPayouts.push({
        potId: pot.id,
        potLabel: pot.label,
        potAmount: pot.amount,
        eligibleSeats: [...pot.eligibleSeats],
        winnerSeats: [seat],
        payouts: [{ seat, amount: pot.amount }],
        winningHandLabel: best.label,
        winningHandDescription: best.shortDescription,
        isSplit: false,
      });
      continue;
    }

    let maxScore = -1;
    let winners: number[] = [];
    for (const seat of pot.eligibleSeats) {
      const ev = evalBySeat.get(seat)!;
      if (ev.score > maxScore) {
        maxScore = ev.score;
        winners = [seat];
      } else if (ev.score === maxScore) {
        winners.push(seat);
      }
    }

    // Order winners clockwise from left of dealer button for odd-chip rule
    const orderedWinners = [...winners].sort((a, b) => {
      const distA = (a - state.buttonSeat - 1 + n * 2) % n;
      const distB = (b - state.buttonSeat - 1 + n * 2) % n;
      return distA - distB;
    });

    const baseShare = Math.floor(pot.amount / orderedWinners.length);
    let remainder = pot.amount % orderedWinners.length;
    const payouts: { seat: number; amount: number }[] = [];

    for (const seat of orderedWinners) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      const amt = baseShare + extra;
      state.players[seat].stack += amt;
      wonBySeat.set(seat, (wonBySeat.get(seat) ?? 0) + amt);
      payouts.push({ seat, amount: amt });
    }

    const sampleEval = evalBySeat.get(orderedWinners[0])!;
    potPayouts.push({
      potId: pot.id,
      potLabel: pot.label,
      potAmount: pot.amount,
      eligibleSeats: [...pot.eligibleSeats],
      winnerSeats: orderedWinners,
      payouts,
      winningHandLabel: sampleEval.label,
      winningHandDescription: sampleEval.shortDescription,
      isSplit: orderedWinners.length > 1,
    });
  }

  const showdownHands: ShowdownPlayerResult[] = state.players
    .filter((p) => !p.folded)
    .map((p) => ({
      seat: p.seat,
      playerName: p.name,
      holeCards: [p.holeCards[0], p.holeCards[1]],
      bestFive: evalBySeat.get(p.seat)!,
      totalWon: wonBySeat.get(p.seat) ?? 0,
    }));

  const mainPot = potPayouts[0];
  let summary: string;
  if (mainPot.isSplit) {
    const names = mainPot.winnerSeats.map((s) => state.players[s].name).join(' and ');
    summary = `Split pot! ${names} tie with ${mainPot.winningHandDescription} and split ${mainPot.potAmount} chips.`;
  } else {
    const w = state.players[mainPot.winnerSeats[0]];
    summary = `${w.name === 'You' ? 'You win' : `${w.name} wins`} ${mainPot.potAmount} chips with ${mainPot.winningHandDescription}.`;
  }
  if (potPayouts.length > 1) {
    summary += ` (${potPayouts.length} pots awarded including side pots.)`;
  }

  state.isComplete = true;
  state.resolution = {
    endedBy: 'showdown',fees,
    pots: potPayouts,
    showdownHands,
    summary,
  };
  assertChipConservation(state);
  return state;
}

function runOutToShowdown(state: TableState): TableState {
  const order: Exclude<Street, 'showdown'>[] = ['preflop', 'flop', 'turn', 'river'];
  let idx = order.indexOf(state.street as Exclude<Street, 'showdown'>);
  while (idx >= 0 && idx < order.length - 1) {
    idx += 1;
    state.street = order[idx];
    dealBoardForStreet(state);
  }
  return resolveShowdown(state);
}

function advanceStreetOrShowdown(state: TableState): TableState {
  for (const p of state.players) {
    p.streetBet = 0;
    p.hasActedThisStreet = false;
    p.canRaiseThisStreet = true;
  }
  state.currentBet = 0;
  state.lastFullBetLevel = 0;
  state.lastFullRaiseSize = state.config.bigBlind;

  if (state.street === 'river') {
    return resolveShowdown(state);
  }

  const nextStreetMap: Record<Exclude<Street, 'river' | 'showdown'>, Exclude<Street, 'showdown'>> = {
    preflop: 'flop',
    flop: 'turn',
    turn: 'river',
  };
  state.street = nextStreetMap[state.street as Exclude<Street, 'river' | 'showdown'>];
  dealBoardForStreet(state);

  const liveNotAllIn = state.players.filter((p) => !p.folded && !p.allIn);
  if (liveNotAllIn.length <= 1) {
    return runOutToShowdown(state);
  }

  state.actingSeat = findFirstPostflopSeat(state.players, state.buttonSeat);
  return state;
}

export function assertChipConservation(state: TableState): void {
  const stacksSum = state.players.reduce((s, p) => s + p.stack, 0);
  const committedSum = state.players.reduce((s, p) => s + p.totalCommitted, 0);
  if (state.isComplete) {
    if (stacksSum+(state.resolution?.fees?.rake??0)+(state.resolution?.fees?.tip??0) !== state.totalInitialChips) {
      throw new Error(
        `Chip conservation failed at hand end: stacks=${stacksSum} expected=${state.totalInitialChips}`,
      );
    }
  } else {
    if (stacksSum + committedSum !== state.totalInitialChips) {
      throw new Error(
        `Chip conservation failed mid-hand: stacks(${stacksSum}) + committed(${committedSum}) != ${state.totalInitialChips}`,
      );
    }
    if (committedSum !== state.pot) {
      throw new Error(`Pot mismatch: pot=${state.pot} committed=${committedSum}`);
    }
  }
}

export function applyAction(prevState: TableState, input: PlayerActionInput): TableState {
  return applyStep(prevState, input);
}

function applyStep(prevState: TableState, input: PlayerActionInput, recorded?: ActionRecord): TableState {
  if (prevState.isComplete || prevState.actingSeat === null) {
    throw new Error('Cannot apply action to a completed hand');
  }
  const legal = getLegalActions(prevState);
  if (!legal) {
    throw new Error('No legal actions available');
  }

  const state = cloneState(prevState);
  const player = state.players[state.actingSeat!];
  // Some older histories contain a raise against an already all-in opponent
  // or a raise after cumulative short bets. Only replay an exact recorded amount.
  if (recorded?.type === 'raise' && !legal.canRaise && recorded.seat === player.seat &&
      recorded.street === state.street && recorded.potBefore === state.pot &&
      recorded.totalBet === player.streetBet + recorded.addedAmount &&
      recorded.totalBet > state.currentBet && recorded.addedAmount <= player.stack) {
    legal.canRaise = true;
    legal.minRaiseTo = legal.maxRaiseTo = recorded.totalBet;
  }
  const potBefore = state.pot;
  let addedAmount = 0;

  switch (input.type) {
    case 'fold': {
      if (!legal.canFold) throw new Error('Illegal action: cannot fold when check is available');
      player.folded = true;
      player.hasActedThisStreet = true;
      break;
    }
    case 'check': {
      if (!legal.canCheck) throw new Error('Illegal action: cannot check when facing a bet');
      player.hasActedThisStreet = true;
      break;
    }
    case 'call': {
      if (!legal.canCall) throw new Error('Illegal action: cannot call when no bet is faced');
      addedAmount = legal.callAmount;
      player.stack -= addedAmount;
      player.streetBet += addedAmount;
      player.totalCommitted += addedAmount;
      if (player.stack === 0) player.allIn = true;
      player.hasActedThisStreet = true;
      break;
    }
    case 'bet': {
      if (!legal.canBet) throw new Error('Illegal action: cannot bet when a bet already exists');
      const betAmount = input.amount ?? legal.minBet;
      if (!Number.isSafeInteger(betAmount)) throw new Error("Illegal bet amount: use whole chips");
      if (betAmount < legal.minBet || betAmount > legal.maxBet) {
        throw new Error(
          `Illegal bet amount ${betAmount}: must be between ${legal.minBet} and ${legal.maxBet}`,
        );
      }
      addedAmount = betAmount;
      player.stack -= addedAmount;
      player.streetBet += addedAmount;
      player.totalCommitted += addedAmount;
      if (player.stack === 0) player.allIn = true;
      player.hasActedThisStreet = true;

      state.currentBet = player.streetBet;
      const isFullBet = player.streetBet >= state.config.bigBlind;
      if (isFullBet) {
        state.lastFullBetLevel = player.streetBet;
        state.lastFullRaiseSize = player.streetBet;
      }
      for (const other of state.players) {
        if (other.seat === player.seat || other.folded || other.allIn) continue;
        if (isFullBet) {
          other.hasActedThisStreet = false;
          other.canRaiseThisStreet = true;
        } else {
          // Short all-in bet smaller than big blind
          if (other.hasActedThisStreet) {
            other.canRaiseThisStreet = false;
          }
          other.hasActedThisStreet = false;
        }
      }
      break;
    }
    case 'raise': {
      if (!legal.canRaise) {
        throw new Error(
          legal.raiseBlockedByShortAllIn
            ? 'Illegal action: raising is closed because the previous short all-in was not a full raise'
            : 'Illegal action: cannot raise in this spot',
        );
      }
      const raiseTo = input.amount ?? legal.minRaiseTo;
      if (!Number.isSafeInteger(raiseTo)) throw new Error("Illegal raise-to amount: use whole chips");
      if (raiseTo < legal.minRaiseTo || raiseTo > legal.maxRaiseTo) {
        throw new Error(
          `Illegal raise-to amount ${raiseTo}: must be between ${legal.minRaiseTo} and ${legal.maxRaiseTo}`,
        );
      }
      addedAmount = raiseTo - player.streetBet;
      const previousBet = state.currentBet;
      player.stack -= addedAmount;
      player.streetBet = raiseTo;
      player.totalCommitted += addedAmount;
      if (player.stack === 0) player.allIn = true;
      player.hasActedThisStreet = true;

      state.currentBet = raiseTo;
      const increment = raiseTo - previousBet;
      // Several short all-ins can reopen betting for one caller and not another.
      // Only a single full raise changes the minimum increment.
      if (increment >= state.lastFullRaiseSize) {
        state.lastFullRaiseSize = increment;
        state.lastFullBetLevel = raiseTo;
      }
      for (const other of state.players) {
        if (other.seat === player.seat || other.folded || other.allIn) continue;
        const unacted = !other.hasActedThisStreet && other.canRaiseThisStreet;
        other.canRaiseThisStreet = unacted || raiseTo - other.streetBet >= state.lastFullRaiseSize;
        other.hasActedThisStreet = false;
      }
      break;
    }
    default:
      throw new Error(`Unsupported action type: ${String(input.type)}`);
  }

  state.pot = state.players.reduce((s, p) => s + p.totalCommitted, 0);
  state.pots = calculateSidePots(state.players);

  const actionRec: ActionRecord = {
    index: state.actions.length,
    street: state.street as Exclude<Street, 'showdown'>,
    seat: player.seat,
    playerName: player.name,
    type: input.type,
    addedAmount,
    totalBet: player.streetBet,
    potBefore,
    potAfter: state.pot,
    isAllIn: player.allIn && addedAmount > 0,
    usedHint: input.usedHint,
    markedForReview: input.markedForReview,
    note: input.note,
  };
  state.actions.push(actionRec);

  // Check if everyone else folded
  const livePlayers = state.players.filter((p) => !p.folded);
  if (livePlayers.length === 1) {
    return resolveFoldWin(state);
  }

  const able = livePlayers.filter(p => !p.allIn);
  if (able.length === 1) {
    // Once the field folds to a short blind, there is no side pot left to contest.
    state.currentBet = Math.max(...livePlayers.map(p => p.streetBet));
    if (able[0].streetBet >= state.currentBet) return runOutToShowdown(state);
  }

  // Check if another player still needs to act on this street
  const nextSeat = findNextActingSeat(state.players, player.seat, state.currentBet);
  if (nextSeat !== null) {
    state.actingSeat = nextSeat;
    assertChipConservation(state);
    return state;
  }

  // Street is complete
  return advanceStreetOrShowdown(state);
}

/** Reconstruct exact TableState after applying the first `stepCount` actions of a HandRecord */
export function replayHandToStep(record: HandRecord, stepCount: number): TableState {
  let state = createHand({
    handId: record.handId,
    seed: record.seed,
    config: record.config,
    buttonSeat: record.buttonSeat,
    players: record.initialPlayers,
    customDeckIds: record.customDeckIds,
  });

  const clamped = Math.max(0, Math.min(stepCount, record.actions.length));
  for (let i = 0; i < clamped; i++) {
    const a = record.actions[i];
    state = applyStep(state, {
      type: a.type,
      amount: a.type === 'bet' || a.type === 'raise' ? a.totalBet : undefined,
      usedHint: a.usedHint,
      markedForReview: a.markedForReview,
      note: a.note,
    }, a);
  }
  return state;
}

/** Build a fog-of-war ReplayView at any step, keeping hidden opponent cards and future board cards concealed */
export function getReplayView(
  record: HandRecord,
  stepCount: number,
  heroSeat: number,
  revealHidden = false,
): ReplayView {
  const clamped = Math.max(0, Math.min(stepCount, record.actions.length));
  const state = replayHandToStep(record, clamped);
  const isShowdown = state.isComplete && state.resolution?.endedBy === 'showdown';

  return {
    stepIndex: clamped,
    totalSteps: record.actions.length,
    street: state.street,
    board: [...state.board],
    pot: state.pot,
    pots: state.pots,
    actingSeat: state.actingSeat,
    lastAction: clamped > 0 ? record.actions[clamped - 1] : null,
    nextAction: clamped < record.actions.length ? record.actions[clamped] : null,
    players: state.players.map((p) => {
      const canSee =
        revealHidden || p.seat === heroSeat || (isShowdown && !p.folded);
      return {
        seat: p.seat,
        id: p.id,
        name: p.name,
        isHuman: p.isHuman,
        archetype: p.archetype,
        positionLabel: p.positionLabel,
        stack: p.stack,
        streetBet: p.streetBet,
        totalCommitted: p.totalCommitted,
        folded: p.folded,
        allIn: p.allIn,
        visibleHoleCards: canSee ? [p.holeCards[0], p.holeCards[1]] : null,
      };
    }),
    isComplete: state.isComplete,
    resolution: state.resolution,
    legalActionsAtStep: getLegalActions(state),
  };
}

/** Extract a HandRecord snapshot from a live TableState */
export function toHandRecord(
  state: TableState,
  meta: {
    mode: HandRecord['mode'];
    heroSeat: number;
    createdAt: string;
    completedAt?: string;
    customDeckIds?: string[];
    parentHandId?: string;
    branchFromActionIndex?: number;
    notes?: string;
  },
): HandRecord {
  return {
    handId: state.handId,
    seed: state.seed,
    mode: meta.mode,
    config: { ...state.config },
    buttonSeat: state.buttonSeat,
    initialPlayers: state.players.map((p) => ({
      seat: p.seat,
      id: p.id,
      name: p.name,
      isHuman: p.isHuman,
      archetype: p.archetype,
      stack: p.initialStack,
    })),
    actions: state.actions.map((a) => ({ ...a })),
    customDeckIds: meta.customDeckIds,
    parentHandId: meta.parentHandId,
    branchFromActionIndex: meta.branchFromActionIndex,
    createdAt: meta.createdAt,
    completedAt: meta.completedAt,
    heroSeat: meta.heroSeat,
    notes: meta.notes,
  };
}
