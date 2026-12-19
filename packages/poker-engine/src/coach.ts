import { Card, formatCard } from './cards.js';
import {
  DrawAnalysis,
  EvaluatedHand,
  analyzeDraws,
  describeCurrentHolding,
  evaluateBestFive,
} from './evaluator.js';
import {
  ActionType,
  HandRecord,
  LegalActions,
  TableState,
  getLegalActions,tableFees,calculateSidePots,
  replayHandToStep,
} from './table.js';

export interface PotOddsMath {
  fees?:number;
  potBeforeBet: number;
  betSize: number;
  potAfterBet: number;
  callCost: number;
  finalPot: number;
  /** Required equity percentage (0..100) to break even */
  requiredEquityPct: number;
  /** Ratio string like "4 to 1" */
  oddsRatioText: string;
  explanation: string;
}

export function calculatePotOdds(potBeforeBet: number, betSize: number): PotOddsMath {
  const safePotBefore = Math.max(0, potBeforeBet);
  const safeBet = Math.max(0, betSize);
  const potAfterBet = safePotBefore + safeBet;
  const callCost = safeBet;
  const finalPot = potAfterBet + callCost;
  const requiredEquityPct =
    finalPot > 0 ? Math.round((callCost / finalPot) * 1000) / 10 : 0;
  const ratioVal = callCost > 0 ? Math.round((potAfterBet / callCost) * 10) / 10 : 0;
  const oddsRatioText = callCost > 0 ? `${ratioVal} to 1` : 'Free (0 cost)';

  const explanation =
    callCost === 0
      ? `There is no bet to call, so staying in costs 0 chips.`
      : `The pot was ${safePotBefore}, and the bet of ${safeBet} brings the middle to ${potAfterBet} chips. Calling costs ${callCost} to compete for a final pot of ${finalPot}. Dividing ${callCost} ÷ ${finalPot} gives ${requiredEquityPct}% — assuming no rake and no further betting, you need to win at least ${requiredEquityPct}% of the time to break even.`;

  return {
    potBeforeBet: safePotBefore,
    betSize: safeBet,
    potAfterBet,
    callCost,
    finalPot,
    requiredEquityPct,
    oddsRatioText,
    explanation,
  };
}

export interface ExpectedValueMath {
  callCost: number;
  potAfterBet: number;
  winProbPct: number;
  ev: number;
  isProfitable: boolean;
  explanation: string;
}

export function calculateCallEv(
  potAfterBet: number,
  callCost: number,
  winProbPct: number,
): ExpectedValueMath {
  const p = Math.max(0, Math.min(100, winProbPct)) / 100;
  const winAmount = potAfterBet; // net profit when you win your call
  const loseAmount = callCost;
  const ev = Math.round((p * winAmount - (1 - p) * loseAmount) * 100) / 100;
  return {
    callCost,
    potAfterBet,
    winProbPct,
    ev,
    isProfitable: ev >= 0,
    explanation: `When you win (${winProbPct}% of the time) you gain the ${potAfterBet} chips already in the middle; when you lose (${Math.round((1 - p) * 1000) / 10}% of the time) you lose your ${callCost}-chip call. Expected value = (${p.toFixed(2)} × ${potAfterBet}) − (${(1 - p).toFixed(2)} × ${callCost}) = ${ev >= 0 ? '+' : ''}${ev} chips.`,
  };
}

export interface ActionButtonGuide {
  type: ActionType;
  primaryLabel: string;
  consequenceLabel: string;
  hotkey: string;
}

export interface RaisePreview {
  newTotalBet: number;
  extraChipsFromStack: number;
  remainingStackAfter: number;
  nextPlayerMustCall: number;
  resultingPot: number;
}

