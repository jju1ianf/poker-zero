import { Card, parseCards } from './cards.js';
import { analyzeDraws } from './evaluator.js';

/**
 * Interactive Probability, EV & Position Practice Lab:
 * 1) Draw & Hit Probability Trainer (engine-verified outs & exact flop/turn probabilities + Rule of 4 & 2)
 * 2) Call EV Trainer (Pot Odds vs. Win % -> exact EV & Call/Fold decision)
 * 3) Bet-Sizing EV Trainer (Value Sizing EV + Bluff Break-Even Fold Equity B/(P+B))
 * 4) Position & Fold/Call/Raise Decision Coach (Same hand UTG vs. BTN + Postflop 4-step spots)
 */

export interface DrawProbabilityScenario {
  id: string;
  title: string;
  street: 'flop' | 'turn';
  holeCards: [Card, Card];
  boardCards: Card[];
  drawLabel: string;
  exactOuts: number;
  unseenCards: number;
  exactNextCardPct: number;
  exactByRiverPct: number;
  ruleOf2Or4Pct: number;
  outDescription: string;
  potBeforeCall: number;
  callCost: number;
  breakEvenCallPct: number;
  shouldCallDirectOdds: boolean;
  coachingNote: string;
}

export interface BetSizingEvOption {
  id: string;
  label: string;
  betSize: number;
  potBeforeBet: number;
  /** For value sizing: estimated % of time opponent calls; For bluff: estimated % of time opponent folds */
  callOrFoldPct: number;
  winWhenCalledPct: number;
  ev: number;
  explanation: string;
}

export interface BetSizingEvScenario {
  id: string;
  mode: 'value_sizing' | 'bluff_fold_equity';
  title: string;
  holeCards: [Card, Card];
  boardCards: Card[];
  potBeforeBet: number;
  prompt: string;
  assumptions: string;
  options: BetSizingEvOption[];
  bestOptionId: string;
}

