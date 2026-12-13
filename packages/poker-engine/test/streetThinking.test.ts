import { describe, expect, it } from 'vitest';
import {
  Card,
  analyzeBoardTexture,
  buildStreetThinkingGuide,
  classifyPreflopTier,
  evaluateGuidedDecisionNote,
  parseCards,
} from '../src/index.js';

describe('Street-by-street thinking, board texture, and game theory engine', () => {
  it('classifies preflop tiers and advises skipping draw math preflop', () => {
    const ak = parseCards(['Ah', 'Kd']) as [Card, Card];
    const trash = parseCards(['9c', '3d']) as [Card, Card];
    expect(classifyPreflopTier(ak).tier).toBe('premium');
    expect(classifyPreflopTier(trash).tier).toBe('marginal');

    const guide = buildStreetThinkingGuide({
      street: 'preflop',
      holeCards: ak,
      board: [],
      pot: 3,
      callAmount: 1,
      positionLabel: 'BTN',
      seatCount: 2,
    });
    expect(guide.street).toBe('preflop');
    expect(guide.probabilityRole).toBe('not_draw_math');
    expect(guide.gameTheoryConcept).toContain('Position');
    expect(guide.shortCue).toContain('Skip draw odds');
  });

  it('analyzes dry vs wet vs monotone board textures accurately', () => {
    expect(analyzeBoardTexture(parseCards(['Ad', '8c', '4s'])).type).toBe('dry');
    expect(analyzeBoardTexture(parseCards(['Jh', 'Th', '8c'])).type).toBe('wet');
    expect(analyzeBoardTexture(parseCards(['Kh', '9h', '4h'])).type).toBe('monotone');
    expect(analyzeBoardTexture(parseCards(['Kd', 'Kc', '5s'])).type).toBe('paired');
  });

  it('gives Flop draw outs vs Value guidance and Turn exact 1-card odds', () => {
    const flushDraw = parseCards(['Ah', 'Th']) as [Card, Card];
    const turnGuide = buildStreetThinkingGuide({
      street: 'turn',
      holeCards: flushDraw,
      board: parseCards(['Kh', '7h', '4c', '2d']),
      pot: 80,
      callAmount: 16,
      positionLabel: 'BTN',
      seatCount: 6,
    });
    expect(turnGuide.street).toBe('turn');
    expect(turnGuide.probabilityRole).toBe('exact_one_card');
    expect(turnGuide.probabilityGuidance).toContain('9 ÷ 46 = 19.6%');
    expect(turnGuide.probabilityGuidance).toContain('16.7%');
    expect(turnGuide.gameTheoryConcept).toContain('Polarization');
  });

  it('shifts River probabilities to 0-outs Bluff-Catching vs Pot Odds', () => {
    const pair = parseCards(['Kh', 'Qd']) as [Card, Card];
    const riverGuide = buildStreetThinkingGuide({
      street: 'river',
      holeCards: pair,
      board: parseCards(['As', 'Kc', '8d', '4s', '2h']),
      pot: 80,
      callAmount: 20,
      positionLabel: 'BTN',
      seatCount: 2,
    });
    expect(riverGuide.street).toBe('river');
    expect(riverGuide.probabilityRole).toBe('range_bluff_catch');
    expect(riverGuide.probabilityBadge).toContain('0 Outs');
    expect(riverGuide.probabilityGuidance).toContain('20%');
    expect(riverGuide.actionLens).toContain('BLUFF-CATCHER');
  });

  it('produces constructive guided decision micro-coaching notes', () => {
    const ak = parseCards(['Ah', 'Kd']) as [Card, Card];
    const limpNote = evaluateGuidedDecisionNote({
      street: 'preflop',
      action: 'call',
      holeCards: ak,
      board: [],
      potBefore: 3,
      callAmountBefore: 1,
    });
    expect(limpNote).toContain('RAISING');

    const checkTopPairNote = evaluateGuidedDecisionNote({
      street: 'flop',
      action: 'check',
      holeCards: ak,
      board: parseCards(['Ad', '8c', '4s']),
      potBefore: 4,
      callAmountBefore: 0,
    });
    expect(checkTopPairNote).toContain('VALUE BET');
  });
});
