import { describe, expect, it } from 'vitest';
import {
  buildBreakEvenPriceExercise,
  buildResultingPairExercise,
  buildTenTileUpdatingExercise,
  evaluateBestFive,
  evaluateFixedPotPrice,
  explainShowdownComparison,
  gradeDecisionProcess,
  parseCards,
  simulateTwentyHands,
} from '../src/index.js';

describe('Would You Call (Duke & Sklansky) + Interactive Showdown Engine', () => {
  it('gives identical process feedback to winning and losing replays of the exact same decision', () => {
    const pair = buildResultingPairExercise();
    // Same pre-outcome state, estimate (3/10 = 30%), and action ('call') for both win & lose replays!
    const winFeedback = gradeDecisionProcess({
      potBeforeCall: pair.potBeforeCall,
      callCost: pair.callCost,
      statedWinProb: pair.statedWinProb,
      userEstimateOutOf10: 3,
      action: 'call',
    });
    const loseFeedback = gradeDecisionProcess({
      potBeforeCall: pair.potBeforeCall,
      callCost: pair.callCost,
      statedWinProb: pair.statedWinProb,
      userEstimateOutOf10: 3,
      action: 'call',
    });

    expect(winFeedback).toEqual(loseFeedback);
    expect(winFeedback.processGrade).toBe('good_call');
    expect(winFeedback.evAtStatedOdds).toBe(10); // 0.3*80 - 0.7*20 = +10
    expect(winFeedback.breakEvenPct).toBe(20);
  });

  it('verifies Sklansky 80/20 (+5 EV), 70/30 (-5 EV), and exact 25-chip break-even offer', () => {
    const ex = buildBreakEvenPriceExercise();
    expect(ex.offerA.evPerCall).toBe(5);
    expect(ex.offerA.totalAcrossFourHands).toBe(20);
    expect(ex.offerB.evPerCall).toBe(-5);
    expect(ex.offerB.totalAcrossFourHands).toBe(-20);

    const be = evaluateFixedPotPrice(25, 100, 0.25);
    expect(be.potInMiddle).toBe(75);
    expect(be.evOfCall).toBe(0);
    expect(be.isBreakEven).toBe(true);

    expect(evaluateFixedPotPrice(20, 100, 0.25).evOfCall).toBe(5);
    expect(evaluateFixedPotPrice(30, 100, 0.25).evOfCall).toBe(-5);
    expect(ex.tradingDebrief.exactIndifferentPriceCents).toBe(25);
  });

  it('updates 10-tile opponent exercise from 5/10 (50%) to 1/6 (16.7%) for tight and 4/9 (44.4%) for bluffy', () => {
    const tight = buildTenTileUpdatingExercise('tight_opponent');
    expect(tight.priorYouBeat).toBe(5);
    expect(tight.priorTotal).toBe(10);
    expect(tight.bettingYouBeat).toBe(1);
    expect(tight.bettingTotal).toBe(6);
    expect(tight.posteriorPct).toBe(16.7);
    expect(tight.profitableAction).toBe('fold');

    const bluffy = buildTenTileUpdatingExercise('bluffy_opponent');
    expect(bluffy.bettingYouBeat).toBe(4);
    expect(bluffy.bettingTotal).toBe(9);
    expect(bluffy.posteriorPct).toBe(44.4);
    expect(bluffy.profitableAction).toBe('call');
  });

  it('simulates 20 independent hands with accurate cumulative actual & expected chip series', () => {
    const run = simulateTwentyHands('demo-seed-1', 80, 20, 0.25);
    expect(run.points).toHaveLength(20);
    expect(run.evPerHand).toBe(5);
    expect(run.endingExpected).toBe(100);
    expect(run.endingActual).toBe(run.totalWins * 80 - (20 - run.totalWins) * 20);
  });

  it('explains showdown tie-breaks in exact poker order (two pair -> lower pair -> kicker, split pot, playing the board)', () => {
    // Two pair tied on top pair (Kings), decided by lower pair (Nines vs Sevens)
    const board = parseCards(['Kc', '9d', '7s', '4c', '2h']);
    const heroHole = parseCards(['Kh', '9s']) as [any, any];
    const oppHole = parseCards(['Kd', '7h']) as [any, any];
    const cmp = explainShowdownComparison(board, [
      { seat: 0, playerName: 'You', holeCards: heroHole, bestFive: evaluateBestFive([...heroHole, ...board]).best, totalWon: 40 },
      { seat: 1, playerName: 'Maya', holeCards: oppHole, bestFive: evaluateBestFive([...oppHole, ...board]).best, totalWon: 0 },
    ]);
    expect(cmp.isSplit).toBe(false);
    expect(cmp.steps.map((s) => s.id)).toEqual(['best-five', 'two-pair-high', 'two-pair-low']);

    // Playing the board split pot (board has Ace-high straight)
    const straightBoard = parseCards(['As', 'Kd', 'Qc', 'Jh', 'Ts']);
    const hA = parseCards(['2c', '3d']) as [any, any];
    const hB = parseCards(['4s', '5h']) as [any, any];
    const splitCmp = explainShowdownComparison(straightBoard, [
      { seat: 0, playerName: 'You', holeCards: hA, bestFive: evaluateBestFive([...hA, ...straightBoard]).best, totalWon: 20 },
      { seat: 1, playerName: 'Leo', holeCards: hB, bestFive: evaluateBestFive([...hB, ...straightBoard]).best, totalWon: 20 },
    ]);
    expect(splitCmp.isSplit).toBe(true);
    expect(splitCmp.isPlayingTheBoard).toBe(true);
  });
});