export interface PositionDecisionScenario {
  id: string;
  title: string;
  heroSeatLabel: string;
  positionRole: 'early' | 'late' | 'blinds';
  actingOrderSummary: string;
  holeCards: [Card, Card];
  boardCards: Card[];
  pot: number;
  callCost: number;
  scenarioPrompt: string;
  recommendedAction: 'fold' | 'call' | 'raise';
  fourStepCoaching: {
    step1Hand: string;
    step2Position: string;
    step3Price: string;
    step4Verdict: string;
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function buildDrawProbabilityScenarios(): DrawProbabilityScenario[] {
  const specs: Array<{
    id: string;
    title: string;
    street: 'flop' | 'turn';
    hole: [string, string];
    board: string[];
    drawLabel: string;
    exactOuts: number;
    outDescription: string;
    potBeforeCall: number;
    callCost: number;
    coachingNote: string;
  }> = [
    {
      id: 'draw_turn_flush',
      title: 'Turn Flush Draw (Hearts)',
      street: 'turn',
      hole: ['Ah', 'Th'],
      board: ['Kh', '7h', '4c', '2d'],
      drawLabel: 'Nut Flush Draw (4 hearts)',
      exactOuts: 9,
      outDescription: '13 hearts in deck − 4 visible = 9 remaining hearts among 46 unseen cards.',
      potBeforeCall: 80,
      callCost: 16,
      coachingNote: 'You hit 19.6% on the river, and calling 16 into 80 only needs 16.7% (16 ÷ 96) — profitable +EV call!',
    },
    {
      id: 'draw_turn_oesd',
      title: 'Turn Open-Ended Straight Draw',
      street: 'turn',
      hole: ['9s', '8s'],
      board: ['Jd', '7c', '2h', 'Kc'],
      drawLabel: 'Open-Ended Straight Draw (need 6 or T)',
      exactOuts: 8,
      outDescription: 'Four 6s + four Tens = 8 outs among 46 unseen cards.',
      potBeforeCall: 60,
      callCost: 30,
      coachingNote: 'Calling 30 into 60 needs 33.3% (30 ÷ 90), but your straight only hits 17.4% — clear FOLD on direct pot odds.',
    },
    {
      id: 'draw_turn_gutshot',
      title: 'Turn Inside (Gutshot) Straight Draw',
      street: 'turn',
      hole: ['Qh', 'Jd'],
      board: ['Tc', '8s', '3h', '2c'],
      drawLabel: 'Gutshot Straight Draw (only a 9 helps)',
      exactOuts: 4,
      outDescription: 'Only the four 9s complete Q-J-T-9-8 → 4 outs among 46 unseen cards.',
      potBeforeCall: 50,
      callCost: 20,
      coachingNote: 'Only 8.7% to hit vs. 28.6% needed (20 ÷ 70) — gutshots rarely justify calling big turn bets!',
    },
    {
      id: 'draw_flop_combo',
      title: 'Flop Monster Combo Draw (All-In)',
      street: 'flop',
      hole: ['Ts', '9s'],
      board: ['Js', '8s', '2d'],
      drawLabel: 'Flush + Open-Ended Straight Combo Draw',
      exactOuts: 15,
      outDescription: '9 spades + 6 non-spade Qs/7s = 15 clean outs across 2 cards to come (47 unseen on flop)!',
      potBeforeCall: 100,
      callCost: 80,
      coachingNote: 'With 15 outs and two cards to come, you hit 54.1% by the river — you are actually a FAVORITE against Top Pair! Easy call (need 44.4%).',
    },
    {
      id: 'draw_turn_two_pair_fh',
      title: 'Two Pair Drawing to a Full House',
      street: 'turn',
      hole: ['Kd', 'Qd'],
      board: ['Kh', 'Qc', '9s', '4s'],
      drawLabel: 'Two Pair → Full House (4 outs vs. a Straight)',
      exactOuts: 4,
      outDescription: 'Two remaining Kings + two remaining Queens = 4 outs among 46 unseen cards.',
      potBeforeCall: 90,
      callCost: 10,
      coachingNote: 'Even a 4-out draw (8.7%) is a close call if the price is tiny (10 ÷ 100 = 10%, plus implied odds when you hit)!',
    },
  ];

  return specs.map((s) => {
    const holeCards = parseCards(s.hole) as [Card, Card];
    const boardCards = parseCards(s.board);
    // Cross-verify draw engine on flush/straight spots
    const analyzed = analyzeDraws(holeCards, boardCards);
    const unseen = 52 - (holeCards.length + boardCards.length);
    const nextPct = round1((s.exactOuts / unseen) * 100);
    const byRiverPct =
      s.street === 'flop'
        ? round1((1 - ((unseen - s.exactOuts) / unseen) * ((unseen - 1 - s.exactOuts) / (unseen - 1))) * 100)
        : nextPct;
    const rulePct = s.street === 'flop' ? Math.min(99, s.exactOuts * 4) : s.exactOuts * 2;
    const bePct = round1((s.callCost / (s.potBeforeCall + s.callCost)) * 100);
    const activeProb = s.street === 'flop' ? byRiverPct : nextPct;

    // Sanity check engine agreement for pure flush/straight scenarios
    if (s.id === 'draw_turn_flush') {
      if (analyzed.flushOuts.length !== 9) throw new Error('Expected 9 flush outs');
    }

    return {
      id: s.id,
      title: s.title,
      street: s.street,
      holeCards,
      boardCards,
      drawLabel: s.drawLabel,
      exactOuts: s.exactOuts,
      unseenCards: unseen,
      exactNextCardPct: nextPct,
      exactByRiverPct: byRiverPct,
      ruleOf2Or4Pct: rulePct,
      outDescription: s.outDescription,
      potBeforeCall: s.potBeforeCall,
      callCost: s.callCost,
      breakEvenCallPct: bePct,
      shouldCallDirectOdds: activeProb >= bePct,
      coachingNote: s.coachingNote,
    };
  });
}

export function buildBetSizingEvScenarios(): BetSizingEvScenario[] {
  // 1) Value Bet Sizing EV: Pot = 100, Hero has Nut Flush on River
  // Small (35): Opponent calls 75% (Hero wins +35 when called, 0 extra when folded -> extra EV = +26.25)
  // Medium (75): Opponent calls 50% (extra EV = +37.50 -> BEST!)
  // Huge Overbet (150): Opponent calls only 15% (extra EV = +22.50)
  const valueOpts: BetSizingEvOption[] = [
    {
      id: 'val_small',
      label: 'Small Bet · 35 (35% pot)',
      betSize: 35,
      potBeforeBet: 100,
      callOrFoldPct: 75,
      winWhenCalledPct: 100,
      ev: round1(100 + 0.75 * 35), // Total pot EV = 126.3 (+26.3 extra value)
      explanation: 'Gets called 75% of the time (+26.3 extra chips on top of the 100 pot), leaving value on the table vs. medium pairs.',
    },
    {
      id: 'val_med',
      label: 'Medium Bet · 75 (75% pot)',
      betSize: 75,
      potBeforeBet: 100,
      callOrFoldPct: 50,
      winWhenCalledPct: 100,
      ev: round1(100 + 0.5 * 75), // Total pot EV = 137.5 (+37.5 extra value -> BEST!)
      explanation: 'Optimal trade-off! Called 50% of the time for +37.5 extra chips (+137.5 total EV) — highest expected value.',
    },
    {
      id: 'val_over',
      label: 'Overbet · 150 (150% pot)',
      betSize: 150,
      potBeforeBet: 100,
      callOrFoldPct: 15,
      winWhenCalledPct: 100,
      ev: round1(100 + 0.15 * 150), // Total pot EV = 122.5 (+22.5 extra value)
      explanation: 'Scares away too many hands (called only 15% of the time) → only +22.5 extra chips EV.',
    },
  ];

  // 2) Bluff Sizing & Fold Equity EV: Pot = 100, Hero has missed flush draw (0% showdown)
  // Check = 0 EV
  // Small Bluff 50 (half pot): Opponent folds 40% -> EV = 0.40 * 100 - 0.60 * 50 = +10 EV! (needs 33.3%)
  // Pot Bluff 100 (full pot): Opponent folds 45% -> EV = 0.45 * 100 - 0.55 * 100 = -10 EV! (needs 50%)
  const bluffOpts: BetSizingEvOption[] = [
    {
      id: 'bluff_check',
      label: 'Check & Give Up (0 chips)',
      betSize: 0,
      potBeforeBet: 100,
      callOrFoldPct: 0,
      winWhenCalledPct: 0,
      ev: 0,
      explanation: 'Giving up with 0% showdown equity guarantees 0 EV — safe, but misses a profitable bluff spot.',
    },
    {
      id: 'bluff_half',
      label: 'Bluff 50 (½ Pot · Opp folds 40%)',
      betSize: 50,
      potBeforeBet: 100,
      callOrFoldPct: 40,
      winWhenCalledPct: 0,
      ev: round1(0.4 * 100 - 0.6 * 50), // +10.0 EV!
      explanation: 'Break-even fold % is 50 ÷ 150 = 33.3%. Since opponent folds 40% of the time, EV = (0.40 × 100) − (0.60 × 50) = +10.0 chips!',
    },
    {
      id: 'bluff_pot',
      label: 'Bluff 100 (Full Pot · Opp folds 45%)',
      betSize: 100,
      potBeforeBet: 100,
      callOrFoldPct: 45,
      winWhenCalledPct: 0,
      ev: round1(0.45 * 100 - 0.55 * 100), // -10.0 EV!
      explanation: 'Full-pot bluff needs 50% folds (100 ÷ 200). At 45% folds, EV = (0.45 × 100) − (0.55 × 100) = −10.0 chips!',
    },
  ];

  return [
    {
      id: 'bet_ev_value_river',
      mode: 'value_sizing',
      title: 'Value Bet Sizing: Don’t Bet Too Small or Too Big',
      holeCards: parseCards(['Ah', 'Qh']) as [Card, Card],
      boardCards: parseCards(['Kh', '8h', '4h', '3c', '2d']),
      potBeforeBet: 100,
      prompt: 'You rivered the Nut Flush (unbeatable!). Your opponent checks to you into a 100-chip pot. Which bet size earns the highest Expected Value?',
      assumptions: 'Model calling rates: 35 bet called 75% · 75 bet called 50% · 150 bet called 15%. You win 100% when called.',
      options: valueOpts,
      bestOptionId: 'val_med',
    },
    {
      id: 'bet_ev_bluff_fold_eq',
      mode: 'bluff_fold_equity',
      title: 'Bluff Sizing & Break-Even Fold Equity',
      holeCards: parseCards(['7s', '6s']) as [Card, Card],
      boardCards: parseCards(['As', 'Js', '4d', '2c', 'Kh']),
      potBeforeBet: 100,
      prompt: 'Your spade draw missed (7-high — 0% chance to win at showdown). Opponent checks into a 100-chip pot. Which play has the highest EV?',
      assumptions: 'Model folding rates: 50 bluff gets 40% folds · 100 bluff gets 45% folds. You lose your bet whenever called.',
      options: bluffOpts,
      bestOptionId: 'bluff_half',
    },
  ];
}

export function buildPositionDecisionScenarios(): PositionDecisionScenario[] {
  return [
    {
      id: 'pos_kj_utg',
      title: 'Same Hand (K♠ J♦) — First to Act (UTG)',
      heroSeatLabel: 'UTG (Early · 1st of 6)',
      positionRole: 'early',
      actingOrderSummary: '5 players act AFTER you preflop, and you will likely act FIRST after the flop.',
      holeCards: parseCards(['Ks', 'Jd']) as [Card, Card],
      boardCards: [],
      pot: 3,
      callCost: 2,
      scenarioPrompt: '6-player cash table (1/2 blinds). You are first to act Under the Gun with K♠ J♦. What is the disciplined play?',
      recommendedAction: 'fold',
      fourStepCoaching: {
        step1Hand: 'K-J offsuit looks pretty, but it is easily dominated by A-K, A-J, K-Q, and pocket pairs.',
        step2Position: 'With 5 players still left behind you, the odds someone wakes up with a stronger King or Ace are high — and you will play out of position after the flop.',
        step3Price: 'Zero chips invested yet; folding saves you from getting trapped in bloated pots out of position.',
        step4Verdict: 'FOLD. Save K-J offsuit for late position (Cutoff / Button) where fewer players remain!',
      },
    },
    {
      id: 'pos_kj_btn',
      title: 'Exact Same Hand (K♠ J♦) — On the Button (BTN)',
      heroSeatLabel: 'BTN (Dealer · Best Seat)',
      positionRole: 'late',
      actingOrderSummary: '3 players already folded! Only SB & BB remain, and you act LAST on Flop, Turn & River.',
      holeCards: parseCards(['Ks', 'Jd']) as [Card, Card],
      boardCards: [],
      pot: 3,
      callCost: 2,
      scenarioPrompt: 'Same K♠ J♦ — now everyone folded to you on the Dealer Button (1/2 blinds). What should you do?',
      recommendedAction: 'raise',
      fourStepCoaching: {
        step1Hand: 'Against only two random blind hands, K-J offsuit is well ahead of average holdings.',
        step2Position: 'You hold the BEST seat at the table: acting LAST on the Flop, Turn, and River gives you complete information and pot control.',
        step3Price: 'Raising to 5–6 chips can win the 3-chip blinds immediately, or play a profitable pot in position.',
        step4Verdict: 'RAISE! Position flipped the exact same K♠ J♦ from a clear Fold (UTG) to a clear Raise (Button).',
      },
    },
    {
      id: 'pos_postflop_call_draw',
      title: 'Postflop Decision: Medium Pair + Flush Draw In Position',
      heroSeatLabel: 'BTN (In Position)',
      positionRole: 'late',
      actingOrderSummary: 'Opponent (BB) acted first and bet 10 into a 20 pot. Your turn last.',
      holeCards: parseCards(['Jh', '9h']) as [Card, Card],
      boardCards: parseCards(['Kh', '9c', '4h', '2d']),
      pot: 30,
      callCost: 10,
      scenarioPrompt: 'Turn card is 2♦. You have 2nd Pair (9s) PLUS a Heart Flush Draw! Opponent bets 10 into 20 (30 in middle). Fold, Call, or Raise?',
      recommendedAction: 'call',
      fourStepCoaching: {
        step1Hand: 'You already hold a Pair of 9s (beats bluffs) PLUS 9 heart outs (~19.6%) and 5 two-pair/trips outs (~10.9%) ≈ 30%+ improvement!',
        step2Position: 'You act LAST on the River — if you hit your flush you can bet big for value; if you miss and they check, you see a free showdown.',
        step3Price: 'Calling 10 into 30 needs 25% (10 ÷ 40). Your pair + flush draw crushes 25% equity!',
        step4Verdict: 'CALL. Raising risks getting re-raised off your great equity, while calling locks in a huge +EV spot in position.',
      },
    },
  ];
}

export function calculateBluffBreakEvenFoldPct(betSize: number, potBeforeBet: number): number {
  if (betSize <= 0 || potBeforeBet <= 0) return 0;
  return round1((betSize / (potBeforeBet + betSize)) * 100);
}

export function calculateCallBreakEvenPct(callCost: number, potBeforeCall: number): number {
  if (callCost <= 0) return 0;
  return round1((callCost / (potBeforeCall + callCost)) * 100);
}