export interface BeginnerHud {
  /** Q1: What do I hold right now? */
  holdingHeadline: string;
  holdingDetail: string;
  evaluatedBestFive: EvaluatedHand | null;
  draws: DrawAnalysis | null;
  /** Q2: Whose turn is it? */
  whoseTurnLabel: string;
  isHeroTurn: boolean;
  /** Q3: How many chips would it cost me to stay in? */
  costToStayIn: number;
  costSummary: string;
  /** Q4: What happens if I press each available button? */
  actionButtons: ActionButtonGuide[];
  legalActions: LegalActions | null;
  streetPlainName: string;
  streetPokerName: string;
  potOddsWhenFacingBet: PotOddsMath | null;
}

type RaiseContext = {
  pot: number;
  players: Pick<TableState['players'][number], 'streetBet' | 'stack' | 'folded' | 'allIn'>[];
};

export function getRaisePreview(state: RaiseContext, seat: number, targetTotalBet: number): RaisePreview {
  const player = state.players[seat];
  const extraChipsFromStack = Math.max(0, targetTotalBet - player.streetBet);
  const remainingStackAfter = Math.max(0, player.stack - extraChipsFromStack);
  // Skip folded and all-in seats. A short stack can only call its remaining chips.
  const next = [...state.players.slice(seat + 1), ...state.players.slice(0,seat)].find(p=>!p.folded&&!p.allIn);
  const nextPlayerMustCall = next ? Math.min(next.stack, Math.max(0, targetTotalBet-next.streetBet)) : 0;
  return {
    newTotalBet: targetTotalBet,
    extraChipsFromStack,
    remainingStackAfter,
    nextPlayerMustCall,
    resultingPot: state.pot + extraChipsFromStack,
  };
}

const STREET_LABELS: Record<string, { plain: string; poker: string }> = {
  preflop: { plain: 'Before any shared cards', poker: 'Preflop' },
  flop: { plain: 'First 3 shared cards', poker: 'Flop' },
  turn: { plain: '4th shared card', poker: 'Turn' },
  river: { plain: '5th & final shared card', poker: 'River' },
  showdown: { plain: 'Cards revealed & winner decided', poker: 'Showdown' },
};

