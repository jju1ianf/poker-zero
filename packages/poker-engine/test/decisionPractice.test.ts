import { describe, expect, it } from 'vitest';
import {
  computeDecisionProgressMetrics,
  evaluateDecisionAgainstModels,
  generateFrequencySpot,
  generatePricingReverseQuestions,
  getCorePricingOffers,
  getDecisionReviewSpot,
  getFlushStillLosesExample,
  getUpdatingScenario,
  validateAllDecisionPracticeContent,
} from '../src/index.js';

describe('Decision Practice Engine & Content Validation', () => {
  it('validates all authored card examples, pot arithmetic, EV math, and opponent frequencies', () => {
    const res = validateAllDecisionPracticeContent();
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
    expect(res.checkedCount).toBeGreaterThanOrEqual(15);
  });

  it('computes Exercise 1 heart frequency accurately (9/46 = 19.6%) and verifies flush-still-loses example', () => {
    const spot = generateFrequencySpot('ex1-intro-hearts', { isScripted: true });
    expect(spot.visibleCardCount).toBe(6);
    expect(spot.unseenCardCount).toBe(46);
    expect(spot.targetSuitVisible).toBe(4);
    expect(spot.targetSuitRemaining).toBe(9);
    expect(spot.exactProbabilityPct).toBe(19.6);

    const loses = getFlushStillLosesExample();
    expect(loses.heroHandDescription.toLowerCase()).toContain('flush');
    expect(loses.opponentHandDescription.toLowerCase()).toContain('full house');
  });

  it('computes Exercise 2 paired pricing offers (80/20 = +5 EV, 70/30 = -5 EV) and reverse questions', () => {
    const { offerA, offerB } = getCorePricingOffers();
    expect(offerA.potAfterOpponentBet).toBe(80);
    expect(offerA.callCost).toBe(20);
    expect(offerA.finalPotIfCall).toBe(100);
    expect(offerA.evOfCall).toBe(5);
    expect(offerA.profitableAction).toBe('call');

    expect(offerB.potAfterOpponentBet).toBe(70);
    expect(offerB.callCost).toBe(30);
    expect(offerB.finalPotIfCall).toBe(100);
    expect(offerB.evOfCall).toBe(-5);
    expect(offerB.profitableAction).toBe('fold');

    const rev = generatePricingReverseQuestions('seed-rev-1');
    expect(rev.length).toBe(2);
    expect(rev[0].direction).toBe('price_to_breakeven');
    expect(rev[0].omittedCallTrapAnswer).toBeGreaterThan(rev[0].exactAnswer);
    expect(rev[1].direction).toBe('prob_to_max_price');
    expect(rev[1].exactAnswer).toBeGreaterThan(0);
  });

  it('computes Exercise 3 updating for 20-tile tight, 20-tile loose, and verified real card combos', () => {
    const tight = getUpdatingScenario('tight_value');
    expect(tight.priorAheadPct).toBe(50);
    expect(tight.betsFromBeatsYou).toBe(8);
    expect(tight.betsFromYouBeat).toBe(2);
    expect(tight.totalBettingCount).toBe(10);
    expect(tight.posteriorAheadPct).toBe(20);

    const loose = getUpdatingScenario('loose_bluffy');
    expect(loose.betsFromBeatsYou).toBe(6);
    expect(loose.betsFromYouBeat).toBe(6);
    expect(loose.totalBettingCount).toBe(12);
    expect(loose.posteriorAheadPct).toBe(50);

    const combos = getUpdatingScenario('card_combos');
    expect(combos.tiles.length).toBe(12);
    expect(combos.tiles.every((t) => Boolean(t.holeCards))).toBe(true);
  });

  it('separates user estimate EV from exercise model EV when they disagree', () => {
    const evalRes = evaluateDecisionAgainstModels({
      potAfterOpponentBet: 75,
      callCost: 25,
      userEstimatePct: 30,
      userAction: 'call',
      modelWinPct: 15,
    });
    expect(evalRes.breakEvenPct).toBe(25);
    expect(evalRes.evAtUserEstimate).toBe(5);
    expect(evalRes.evAtModelEstimate).toBe(-10);
    expect(evalRes.actionFollowedUserEstimate).toBe(true);
    expect(evalRes.actionMatchedModel).toBe(false);
    expect(evalRes.disagreementSummary).toContain('30%');
    expect(evalRes.disagreementSummary).toContain('15%');
  });

  it('excludes retries, hinted answers, and scripted outcomes from calibration and prevents score inflation', () => {
    const metrics = computeDecisionProgressMetrics([
      // 1 fresh unhinted unscripted attempt near 70% that hits
      {
        exerciseType: 'ex4_decision_review',
        isRetry: false,
        isScripted: false,
        usedHint: false,
        userEstimatePct: 70,
        trueProbabilityPct: null,
        actionFollowedUserEstimate: true,
        arithmeticErrorTag: null,
        revealed: true,
        outcomeHappened: true,
      },
      // Retry — MUST be excluded from calibration & consistency & calculable accuracy!
      {
        exerciseType: 'ex1_frequency',
        isRetry: true,
        isScripted: false,
        usedHint: false,
        userEstimatePct: 19.6,
        trueProbabilityPct: 19.6,
        actionFollowedUserEstimate: true,
        arithmeticErrorTag: null,
        revealed: true,
        outcomeHappened: true,
      },
      // Hinted — MUST be excluded from calibration & calculable accuracy!
      {
        exerciseType: 'ex1_frequency',
        isRetry: false,
        isScripted: false,
        usedHint: true,
        userEstimatePct: 19.6,
        trueProbabilityPct: 19.6,
        actionFollowedUserEstimate: null,
        arithmeticErrorTag: null,
        revealed: true,
        outcomeHappened: false,
      },
      // Scripted — MUST be excluded from calibration!
      {
        exerciseType: 'ex4_decision_review',
        isRetry: false,
        isScripted: true,
        usedHint: false,
        userEstimatePct: 35,
        trueProbabilityPct: null,
        actionFollowedUserEstimate: true,
        arithmeticErrorTag: null,
        revealed: true,
        outcomeHappened: false,
      },
      // Real pricing mistake (omitted call from final pot)
      {
        exerciseType: 'ex2_pricing',
        isRetry: false,
        isScripted: false,
        usedHint: false,
        userEstimatePct: 33.3,
        trueProbabilityPct: 25,
        actionFollowedUserEstimate: null,
        arithmeticErrorTag: 'omitted_call_from_final_pot',
        revealed: true,
        outcomeHappened: null,
      },
    ]);

    // Only the 1 fresh unhinted unscripted revealed event counts for calibration!
    expect(metrics.calibrationTotalForecasts).toBe(1);
    const bucket70 = metrics.calibrationBuckets.find((b) => b.label === '61–80%')!;
    expect(bucket70.count).toBe(1);
    expect(bucket70.observedPct).toBe(100);

    // Only the 1 non-retry unhinted calculable attempt counts (retry & hinted excluded!)
    expect(metrics.calculableCount).toBe(1);
    expect(metrics.meanAbsoluteEstimateErrorPct).toBe(8.3);

    // Observation accurately cites the omitted-call pricing mistake
    expect(metrics.observation.message).toContain('leaving your own call out of the final pot');
    expect(metrics.observation.recommendedExercise).toBe('ex2_pricing');
  });

  it('produces fresh unscripted Exercise 4 spots with verified model equity', () => {
    const fresh = getDecisionReviewSpot('fresh', 'fresh-check-42');
    expect(fresh.isScripted).toBe(false);
    expect(fresh.modelWinPct).toBeGreaterThan(0);
    expect(fresh.modelWinPct).toBeLessThan(100);
    expect(fresh.finalPotIfCall).toBe(fresh.potAfterOpponentBet + fresh.callCost);
  });
});
