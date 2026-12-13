import { Card, Suit, formatCard } from './cards.js';
import { analyzeDraws, evaluateBestFive } from './evaluator.js';
import { ActionType, Street } from './table.js';

export type BoardTextureType = 'none' | 'dry' | 'wet' | 'paired' | 'monotone';

export interface BoardTextureSummary {
  type: BoardTextureType;
  label: string;
  explanation: string;
}

export interface StreetThinkingGuide {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  /** Ultra-compact 1-line cue shown right above the action buttons in Guided mode */
  shortCue: string;
  /** Headline for the Guided Pause card & Coach header */
  headline: string;
  /** Plain-English "what just changed on the board" */
  whatChanged: string;
  /** How you should think on THIS street */
  howToThink: string;
  /** Core Game Theory concept active right now */
  gameTheoryConcept: string;
  gameTheoryDetail: string;
  /** Explicit answer to "When should I be thinking about probabilities?" */
  probabilityRole: 'not_draw_math' | 'draw_and_outs' | 'exact_one_card' | 'range_bluff_catch';
  probabilityBadge: string;
  probabilityGuidance: string;
  /** Concrete Fold / Call / Raise thinking lens for this exact spot */
  actionLens: string;
  boardTexture: BoardTextureSummary;
}

export interface PreflopHandTier {
  tier: 'premium' | 'strong' | 'playable' | 'marginal';
  label: string;
  guidance: string;
}

export function classifyPreflopTier(holeCards: [Card, Card]): PreflopHandTier {
  const [a, b] = holeCards;
  const hi = Math.max(a.rank, b.rank);
  const lo = Math.min(a.rank, b.rank);
  const pair = a.rank === b.rank;
  const suited = a.suit === b.suit;

  if ((pair && hi >= 11) || (hi === 14 && lo >= 13)) {
    return {
      tier: 'premium',
      label: 'Premium Starting Hand (Top ~5%)',
      guidance: 'Almost always RAISE for value and initiative — build the pot while you are ahead.',
    };
  }
  if ((pair && hi >= 8) || (hi === 14 && lo >= 11) || (hi === 13 && lo === 12 && suited)) {
    return {
      tier: 'strong',
      label: 'Strong Starting Hand (Top ~15%)',
      guidance: 'Playable from every seat — prefer Raising to take initiative rather than limping.',
    };
  }
  if (
    pair ||
    (suited && hi === 14) ||
    (suited && hi - lo <= 2 && lo >= 6) ||
    (hi >= 12 && lo >= 10)
  ) {
    return {
      tier: 'playable',
      label: 'Position-Dependent Hand',
      guidance: 'Great to Raise from late position (CO/BTN); be cautious or Fold from early seats (UTG).',
    };
  }
  return {
    tier: 'marginal',
    label: 'Speculative / Weak Starting Hand',
    guidance: 'Usually FOLD preflop unless you are getting a free check in the Big Blind or huge discount.',
  };
}

export function analyzeBoardTexture(board: Card[]): BoardTextureSummary {
  if (board.length < 3) {
    return {
      type: 'none',
      label: 'No shared cards yet',
      explanation: 'Before the flop, decisions depend on your 2-card tier and your seat position.',
    };
  }

  const suitCounts = new Map<Suit, number>();
  const rankCounts = new Map<number, number>();
  for (const c of board) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }

  const maxSuit = Math.max(...suitCounts.values());
  const hasPair = [...rankCounts.values()].some((n) => n >= 2);
  const sortedRanks = [...new Set(board.map((c) => c.rank))].sort((a, b) => a - b);

  // Check connectedness (3 cards within a span of 4 ranks)
  let connected = false;
  for (let i = 0; i + 2 < sortedRanks.length; i++) {
    if (sortedRanks[i + 2] - sortedRanks[i] <= 4) {
      connected = true;
      break;
    }
  }

  if (maxSuit >= 3) {
    return {
      type: 'monotone',
      label: 'Flush-Heavy Board (3+ of one suit)',
      explanation: 'Anyone holding that suit already has or is drawing to a Flush — one-pair hands become much more vulnerable.',
    };
  }
  if (hasPair) {
    return {
      type: 'paired',
      label: 'Paired Board',
      explanation: 'Fewer draws exist, and Full Houses / Trips are possible — medium hands want pot control.',
    };
  }
  if (maxSuit >= 2 && connected) {
    return {
      type: 'wet',
      label: 'Wet / Draw-Heavy Board',
      explanation: 'Both Flush and Straight draws are possible. Bet larger to charge draws the wrong price, or draw with good pot odds.',
    };
  }
  if (connected || maxSuit >= 2) {
    return {
      type: 'wet',
      label: 'Coordinated Board (Draws Possible)',
      explanation: 'Some straight or flush draws exist — value hands should bet to deny free cards.',
    };
  }
  return {
    type: 'dry',
    label: 'Dry Rainbow Board',
    explanation: 'Disconnected ranks and mixed suits — very few draws exist, so Top Pair holds strong equity and small bets work well.',
  };
}