export function getBeginnerHud(state: TableState, heroSeat: number): BeginnerHud {
  const hero = state.players[heroSeat];
  const holding = describeCurrentHolding(hero.holeCards, state.board);
  const draws = state.board.length >= 3 && state.board.length <= 4 ? analyzeDraws(hero.holeCards, state.board) : null;
  const isHeroTurn = !state.isComplete && state.actingSeat === heroSeat;
  const actingPlayer = state.actingSeat !== null ? state.players[state.actingSeat] : null;
  const whoseTurnLabel = state.isComplete
    ? 'Hand complete'
    : isHeroTurn
      ? 'Your turn to act'
      : `${actingPlayer?.name ?? 'Opponent'}'s turn (${actingPlayer?.positionLabel ?? ''})`;

  const legal = isHeroTurn ? getLegalActions(state) : null;
  const toCall = legal ? legal.callAmount : Math.max(0, state.currentBet - hero.streetBet);
  const costSummary = state.isComplete
    ? 'This hand is finished.'
    : hero.folded
      ? 'You folded this hand.'
      : toCall === 0
        ? '0 chips — you can check for free.'
        : `${toCall} chip${toCall === 1 ? '' : 's'} to call and stay in the hand.`;

  const actionButtons: ActionButtonGuide[] = [];
  if (legal) {
    if (legal.canFold) {
      actionButtons.push({
        type: 'fold',
        primaryLabel: 'Fold',
        consequenceLabel: 'Fold · give up this pot',
        hotkey: 'F',
      });
    }
    if (legal.canCheck) {
      actionButtons.push({
        type: 'check',
        primaryLabel: 'Check',
        consequenceLabel: 'Check · stay in for 0 chips',
        hotkey: 'C',
      });
    }
    if (legal.canCall) {
      actionButtons.push({
        type: 'call',
        primaryLabel: legal.callIsAllIn ? `Call All-In (${legal.callAmount})` : `Call ${legal.callAmount}`,
        consequenceLabel: legal.callIsAllIn
          ? `Call ${legal.callAmount} · put in all remaining chips`
          : `Call ${legal.callAmount} · add ${legal.callAmount} chip${legal.callAmount === 1 ? '' : 's'}`,
        hotkey: 'C',
      });
    }
    if (legal.canBet) {
      actionButtons.push({
        type: 'bet',
        primaryLabel: `Bet ${legal.minBet}+`,
        consequenceLabel: `Bet · put chips in first (min ${legal.minBet})`,
        hotkey: 'R',
      });
    }
    if (legal.canRaise) {
      actionButtons.push({
        type: 'raise',
        primaryLabel: `Raise to ${legal.minRaiseTo}+`,
        consequenceLabel: `Raise · increase the bet (min total ${legal.minRaiseTo})`,
        hotkey: 'R',
      });
    }
  }

  let potOddsWhenFacingBet: PotOddsMath | null = null;
  if (legal && legal.toCall > 0) {
    // A short caller cannot win excess commitments above their own all-in cap.
    const cap = hero.totalCommitted + legal.callAmount;
    const eligible = state.players.reduce((sum,p) => sum + Math.min(cap, p.totalCommitted), 0);
    const odds = calculatePotOdds(Math.max(0, eligible - legal.callAmount), legal.callAmount);
    // For this price assume no new money. A live player who owes chips must fold
    // under that assumption. Only an actual short all-in creates a separate main pot.
    const after=state.players.map(p=>p.seat===heroSeat?{...p,totalCommitted:cap}:
       !p.allIn&&p.streetBet<state.currentBet?{...p,folded:true}:p);
    const fees=tableFees(state.config,calculateSidePots(after)[0]?.amount??0);
    const drop=fees.rake+fees.tip;
    if(drop){
      odds.fees=drop;
      odds.finalPot-=drop;
      odds.requiredEquityPct=Math.round(1000*legal.callAmount/odds.finalPot)/10;
      odds.oddsRatioText=`${Math.round(10*(odds.finalPot-legal.callAmount)/legal.callAmount)/10} to 1`;
    }
    potOddsWhenFacingBet = {...odds, explanation:
      `Call ${legal.callAmount} for a share of ${odds.finalPot} chips (${eligible} eligible now + your call${drop?` less ${drop} in table costs`:""}). ${legal.callAmount} ÷ ${odds.finalPot} = ${odds.requiredEquityPct}% break-even equity if betting ends here.`};
  }

  const stInfo = STREET_LABELS[state.street] ?? STREET_LABELS.preflop;

  return {
    holdingHeadline: holding.headline,
    holdingDetail: holding.detail,
    evaluatedBestFive: holding.evaluated,
    draws,
    whoseTurnLabel,
    isHeroTurn,
    costToStayIn: toCall,
    costSummary,
    actionButtons,
    legalActions: legal,
    streetPlainName: stInfo.plain,
    streetPokerName: stInfo.poker,
    potOddsWhenFacingBet,
  };
}

export interface ProgressiveHints {
  /** Level 1: Direct attention to something concrete on the table */
  tier1Attention: string;
  /** Level 2: Explain the key concept or math in this spot */
  tier2Reasoning: string;
  /** Level 3: Suggested action with explicit assumptions */
  tier3Recommendation: {
    suggestedAction: ActionType;
    suggestedAmount?: number;
    headline: string;
    reasoning: string;
    assumptions: string;
  };
}

