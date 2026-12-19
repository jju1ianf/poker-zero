import { it, expect, describe } from 'vitest';
import {
  LiveMove,
  LiveRequest,
  runLiveRequest,
  liveView,
  lessons,
  defaultHouse,
  assertChipConservation,
  createHand,
  applyAction,
  getLegalActions,
  replayHandToStep,
  remainingCombos,
  parseCards,
  recommended,
  getBeginnerHud,
} from '../src/index.js';

function game(options: Omit<Extract<LiveRequest, { type: 'open' }>, 'type'> = {}) {
  let i = 0;
  const input = () => ({ seed: 'study-' + i, id: 'hand-' + i, now: new Date(1000 * i++).toISOString() });
  let row = runLiveRequest(null, { type: 'open', ...options }, input());
  const view = () => liveView(row);
  const move = (move: LiveMove) => {
    const { handId, revision } = view();
    row = runLiveRequest(row, { type: 'move', handId, revision, move }, input());
    return view();
  };
  function answer(value?: string) {
    const q = view().question!;
    const choice = value ? q.options.indexOf(value) : 0;
    expect(choice, value).toBeGreaterThanOrEqual(0);
    const f = move({ type: 'answer', choice });
    if (value) expect(f.feedback?.right).toBe(true);
    move({ type: 'continue' });
    return f.feedback!;
  }
  function finish() {
    for (let n = 0; n < 100; n++) {
      const v = view();
      if (v.school.pending) {
        move({ type: 'rate', rating: 'Unsure' });
        continue;
      }
      if (v.isComplete) return v;
      if (v.question) {
        answer();
        continue;
      }
      if (v.actingSeat !== 0) move({ type: 'fast' });
      else move({ type: 'play', action: { type: v.legal?.canCheck ? 'check' : 'call' } });
    }
    throw Error('Stalled hand');
  }
  return {
    move,
    get v() {
      return view();
    },
    get row() {
      return row;
    },
    answer,
    finish,
  };
}
describe('Training dealer', () => {
  for (const [scenario] of lessons)
    it(
      'deals, plays and replays ' + scenario,
      () => {
        for (let variation = 0; variation < 3; variation++) {
          const g = game({ scenario });
          for (let i = 0; i < variation; i++) {
            g.finish();
            g.move({ type: 'deal', scenario });
          }
          const { v } = g;
          expect(v.actingSeat).toBe(0);
          expect(v.question).toBeDefined();
          expect(v.players.slice(1).every((p) => !p.cards)).toBe(true);
          expect(v.school.decisions).toBe(v.school.journal.length);
          expect(new Set(g.row.state.deck.map((c) => c.id)).size).toBe(52);
          if (scenario === 'locked') {
            expect(v.advice?.topic).toMatch(/two-card/);
            expect(v.draws?.byRiverHitPct).toBe(35);
            expect(v.legal?.canRaise).toBe(false);
          }
          if (scenario === 'overbet') expect(v.price!.callCost).toBeGreaterThan(v.pot / 2);
          if (scenario === 'straddle') expect(v.legal?.minRaiseTo).toBe(8);
          if (scenario === 'multi') expect(v.players.filter((p) => !p.folded)).toHaveLength(6);
          const end = g.finish();
          expect(end.school.cash.count).toBe(0);
          expect(end.school.stats).toEqual([]);
          expect(end.school.completed).toBe(variation + 1);
          const replay = replayHandToStep(g.row.record, end.actions.length);
          assertChipConservation(replay);
          expect(replay.resolution).toEqual(end.resolution);
          expect(g.move({ type: 'deal' }).players[0].start).toBe(200);
        }
      },
      15000,
    );
  it('keeps a cash stack and button across drills and a cash-out', () => {
    const g = game({ mode: 'off' });
    const end = g.finish();
    g.move({ type: 'deal', scenario: 'draw' });
    expect(g.finish().school.stats).toEqual(end.school.stats);
    const next = g.move({ type: 'deal', rebuy: true });
    expect(next.buttonSeat).toBe(1);
    expect(next.players[0].start).toBe(end.players[0].stack < 2 ? 200 : end.players[0].stack);
    expect(() => g.move({ type: 'cashout' })).toThrow();
    g.finish();
    g.move({ type: 'cashout' });
    expect(() => g.move({ type: 'deal' })).toThrow();
    const fresh = g.move({ type: 'restart', mode: 'auto' });
    expect(fresh.school.previous).toMatch(/3 hands/);
    expect(fresh.school.journal.length).toBeGreaterThan(0);
    expect(fresh.invested).toBe(200);
  });
});

