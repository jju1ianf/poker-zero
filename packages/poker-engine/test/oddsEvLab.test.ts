import { describe, expect, it } from 'vitest';
import {
  POKER_STUDY_MODULES,
  buildBetSizingEvScenarios,
  buildDrawProbabilityScenarios,
  buildPositionDecisionScenarios,
  calculateBluffBreakEvenFoldPct,
  calculateCallBreakEvenPct,
  getAllPokerStudyLessons,
} from '../src/index.js';

describe('Odds, EV & Strategy Guide engine', () => {
  it('matches exact outs, unseen card counts, and Rule of 4/2 for all draw scenarios', () => {
    const scenarios = buildDrawProbabilityScenarios();
    expect(scenarios).toHaveLength(5);

    const flush = scenarios.find((s) => s.id === 'draw_turn_flush')!;
    expect(flush.exactOuts).toBe(9);
    expect(flush.unseenCards).toBe(46);
    expect(flush.exactNextCardPct).toBe(19.6);
    expect(flush.ruleOf2Or4Pct).toBe(18);
    expect(flush.breakEvenCallPct).toBe(16.7);
    expect(flush.shouldCallDirectOdds).toBe(true);

    const oesd = scenarios.find((s) => s.id === 'draw_turn_oesd')!;
    expect(oesd.exactOuts).toBe(8);
    expect(oesd.exactNextCardPct).toBe(17.4);
    expect(oesd.breakEvenCallPct).toBe(33.3);
    expect(oesd.shouldCallDirectOdds).toBe(false);

    const combo = scenarios.find((s) => s.id === 'draw_flop_combo')!;
    expect(combo.street).toBe('flop');
    expect(combo.unseenCards).toBe(47);
    expect(combo.exactOuts).toBe(15);
    expect(combo.exactByRiverPct).toBe(54.1);
    expect(combo.shouldCallDirectOdds).toBe(true);
  });

  it('computes exact value bet sizing EV and bluff fold-equity EV', () => {
    const scenarios = buildBetSizingEvScenarios();
    expect(scenarios).toHaveLength(2);

    const val = scenarios.find((s) => s.id === 'bet_ev_value_river')!;
    expect(val.bestOptionId).toBe('val_med');
    const med = val.options.find((o) => o.id === 'val_med')!;
    const small = val.options.find((o) => o.id === 'val_small')!;
    const over = val.options.find((o) => o.id === 'val_over')!;
    expect(med.ev).toBe(137.5);
    expect(med.ev).toBeGreaterThan(small.ev);
    expect(med.ev).toBeGreaterThan(over.ev);

    const bluff = scenarios.find((s) => s.id === 'bet_ev_bluff_fold_eq')!;
    expect(bluff.bestOptionId).toBe('bluff_half');
    expect(bluff.options.find((o) => o.id === 'bluff_half')?.ev).toBe(10);
    expect(bluff.options.find((o) => o.id === 'bluff_pot')?.ev).toBe(-10);

    expect(calculateBluffBreakEvenFoldPct(50, 100)).toBe(33.3);
    expect(calculateBluffBreakEvenFoldPct(100, 100)).toBe(50);
    expect(calculateCallBreakEvenPct(20, 80)).toBe(20);
    expect(calculateCallBreakEvenPct(30, 70)).toBe(30);
  });

  it('contrasts UTG Fold vs BTN Raise on exact same K♠ J♦', () => {
    const scenarios = buildPositionDecisionScenarios();
    expect(scenarios).toHaveLength(3);
    const utg = scenarios.find((s) => s.id === 'pos_kj_utg')!;
    const btn = scenarios.find((s) => s.id === 'pos_kj_btn')!;
    expect(utg.recommendedAction).toBe('fold');
    expect(btn.recommendedAction).toBe('raise');
    expect(utg.holeCards.map((c) => c.id)).toEqual(btn.holeCards.map((c) => c.id));
  });

  it('validates Subway Poker Study Guide modules and quick checks', () => {
    expect(POKER_STUDY_MODULES).toHaveLength(4);
    const lessons = getAllPokerStudyLessons();
    expect(lessons.length).toBeGreaterThanOrEqual(5);
    for (const lesson of lessons) {
      expect(lesson.keyTakeaways.length).toBeGreaterThanOrEqual(2);
      expect(lesson.quickCheck.options.some((o) => o.id === lesson.quickCheck.correctOptionId)).toBe(true);
    }
  });
});