/** Generate 3-tier progressive hints using ONLY hero's private cards + public table info */
export function getProgressiveHints(state: TableState, heroSeat: number): ProgressiveHints | null {
  const legal = getLegalActions(state);
  if (!legal || legal.seat !== heroSeat) return null;

  const hero = state.players[heroSeat];
  const hud = getBeginnerHud(state, heroSeat);
  const draws = hud.draws;

  // Preflop hints
  if (state.street === 'preflop') {
    const [c1, c2] = hero.holeCards;
    const isPair = c1.rank === c2.rank;
    const highRank = Math.max(c1.rank, c2.rank);
    const lowRank = Math.min(c1.rank, c2.rank);
    const suited = c1.suit === c2.suit;

    const tier1 = `Look at your two private cards (${formatCard(c1)} ${formatCard(c2)}), your seat (${hero.positionLabel}), and the ${legal.toCall === 0 ? 'free check available' : `${legal.callAmount}-chip cost to call`}.`;
    const tier2 = isPair
      ? `You already start with a made pocket pair! Pairs are strong starting hands because they beat any unpaired hand right away.`
      : highRank >= 12 && lowRank >= 10
        ? `Two high cards (${formatCard(c1)} and ${formatCard(c2)}) can make strong top pairs and high straights.${suited ? ' Being the same suit also gives you flush potential.' : ''}`
        : `Your cards are not paired yet. Notice how many chips it costs (${legal.callAmount}) compared to the pot (${state.pot}).`;

    let suggestedAction: ActionType = 'check';
    let suggestedAmount: number | undefined;
    let headline = '';
    let reasoning = '';

    if (legal.canCheck) {
      if ((isPair && highRank >= 9) || (highRank === 14 && lowRank >= 11)) {
        if (legal.canRaise) {
          suggestedAction = 'raise';
          suggestedAmount = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, state.config.bigBlind * 3));
          headline = `Raise to ${suggestedAmount}`;
          reasoning = 'You hold a strong starting hand. Raising builds the pot when you are likely ahead.';
        } else {
          suggestedAction = 'check';
          headline = 'Check';
          reasoning = 'See the flop for free.';
        }
      } else {
        suggestedAction = 'check';
        headline = 'Check · stay in for 0 chips';
        reasoning = 'Checking is free and lets you see the first three shared cards without risking more chips.';
      }
    } else {
      const strong = (isPair && highRank >= 8) || (highRank === 14 && lowRank >= 10) || (highRank === 13 && lowRank >= 11);
      const playable = isPair || (highRank >= 11 && lowRank >= 8) || (suited && highRank - lowRank <= 2);
      if (strong && legal.canRaise && state.currentBet <= state.config.bigBlind) {
        suggestedAction = 'raise';
        suggestedAmount = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, state.config.bigBlind * 3));
        headline = `Raise to ${suggestedAmount}`;
        reasoning = 'You have a strong starting hand — raising puts more chips in while you have an advantage.';
      } else if (strong || playable) {
        suggestedAction = 'call';
        headline = `Call ${legal.callAmount}`;
        reasoning = `Your hand has good potential and calling ${legal.callAmount} into a ${state.pot}-chip pot is a reasonable price to see the flop.`;
      } else {
        suggestedAction = 'fold';
        headline = 'Fold';
        reasoning = `Your cards are disconnected and weak against a raise. Saving ${legal.callAmount} chips for a better spot is disciplined poker.`;
      }
    }

    return {
      tier1Attention: tier1,
      tier2Reasoning: tier2,
      tier3Recommendation: {
        suggestedAction,
        suggestedAmount,
        headline,
        reasoning,
        assumptions:
          'Assumes an opponent playing a typical mix of hands. Against a very loose or very tight opponent, calling vs raising thresholds can shift.',
      },
    };
  }

  // Postflop hints
  const best = evaluateBestFive([...hero.holeCards, ...state.board]).best;
  const maxBoardRank = Math.max(...state.board.map((c) => c.rank));
  const playsBoard = state.board.length === 5 && best.score === evaluateBestFive(state.board).best.score;
  const personalPair = hero.holeCards.some(c=>c.rank===best.tiebreakers[0]);
  const strongMade =
    !playsBoard && (best.categoryRank >= 2 ||
    (best.category === 'one_pair' && personalPair && best.tiebreakers[0] >= maxBoardRank));
  const mediumMade = best.category === 'one_pair' && personalPair;
  const strongDraw = Boolean(draws && (draws.hasFlushDraw || draws.hasOpenEndedStraightDraw));

  const tier1 =
    legal.toCall > 0
      ? `You owe ${legal.callAmount} chips. The pot you can contest is ${hud.potOddsWhenFacingBet?.potAfterBet} before your call. What hands beat ${best.shortDescription}?`
      : `You can check with ${state.pot} chips in the middle. Look at your best 5-card hand (${best.label})${draws && draws.summary.length > 0 ? ` plus your ${draws.summary.join(' & ')}` : ''}.`;

  let tier2: string;
  if (legal.toCall > 0 && hud.potOddsWhenFacingBet) {
    tier2 = `${hud.potOddsWhenFacingBet.explanation}${
      draws && draws.combinedDrawOuts.length > 0
        ? ` You have ${draws.combinedDrawOuts.length} drawing outs (~${draws.nextCardHitPct}% on the next card).`
        : ''
    }`;
  } else if (strongMade) {
    tier2 = `You hold a strong made hand (${best.shortDescription}). Betting lets worse hands call you so you can win a larger pot (a value bet).`;
  } else if (strongDraw) {
    tier2 = `You don't have a strong made hand yet, but you have ${draws!.combinedDrawOuts.length} outs to complete a big hand (${draws!.summary.join(', ')}).`;
  } else {
    tier2 = `Your current hand is ${best.shortDescription}. With a modest or unmade hand, keeping the pot small by checking is often safest.`;
  }

  let suggestedAction: ActionType = 'check';
  let suggestedAmount: number | undefined;
  let headline = '';
  let reasoning = '';

  if (legal.canCheck) {
    if (strongMade && legal.canBet) {
      suggestedAction = 'bet';
      suggestedAmount = Math.max(legal.minBet, Math.min(legal.maxBet, Math.round(state.pot * 0.6)));
      headline = `Bet ${suggestedAmount} (for value)`;
      reasoning = `Your ${best.shortDescription} is strong on this board. Which weaker hands might pay ${suggestedAmount} chips?`;
    } else if (strongDraw && legal.canBet && state.street !== 'river') {
      suggestedAction = 'bet';
      suggestedAmount = Math.max(legal.minBet, Math.min(legal.maxBet, Math.round(state.pot * 0.5)));
      headline = `Check (safe) or Bet ${suggestedAmount} (semi-bluff)`;
      reasoning = `Checking risks no chips now. You might get a free card to hit your ${draws!.combinedDrawOuts.length} outs; betting is also reasonable as a semi-bluff if your opponent might fold.`;
    } else {
      suggestedAction = 'check';
      headline = 'Check · stay in for 0 chips';
      reasoning = 'Checking adds no chips. If anyone acts behind you, they can still bet.';
    }
  } else {
    const reqPct = hud.potOddsWhenFacingBet?.requiredEquityPct ?? 50;
    const locked = legal.callIsAllIn || !state.players.some(p=>p.seat!==heroSeat&&!p.folded&&!p.allIn);
    const hit = draws && state.street==='flop' && locked ? draws.byRiverHitPct : draws?.nextCardHitPct;
    if (playsBoard && best.category==='straight_flush' && best.tiebreakers[0]===14) {
      suggestedAction='call';
      headline=`Call ${legal.callAmount} to split`;
      reasoning='The board is a royal flush. Everyone still in plays the same five cards.';
    } else if (strongMade) {
      if (best.categoryRank >= 2 && legal.canRaise) {
        suggestedAction = 'raise';
        suggestedAmount = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, state.currentBet * 2 + Math.round(state.pot * 0.4)));
        headline = `Raise to ${suggestedAmount} (or Call ${legal.callAmount})`;
        reasoning = `Your ${best.shortDescription} is very strong. Raising builds the pot against weaker hands; calling is also solid to keep bluffs in.`;
      } else {
        suggestedAction = 'call';
        headline = `Call ${legal.callAmount}`;
        reasoning = `Your ${best.shortDescription} is strong enough to continue against this bet.`;
      }
    } else if (strongDraw && draws && hit !== undefined && hit >= reqPct) {
      suggestedAction = 'call';
      headline = `Call ${legal.callAmount}`;
      reasoning = `${hit}% ${locked && state.street==='flop'?'by the river':'on the next card'} versus a ${reqPct}% price. This assumes clean outs. A hit can still lose.`;
    } else if (mediumMade && reqPct <= 28) {
      suggestedAction = 'call';
      headline = `Call ${legal.callAmount}`;
      reasoning = `You need ${reqPct}% equity. A call with ${best.shortDescription} assumes enough bluffs or weaker bets. Reconsider against a tight bettor.`;
    } else {
      suggestedAction = 'fold';
      headline = 'Fold';
      reasoning = `Calling ${legal.callAmount} requires ${reqPct}% equity. Fold if ${best.shortDescription} cannot win that share against the hands likely to bet.`;
    }
  }

  return {
    tier1Attention: tier1,
    tier2Reasoning: tier2,
    tier3Recommendation: {
      suggestedAction,
      suggestedAmount,
      headline,
      reasoning,
      assumptions:
        'Strategic judgment: this assumes your opponent bets mainly with better hands and some draws/bluffs. Against an opponent who bluffs constantly, calling lighter improves; against a player who only bets monsters, folding medium pairs saves chips.',
    },
  };
}

