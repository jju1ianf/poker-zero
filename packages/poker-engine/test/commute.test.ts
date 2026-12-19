import { describe, expect, it } from 'vitest';
import {
  Card,
  TableState,
  analyzeDraws,
  applyAction,
  assertChipConservation,
  backupData,
  buildStreetThinkingGuide,
  createHand,
  getBeginnerHud,
  getLegalActions,
  getRaisePreview,
  parseCards,
  getBotActionForState,
  toHandRecord,
  replayHandToStep,
} from '../src/index.js';

function hand(...stacks: number[]) {
  return createHand({
    handId: 'edge-case',
    seed: 'commute',
    buttonSeat: 0,
    config: { smallBlind: 1, bigBlind: 2, seatCount: stacks.length },
    players: stacks.map((stack, seat) => ({
      seat,
      stack,
      id: String(seat),
      name: 'Player ' + seat,
      isHuman: !seat,
    })),
  });
}
const raise = (s: TableState, amount: number) => applyAction(s, { type: 'raise', amount });
const call = (s: TableState) => applyAction(s, { type: 'call' });
const fold = (s: TableState) => applyAction(s, { type: 'fold' });

describe('Live decisions and call prices', () => {
  it('reopens after cumulative short raises only for players facing a full increase', () => {
    let s = hand(19, 100, 100, 100, 13, 100);
    s = raise(s, 10);
    expect(getRaisePreview(s, 4, 13).nextPlayerMustCall).toBe(13);
    s = raise(s, 13);
    s = call(s);
    s = raise(s, 19);
    s = fold(fold(s));
    expect(getLegalActions(s)).toMatchObject({ seat: 3, canRaise: true, minRaiseTo: 27 });
    s = call(s);
    expect(getLegalActions(s)).toMatchObject({ seat: 5, canRaise: false, raiseBlockedByShortAllIn: true });
    assertChipConservation(call(s));
  });

  it('requires a full blind while two players can act, then runs out when only matched chips remain', () => {
    const s = hand(100, 100, 1);
    expect(getLegalActions(s)?.callAmount).toBe(2);
    expect(fold(s).isComplete).toBe(true);
    expect(hand(100, 1, 1).currentBet).toBe(1);
  });

  it('excludes excess chips from the price of an all-in call', () => {
    const s = raise(hand(100, 8), 100);
    expect(getBeginnerHud(s, 1).potOddsWhenFacingBet).toMatchObject({
      potAfterBet: 10,
      callCost: 6,
      finalPot: 16,
      requiredEquityPct: 37.5,
    });
    expect(getLegalActions(raise(hand(8, 100), 8))?.canRaise).toBe(false);
    expect(() => raise(hand(100, 100), 4.25)).toThrow(/whole chips/);
    assertChipConservation(call(s));
  });

  it('replays a historical unmatched raise without allowing it in live play', () => {
    const s = raise(hand(8, 100), 8);
    expect(() => raise(s, 16)).toThrow();
    const record = toHandRecord(s, { mode: 'independent', heroSeat: 0, createdAt: 'test' });
    record.actions.push({
      ...s.actions[0],
      index: 1,
      seat: 1,
      playerName: 'Player 1',
      type: 'raise',
      addedAmount: 14,
      totalBet: 16,
      potBefore: 10,
      potAfter: 24,
      isAllIn: false,
    });
    const result = replayHandToStep(record, 2);
    expect(result.isComplete).toBe(true);
    assertChipConservation(result);
  });

  it('keeps the scripted cautious opponent checking QJ but raises AA after a limp', () => {
    const s = call(hand(100, 100));
    s.players[1].archetype = 'cautious_beginner';
    s.players[1].holeCards = parseCards(['Qs', 'Jh']) as [Card, Card];
    expect(getBotActionForState(s, 1).type).toBe('check');
    s.players[1].holeCards = parseCards(['As', 'Ah']) as [Card, Card];
    expect(getBotActionForState(s, 1).type).toBe('raise');
  });

  it('does not claim private straight outs when only the board improves', () => {
    expect(analyzeDraws(parseCards(['2s', '3c']), parseCards(['7h', '8s', '9d', 'Tc'])).straightOuts).toEqual(
      [],
    );
  });

  it('prices one card on a live flop and two when betting is locked', () => {
    const draw = {
      street: 'flop' as const,
      holeCards: parseCards(['Ah', 'Qh']) as [Card, Card],
      board: parseCards(['Kh', '7h', '4c']),
      pot: 8,
      callAmount: 3,
      positionLabel: 'BTN',
      seatCount: 2,
    };
    const live = buildStreetThinkingGuide(draw);
    expect(live.probabilityBadge).toMatch(/19.1% next/);
    expect(live.probabilityGuidance).toContain('A hit can still lose');
    expect(buildStreetThinkingGuide({ ...draw, noFurtherBetting: true }).probabilityBadge).toMatch(
      /35% by river/,
    );
  });

  it('keeps version 1 backups readable and rejects incomplete version 2 or malformed records', () => {
    const data = {
      settings: {},
      resumeState: { routeKey: 'welcome' },
      lessonProgress: [],
      hands: [],
      activeTables: [],
      skillAttempts: [],
    };
    const old = { app: 'poker-zero', schemaVersion: 1, data };
    expect(backupData(old)).toBe(data);
    expect(() => backupData({ ...old, schemaVersion: 2 })).toThrow(/decisionSessions/);
    expect(() => backupData({ ...old, data: { ...data, hands: [{ handId: 'broken' }] } })).toThrow(
      /hand entry/,
    );
  });
});