export interface StreetThinkingInput {
  street: Street;
  holeCards: [Card, Card];
  board: Card[];
  pot: number;
  callAmount: number;
  positionLabel: string;
  seatCount: number;
  lastOpponentActionText?: string | null;
}

/**
 * Generates street-specific mental-model coaching, game-theory principles,
 * and explicit guidance on WHEN & HOW probabilities apply right now.
 */
export function buildStreetThinkingGuide(input: StreetThinkingInput): StreetThinkingGuide {
  const { street, holeCards, board, pot, callAmount, positionLabel, seatCount, lastOpponentActionText } = input;
  const texture = analyzeBoardTexture(board);
  const breakEvenPct =
    callAmount > 0 ? Math.round((callAmount / (pot + callAmount)) * 1000) / 10 : 0;
  const normPos = positionLabel.toUpperCase();
  const isInPosition =
    seatCount <= 2
      ? normPos.includes('BTN') || normPos.includes('SB')
      : normPos.includes('BTN') || normPos.includes('CO');

  // 1. PREFLOP
  if (street === 'preflop' || board.length < 3) {
    const pre = classifyPreflopTier(holeCards);
    return {
      street: 'preflop',
      shortCue: `Preflop · ${pre.tier === 'premium' ? 'Premium hand' : pre.tier === 'strong' ? 'Strong hand' : 'Position + Hand Tier'} · Skip draw odds`,
      headline: 'Preflop: Starting Hand Tier + Seat Position',
      whatChanged: `You hold ${holeCards.map(formatCard).join(' ')} (${pre.label}) from ${positionLabel}.`,
      howToThink:
        'Ask two questions before seeing a flop: (1) How strong are my 2 cards? (2) How many players act after me?',
      gameTheoryConcept: 'Position & Initiative',
      gameTheoryDetail:
        'In game theory, raising strong hands beats limping because you win the blinds immediately OR enter the flop with the betting lead (initiative) and fewer opponents.',
      probabilityRole: 'not_draw_math',
      probabilityBadge: 'Probabilities: Hand Equity, NOT Draw Outs',
      probabilityGuidance:
        'Skip counting outs preflop — no board exists yet! Just know that strong pairs & high broadways (like A-K) win far more often than dominated hands, especially when fewer players sit behind you.',
      actionLens: `${pre.guidance}${callAmount > 0 ? ` Facing ${callAmount} to call into ${pot} (${breakEvenPct}% pot odds).` : ''}`,
      boardTexture: texture,
    };
  }

  // Postflop hand evaluation + draws
  const best = evaluateBestFive([...holeCards, ...board]).best;
  const draws = board.length <= 4 ? analyzeDraws(holeCards, board) : null;
  const drawOuts = draws ? draws.combinedDrawOuts.length : 0;
  const nextHitPct = draws ? draws.nextCardHitPct : 0;
  const rule2 = drawOuts * 2;
  const rule4 = Math.min(99, drawOuts * 4);
  const topBoardRank = Math.max(...board.map((c) => c.rank));
  const holeMatchesTopBoard =
    best.category === 'one_pair' &&
    holeCards.some((c) => c.rank === topBoardRank) &&
    board.some((c) => c.rank === topBoardRank);
  const isStrongMade = best.categoryRank >= 2 || holeMatchesTopBoard;
  const isMediumMade = best.category === 'one_pair' && !holeMatchesTopBoard;

  // 2. FLOP
  if (street === 'flop' || board.length === 3) {
    const madeOrDrawTag = isStrongMade
      ? `Strong Made Hand (${best.label})`
      : drawOuts >= 8
        ? `Strong Draw (${drawOuts} outs · ~${rule2}% next / ~${rule4}% by river)`
        : isMediumMade
          ? `Medium Made Hand (${best.label})`
          : `Unpaired (${best.label})`;

    return {
      street: 'flop',
      shortCue:
        drawOuts >= 4
          ? `Flop · ${drawOuts} outs (~${nextHitPct}% next) · Check texture & price`
          : `Flop · ${isStrongMade ? 'Value & Protect' : isMediumMade ? 'Pot Control' : 'Evaluate texture'} · 47 unseen`,
      headline: `Flop Dealt: ${board.map(formatCard).join(' ')}`,
      whatChanged: `${texture.label}. Right now you have: ${madeOrDrawTag}.${lastOpponentActionText ? ` ${lastOpponentActionText}.` : ''}`,
      howToThink:
        '5 of 7 cards are now visible! Put your hand into one of 4 buckets: Strong Made (bet for value), Medium Pair (control pot), Draw (check outs vs price), or Miss (fold vs bets or bluff selectively).',
      gameTheoryConcept: 'Value, Protection & Range Advantage',
      gameTheoryDetail:
        texture.type === 'dry'
          ? 'On a dry board, hands rarely improve dramatically — strong pairs can bet for value cleanly, and medium pairs can check back safely.'
          : 'On a coordinated board with draws, betting strong hands denies opponents free cards and forces their draws to pay a bad price.',
      probabilityRole: 'draw_and_outs',
      probabilityBadge:
        drawOuts > 0
          ? `Probabilities NOW: ${drawOuts} Outs (~${nextHitPct}% Turn · ~${rule4}% All-In)`
          : 'Probabilities: 47 Unseen (Use Rule of 2/4 Only When Drawing)',
      probabilityGuidance:
        drawOuts > 0
          ? `With 2 cards left (47 unseen), your ${drawOuts} outs hit ${nextHitPct}% on the Turn (Rule of 2 ≈ ${rule2}%), or ~${rule4}% by the River if all-in (Rule of 4). Compare against ${callAmount > 0 ? `${breakEvenPct}% pot odds` : 'a free check'}.`
          : 'You are not drawing right now — focus on whether worse hands will call a value bet and whether opponents might be chasing flush/straight draws.',
      actionLens: isStrongMade
        ? callAmount === 0
          ? 'Strong made hand facing a check → BET for value and protection rather than giving a free card.'
          : `Strong made hand facing ${callAmount} (${breakEvenPct}% pot odds) → CALL or RAISE for value.`
        : drawOuts >= 8
          ? callAmount === 0
            ? 'Strong draw facing a check → Check for a free card OR semi-bluff bet to win immediately or hit later.'
            : `Strong draw (${nextHitPct}% next card) vs ${breakEvenPct}% price → ${nextHitPct >= breakEvenPct ? 'Profitable CALL (or semi-bluff Raise)' : 'Compare price + implied odds before calling'}.`
          : isMediumMade
            ? callAmount === 0
              ? 'Medium pair → CHECK to control the pot and keep bluffs in.'
              : `Medium pair facing ${callAmount} (${breakEvenPct}% pot odds) → Usually CALL as a bluff-catcher rather than raising.`
            : callAmount === 0
              ? 'Unpaired hand → Usually CHECK to see a free turn card (save bluffs for boards that favor your range).'
              : `No pair, no strong draw facing ${callAmount} → Disciplined FOLD saves chips for +EV spots.`,
      boardTexture: texture,
    };
  }

  // 3. TURN
  if (street === 'turn' || board.length === 4) {
    const turnCard = board[3];
    return {
      street: 'turn',
      shortCue:
        drawOuts >= 4
          ? `Turn · ${drawOuts}/46 = ${nextHitPct}% vs ${callAmount > 0 ? `${breakEvenPct}% price` : 'free card'}`
          : `Turn · Polarize! ${isStrongMade ? 'Value Bet' : isMediumMade ? 'Check / Call' : 'Fold or Semi-Bluff'}`,
      headline: `Turn Card: ${formatCard(turnCard)} (1 Card Left)`,
      whatChanged: `4th shared card is ${formatCard(turnCard)} (${texture.label}). You hold ${best.shortDescription}${drawOuts > 0 ? ` + ${drawOuts} draw outs` : ''}.`,
      howToThink:
        'Only ONE card remains and bets double in impact. Ask: "Is my hand strong enough to play a big pot, or is it a 1-pair bluff-catcher / draw?"',
      gameTheoryConcept: 'Turn Polarization',
      gameTheoryDetail:
        'Game theory polarizes ranges on the Turn: bets now represent either STRONG VALUE (Two Pair, Top Pair good kicker+) OR HIGH-EQUITY SEMI-BLUFFS (flush/straight draws). Medium pairs prefer checking/calling.',
      probabilityRole: 'exact_one_card',
      probabilityBadge:
        drawOuts > 0
          ? `Probabilities CRITICAL: ${drawOuts}/46 = ${nextHitPct}% (Rule of 2: ~${rule2}%)`
          : 'Probabilities: 46 Unseen Cards · Pot Odds Peak Here',
      probabilityGuidance:
        drawOuts > 0
          ? `Stop using Rule of 4! With 1 card left (46 unseen), exact hit % = ${drawOuts} ÷ 46 = ${nextHitPct}% (Rule of 2 ≈ ${rule2}%). ${callAmount > 0 ? `Calling costs ${callAmount} into ${pot} (${breakEvenPct}% needed) → ${nextHitPct >= breakEvenPct ? 'direct +EV call!' : 'needs implied odds or fold!'}` : 'Check back in position for a free River card, or semi-bluff!'}`
          : callAmount > 0
            ? `Calling ${callAmount} into ${pot} requires winning ${breakEvenPct}% of the time (${callAmount} ÷ ${pot + callAmount}). Weigh your made hand against their polarized turn bet.`
            : 'No draws on your side — size value bets so opponent’s draws pay worse than their 1-card hit % (Rule of 2).',
      actionLens: isStrongMade
        ? callAmount === 0
          ? 'Strong made hand on the Turn → BET for value and charge any draws.'
          : `Strong hand facing ${callAmount} (${breakEvenPct}% needed) → CALL or RAISE for value.`
        : drawOuts >= 8
          ? callAmount === 0
            ? `${isInPosition ? 'In position' : 'Out of position'} with ${drawOuts} outs → Take a free card or semi-bluff.`
            : `Compare ${nextHitPct}% exact hit rate against ${breakEvenPct}% pot odds (+ implied chips if you hit).`
          : isMediumMade
            ? callAmount === 0
              ? 'Medium hand → CHECK to reach showdown cheaply.'
              : `Bluff-catcher facing ${callAmount} (${breakEvenPct}% pot odds) → Call vs loose/aggressive opponents; fold vs huge bets from tight players.`
            : callAmount === 0
              ? 'Weak hand → CHECK (only bluff if the board clearly missed your opponent).'
              : 'Missed hand facing a Turn bet → FOLD cleanly.',
      boardTexture: texture,
    };
  }

  // 4. RIVER
  const riverCard = board[4];
  return {
    street: 'river',
    shortCue:
      callAmount > 0
        ? `River · 0 draws left · Need ${breakEvenPct}% vs opponent’s range`
        : `River · 0 draws left · Pure Value Bet or Bluff`,
    headline: `River Card: ${riverCard ? formatCard(riverCard) : ''} (Final Card — No Draws Left)`,
    whatChanged: `Final 5-card board is complete. Your final best hand is ${best.shortDescription}.${lastOpponentActionText ? ` ${lastOpponentActionText}.` : ''}`,
    howToThink:
      'All cards are out — nobody can draw anymore! Stop counting outs. Every bet is now PURE VALUE (beats worse calls) or a PURE BLUFF (makes better hands fold).',
    gameTheoryConcept: 'Polarized River & Bluff-Catching',
    gameTheoryDetail:
      'On the River, calling a bet is pure trader pricing: you win if they are bluffing (or value-betting worse) more often than your break-even pot odds Call ÷ (Pot + Call). Never raise a medium hand on the river — only better hands call!',
    probabilityRole: 'range_bluff_catch',
    probabilityBadge:
      callAmount > 0
        ? `Probabilities NOW: Bluff-Catch % vs ${breakEvenPct}% Pot Odds (0 Outs)`
        : 'Probabilities NOW: Worse-Hand Call % or Bluff Fold % (0 Outs)',
    probabilityGuidance:
      callAmount > 0
        ? `0 unseen cards left! Calling ${callAmount} into ${pot} breaks even at ${breakEvenPct}% (${callAmount} ÷ ${pot + callAmount}). Ask: "Out of all hands they would bet this way, do I beat at least ${breakEvenPct}% of them?"`
        : '0 unseen cards left! If you Value Bet, ask: "Can a worse hand call >50% of the time when called?" If you Bluff, you need folds more than Bet ÷ (Pot + Bet).',
    actionLens: isStrongMade
      ? callAmount === 0
        ? 'Strong final hand → VALUE BET (choose a size worse pairs will actually call, ~50–75% pot).'
        : `Strong hand facing ${callAmount} (need ${breakEvenPct}%) → CALL (or Value Raise with Two Pair+).`
      : isMediumMade
        ? callAmount === 0
          ? 'Medium pair on the River → CHECK for a free showdown (betting usually only gets called by better hands).'
          : `Medium pair facing ${callAmount} → Classic BLUFF-CATCHER. Call if they bluff >${breakEvenPct}% of their betting range; fold against tight opponents.`
        : callAmount === 0
          ? 'Missed hand (0% showdown) → CHECK & give up, or Bluff only if you expect folds > Bet ÷ (Pot + Bet).'
          : 'Zero showdown value facing a River bet → Easy FOLD.',
    boardTexture: texture,
  };
}