export interface DecisionReviewAnalysis {
  actionIndex: number;
  street: string;
  actionTaken: string;
  /** Definite, mathematically verifiable facts at the moment of the decision */
  objectiveFacts: string[];
  /** Assumptions-dependent strategic perspective */
  strategicJudgment: string;
  /** Reminder separating process from outcome */
  resultIndependenceNote: string;
}

/** Review any saved decision strictly using information available at that decision point */
export function analyzeDecisionForReview(
  record: HandRecord,
  actionIndex: number,
  heroSeat: number,
): DecisionReviewAnalysis | null {
  const action = record.actions[actionIndex];
  if (!action) return null;
  const stateBefore = replayHandToStep(record, actionIndex);
  const hero = stateBefore.players[heroSeat];
  const hud = getBeginnerHud(stateBefore, heroSeat);
  const hints = action.seat === heroSeat ? getProgressiveHints(stateBefore, heroSeat) : null;

  const objectiveFacts: string[] = [
    `Street: ${hud.streetPokerName} (${hud.streetPlainName}).`,
    `At this moment you held: ${hud.holdingHeadline} — ${hud.holdingDetail}`,
    `Pot before this action: ${action.potBefore} chips.`,
  ];

  if (hud.potOddsWhenFacingBet && action.seat === heroSeat) {
    objectiveFacts.push(
      `Facing a ${hud.potOddsWhenFacingBet.callCost}-chip call into ${hud.potOddsWhenFacingBet.potAfterBet} chips: mathematically you needed ${hud.potOddsWhenFacingBet.requiredEquityPct}% equity to break even (pot odds ${hud.potOddsWhenFacingBet.oddsRatioText}).`,
    );
  }
  if (hud.draws && hud.draws.combinedDrawOuts.length > 0 && action.seat === heroSeat) {
    objectiveFacts.push(
      `Visible drawing outs: ${hud.draws.combinedDrawOuts.length} (${hud.draws.summary.join('; ')}) — ${hud.draws.nextCardHitPct}% on the next card.`,
    );
  }

  const actionLabel =
    action.type === 'bet' || action.type === 'raise'
      ? `${action.type} to ${action.totalBet} (added ${action.addedAmount})`
      : action.type === 'call'
        ? `call ${action.addedAmount}`
        : action.type;

  const strategicJudgment = hints
    ? `Suggested baseline line: ${hints.tier3Recommendation.headline}. ${hints.tier3Recommendation.reasoning} ${hints.tier3Recommendation.assumptions}`
    : `This was ${action.playerName}'s action (${actionLabel}). Consider what range of hands makes sense for that sizing and position.`;

  return {
    actionIndex,
    street: hud.streetPokerName,
    actionTaken: `${action.playerName}: ${actionLabel}`,
    objectiveFacts,
    strategicJudgment,
    resultIndependenceNote:
      'Judge decisions by the information available at the time — not by what card came next or whether you won the pot. A mathematically sound call can still lose, and a risky play can get lucky.',
  };
}