describe('Learning and review', () => {
  it('uses demonstrated mastery and supports skipping and revisiting', () => {
    const g = game();
    g.answer('Devon');
    g.move({ type: 'fast' });
    g.answer('Call');
    expect(g.v.school.score).toBe(2);
    g.move({ type: 'play', action: { type: 'call' } });
    g.move({ type: 'fast' });
    g.answer('Maya');
    expect(g.v.school.mastered).toEqual([1]);
    g.finish();
    expect(g.move({ type: 'deal' }).school.level).toBe(2);
    for (const n of [7, 5, 3, 1, 6, 4, 2]) expect(g.move({ type: 'level', level: n }).school.level).toBe(n);
    expect(() => g.move({ type: 'level', level: 0 })).toThrow();
    expect(recommended({ Draws: { right: 0, total: 2, streak: 0 } }, 1)).toBe('draw');
  });
  it('offers a focused question for each of seven levels', () => {
    for (const [i, skill] of [
      'Basics',
      'Hand',
      'Price',
      'Ranges',
      'Strategy',
      'Etiquette',
      'Theory',
    ].entries()) {
      const g = game({ level: i + 1 });
      for (let n = 0; g.v.actingSeat !== 0 && n < 18; n++) {
        if (g.v.question) g.answer();
        else g.move({ type: 'fast' });
      }
      if (i === 1) expect(['Position', 'Hand']).toContain(g.v.question?.skill);
      else expect(g.v.question?.skill).toBe(skill);
    }
  });
  it('updates weighted ranges and blocks impossible combinations', () => {
    const map = remainingCombos(parseCards(['Ah', 'Qh']));
    expect(map.AA).toBe(3);
    expect(map.AQs).toBe(3);
    expect(map.AQo).toBe(6);
    expect(Object.values(map).reduce((a, b) => a + b, 0)).toBe(1225);
    const g = game();
    expect(() => g.move({ type: 'range', seat: 7, weights: { XX: 1 } })).toThrow();
    expect(() => g.move({ type: 'range', seat: 0, weights: { AA: 1 } })).toThrow();
    g.move({ type: 'range', seat: 7, weights: { KK: 1, AQs: 2 } });
    g.answer('Devon');
    g.move({ type: 'fast' });
    g.answer('Call');
    g.move({ type: 'play', action: { type: 'call' } });
    g.move({ type: 'fast' });
    g.move({ type: 'range', seat: 7, weights: { KK: 2 } });
    expect(g.v.shownReads).toHaveLength(0);
    expect(g.finish().shownReads.map((r) => [r.street, r.actual, r.weight])).toEqual([
      ['preflop', 'KK', 1],
      ['flop', 'KK', 2],
    ]);
  });
  it('conceals an all-in runout, preserves grades across reload, then offers a blind retry', () => {
    const g = game({ scenario: 'locked' });
    g.answer('35%');
    g.answer();
    const v = g.move({ type: 'play', action: { type: 'call', note: 'draw' }, equity: 30 });
    expect(v.school.pending).toBe(true);
    expect(v.board).toHaveLength(3);
    expect(v.school.journal[0].net).toBeUndefined();
    expect(v.school.journal[0].math).toContain('30%');
    expect(v.resolution).toBeNull();
    expect(liveView(JSON.parse(JSON.stringify(g.row)))).toEqual(v);
    expect(() => g.move({ type: 'deal' })).toThrow();
    const end = g.move({ type: 'rate', rating: 'Rethink' });
    expect(end.board).toHaveLength(5);
    expect(end.school.journal[0].marked).toBe(true);
    expect(end.school.rethink).toBe(1);
    const { id, at } = end.school.journal[0];
    expect(() => g.move({ type: 'retry', id, at, choice: 'Raise' })).toThrow();
    const retried = g.move({ type: 'retry', id, at, choice: 'Fold' });
    expect(retried.school.journal[0].revisit).toBe('Fold');
    expect(retried.players).toEqual(end.players);
  });
  it('pauses after folding for observations and never grades a prediction as a mistake', () => {
    const g = game({ scenario: 'multi' });
    while (g.v.question) g.answer();
    g.move({ type: 'play', action: { type: 'fold' } });
    for (let i = 0; i < 16 && !g.v.school.pending && !g.v.isComplete; i++) {
      if (g.v.question?.skill === 'Watch') {
        const old = g.v.school.sessionSkills;
        g.answer();
        expect(g.v.school.sessionSkills).toEqual(old);
        expect(g.v.school.reflect.length).toBeGreaterThan(0);
        return;
      }
      if (g.v.question) g.answer();
      else g.move({ type: 'fast' });
    }
    throw Error('Expected observation');
  });
});
describe('Compatibility and session integrity', () => {
  it('resumes an earlier release with an incomplete lesson, including graded answers', () => {
    const g = game({ mode: 'always' });
    g.answer('Devon');
    g.move({ type: 'fast' });
    const legacy = JSON.parse(JSON.stringify(g.row));
    delete legacy.meta.session.school;
    legacy.meta.session.mode = 'auto';
    const view = liveView(legacy);
    expect(view.question?.skill).toBe('Ranges');
    expect(view.answers[0].answer).toBe('Devon');
    const upgraded = runLiveRequest(
      legacy,
      { type: 'move', handId: view.handId, revision: view.revision, move: { type: 'answer', choice: 0 } },
      { id: 'new', seed: 'new', now: '2026-01-01T00:00:00.000Z' },
    );
    expect(upgraded.state).toEqual(legacy.state);
    expect(liveView(upgraded).answers).toHaveLength(2);
  });
  it('balances a long straddled table with fees, short stacks, tips and rebuys', () => {
    const g = game({ mode: 'off', house: { ...defaultHouse, straddle: true, rakePct: 10, tip: 2 } });
    let fees = 0;
    for (let n = 0; n < 36; n++) {
      const t = g.finish();
      assertChipConservation(g.row.state);
      fees += (t.resolution?.fees?.rake ?? 0) + (t.resolution?.fees?.tip ?? 0);
      expect(t.school.fees).toBe(fees);
      expect(t.school.stats[7].hands).toBe(n + 1);
      expect(replayHandToStep(g.row.record, t.actions.length).resolution).toEqual(t.resolution);
      g.move({ type: 'deal', rebuy: true });
    }
    expect(fees).toBeGreaterThan(0);
  }, 20000);
});
describe('House options', () => {
  const house = { ...defaultHouse, straddle: true, rakePct: 5, tip: 1 };
  it('sets the straddle, resets the minimum on the flop and awards the net pot', () => {
    let t = game({ mode: 'off', house }).row.state;
    expect(t.actingSeat).toBe(4);
    expect(t.pot).toBe(7);
    expect(getLegalActions(t)?.minRaiseTo).toBe(8);
    while (t.street === 'preflop')
      t = applyAction(t, { type: getLegalActions(t)?.canCheck ? 'check' : 'call' });
    expect(t.actingSeat).toBe(1);
    expect(getLegalActions(t)?.minBet).toBe(2);
    t = applyAction(t, { type: 'bet', amount: 10 });
    expect(getBeginnerHud(t, 2).potOddsWhenFacingBet).toMatchObject({ fees: 3, finalPot: 53 });
    while (!t.isComplete) t = applyAction(t, { type: getLegalActions(t)?.canCheck ? 'check' : 'call' });
    expect(t.resolution?.fees).toEqual({ rake: 5, tip: 1 });
    assertChipConservation(t);
  });
  it('handles no flop, uncalled bets, split main and side pots', () => {
    const g = game({ mode: 'off', house });
    let t = g.row.state;
    while (!t.isComplete) t = applyAction(t, { type: 'fold' });
    expect(t.resolution?.fees).toEqual({ rake: 0, tip: 0 });
    t = g.row.state;
    while (t.street === 'preflop')
      t = applyAction(t, { type: getLegalActions(t)?.canCheck ? 'check' : 'call' });
    t = applyAction(t, { type: 'bet', amount: 100 });
    while (!t.isComplete) t = applyAction(t, { type: 'fold' });
    expect(t.resolution?.fees).toEqual({ rake: 1, tip: 1 });
    assertChipConservation(t);
    t = createHand({
      handId: 'side',
      seed: 'side',
      buttonSeat: 0,
      config: { seatCount: 3, smallBlind: 1, bigBlind: 2, rakePct: 5, rakeCap: 5, tip: 1 },
      players: [20, 60, 60].map((stack, seat) => ({
        id: String(seat),
        name: String(seat),
        stack,
        seat,
        isHuman: !seat,
      })),
      customDeckIds: ['2c', '3d', '4s', '5c', '6d', '7c', 'Ah', 'Kh', 'Qh', 'Jh', 'Th'],
    });
    t = applyAction(t, { type: 'raise', amount: 20 });
    t = applyAction(t, { type: 'raise', amount: 60 });
    t = applyAction(t, { type: 'call' });
    expect(t.resolution?.fees).toEqual({ rake: 3, tip: 1 });
    expect(t.resolution?.pots.map((p) => p.potAmount)).toEqual([56, 80]);
    assertChipConservation(t);
    expect(() => g.move({ type: 'settings', house: { ...house, rakePct: -1 } })).toThrow();
  });
});