/**
 * Generates a gentle, constructive 1-sentence game-theory reflection after a Guided decision
 * so beginners learn WHY Fold / Call / Raise aligns (or trades off) on each street.
 */
export function evaluateGuidedDecisionNote(params: {
  street: Street;
  action: ActionType;
  holeCards: [Card, Card];
  board: Card[];
  potBefore: number;
  callAmountBefore: number;
}): string | null {
  const { street, action, holeCards, board, potBefore, callAmountBefore } = params;

  if (street === 'preflop' || board.length < 3) {
    const pre = classifyPreflopTier(holeCards);
    if (pre.tier === 'premium' && action === 'call') {
      return 'Preflop coaching note: Calling with a premium hand keeps the pot cheap, though game theory favors RAISING to build value and take betting initiative.';
    }
    if ((pre.tier === 'premium' || pre.tier === 'strong') && (action === 'raise' || action === 'bet')) {
      return 'Strong preflop play! Raising your strong starting hand builds the pot while ahead and gives you initiative on the flop.';
    }
    if (pre.tier === 'marginal' && action === 'fold') {
      return 'Disciplined preflop fold — saving chips with marginal starting hands is one of the highest-EV habits in Texas Hold’em.';
    }
    return null;
  }

  const best = evaluateBestFive([...holeCards, ...board]).best;
  const draws = board.length <= 4 ? analyzeDraws(holeCards, board) : null;
  const drawOuts = draws ? draws.combinedDrawOuts.length : 0;
  const nextHitPct = draws ? draws.nextCardHitPct : 0;
  const bePct =
    callAmountBefore > 0
      ? Math.round((callAmountBefore / (potBefore + callAmountBefore)) * 1000) / 10
      : 0;
  const topBoardRank = Math.max(...board.map((c) => c.rank));
  const isTopPairOrBetter =
    best.categoryRank >= 2 ||
    (best.category === 'one_pair' &&
      holeCards.some((c) => c.rank === topBoardRank) &&
      board.some((c) => c.rank === topBoardRank));

  if (isTopPairOrBetter && action === 'check' && callAmountBefore === 0) {
    return `${street === 'river' ? 'River' : street === 'turn' ? 'Turn' : 'Flop'} coaching note: Checking plays safely, though with ${best.label} game theory usually prefers a VALUE BET so weaker pairs and draws pay you.`;
  }
  if (isTopPairOrBetter && (action === 'bet' || action === 'raise')) {
    return `Nice value ${action}! Betting ${best.label} extracts chips from worse pairs and denies opponents free cards.`;
  }
  if (drawOuts >= 8 && action === 'call' && callAmountBefore > 0) {
    return nextHitPct >= bePct
      ? `Smart pot-odds call! Your ${drawOuts}-out draw (~${nextHitPct}% next card) beats the ${bePct}% price.`
      : `Close draw call — your ${drawOuts} outs hit ${nextHitPct}% next card vs ${bePct}% direct odds, so you’ll want extra chips when you hit (implied odds).`;
  }
  if (best.category === 'high_card' && drawOuts < 4 && action === 'fold' && callAmountBefore > 0) {
    return `Good disciplined fold — without a pair or strong draw, paying ${bePct}% pot odds loses chips over time.`;
  }
  return null;
}
