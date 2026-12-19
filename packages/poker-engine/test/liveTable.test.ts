import { describe, expect, it } from 'vitest';
import { InstructorMode, liveView, LiveMove, runLiveRequest, replayHandToStep } from '../src/index.js';

function table(mode: InstructorMode = 'always') {
  let serial = 0;
  const input = () => ({ id: 'live-' + ++serial, seed: 'seed-' + serial, now: '2026-01-01T00:00:00.000Z' });
  let row = runLiveRequest(null, { type: 'open', mode }, input());
  function move(move: LiveMove) {
    const { handId, revision } = liveView(row);
    row = runLiveRequest(row, { type: 'move', move, handId, revision }, input());
    return liveView(row);
  }
  return {
    get row() {
      return row;
    },
    get v() {
      return liveView(row);
    },
    move,
    fast: () => move({ type: 'fast' }),
    answer(text: string) {
      const choice = liveView(row).question!.options.indexOf(text);
      expect(choice, text).toBeGreaterThanOrEqual(0);
      expect(move({ type: 'answer', choice }).feedback?.right, text).toBe(true);
      move({ type: 'continue' });
    },
  };
}

describe('Live $1/$2', () => {
  it('teaches one decision at a time, tags notes, compares the call price and reconstructs the showdown', () => {
    const t = table();
    expect(t.v.players.map((p) => p.bet)).toEqual([0, 1, 2, 0, 0, 0, 0, 0, 0]);
    expect(t.v.pot).toBe(3);
    expect(t.v.question).not.toHaveProperty('correct');
    expect(() => t.fast()).toThrow(/question/);
    t.answer('Devon');
    t.fast();
    t.answer('Reweight possible hands');
    t.fast();
    t.answer('Cards, seat and action');
    t.answer('$8');
    expect(() => t.fast()).toThrow(/your own/);
    expect(() => t.move({ type: 'play', action: { type: 'raise', amount: 9 } })).toThrow();
    const call = () => t.move({ type: 'play', action: { type: 'call' } });
    call();
    t.fast();
    t.answer('Maya');
    t.fast();
    t.answer('High Card');
    t.answer('Next card');
    t.answer('19.4%');
    expect(t.v.price).toMatchObject({ callCost: 6, finalPot: 31 });
    call();
    t.fast();
    t.answer('19.6%');
    t.answer('19.6%');
    t.answer('Hits and wins differ');
    call();
    t.fast();
    t.answer('One Pair');
    t.answer('20.7%');
    t.answer('A-J or a missed 10♥ 9♥');
    t.answer('My share vs their betting range');
    t.answer('20.7% of her bets');
    expect(t.v.players.slice(1).every((p) => p.cards === null)).toBe(true);
    expect(() => t.move({ type: 'play', action: { type: 'call' }, equity: 101 })).toThrow(/pot share/);
    const pending = t.move({ type: 'play', action: { type: 'call', note: 'missed hearts' }, equity: 25 });
    expect(pending.school.pending).toBe(true);
    expect(pending.resolution).toBeNull();
    const end = t.move({ type: 'rate', rating: 'Sound' });
    expect(end.actions.at(-1)).toMatchObject({
      markedForReview: true,
      note: expect.stringContaining('call EV +3.75'),
    });
    expect(end.players[0].stack).toBe(158);
    expect(end.players.filter((p) => p.cards).map((p) => p.name)).toEqual(['You', 'Maya']);
    expect(replayHandToStep(t.row.record, end.actions.length).resolution).toEqual(end.resolution);
    const next = t.move({ type: 'deal' });
    expect(next).toMatchObject({ hand: 2, buttonSeat: 1, scripted: false, answers: [] });
    expect(next.players[0].start).toBe(158);
    expect(next.skills.Price?.right).toBe(4);
  });
  it('persists a miss and rejects stale, duplicate and out-of-turn commands', () => {
    const t = table();
    const v = t.move({ type: 'answer', choice: t.v.question!.options.indexOf('Leo') });
    const input = { id: 'new', seed: 'new', now: '' };
    expect(v.feedback?.right).toBe(false);
    expect(liveView(runLiveRequest(JSON.parse(JSON.stringify(t.row)), { type: 'open' }, input))).toEqual(v);
    expect(() => t.move({ type: 'answer', choice: 0 })).toThrow();
    expect(() =>
      runLiveRequest(t.row, { type: 'move', handId: v.handId, revision: 0, move: { type: 'step' } }, input),
    ).toThrow(/changed/);
    t.move({ type: 'continue' });
    expect(() => t.move({ type: 'play', action: { type: 'fold' } })).toThrow(/turn/);
    expect(() => t.move({ type: 'deal' })).toThrow(/Finish/);
    t.move({ type: 'mode', mode: 'off' });
    t.fast();
    t.move({ type: 'play', action: { type: 'fold' } });
    t.fast();
    expect(t.v.isComplete).toBe(true);
    expect(t.v.players.slice(1).every((p) => p.cards === null)).toBe(true);
  });
  it('does not expose the deck, seed or folded hands, or use private cards for questions', () => {
    const t = table();
    t.answer('Devon');
    t.fast();
    t.answer('Reweight possible hands');
    t.fast();
    const other = structuredClone(t.row);
    [other.state.players[7].holeCards, other.state.players[5].holeCards] = [
      other.state.players[5].holeCards,
      other.state.players[7].holeCards,
    ];
    expect(liveView(other)).toEqual(t.v);
    expect(JSON.stringify(t.v)).not.toMatch(/deck|seed|holeCards|customDeckIds/);
  });
  it('reduces prompts after a streak, restores weak skills and allows full coaching', () => {
    const t = table('off');
    expect(t.v.scripted).toBe(false);
    const session = t.row.meta.session as {
      hand: number;
      mode: InstructorMode;
      startingSkills: { Order: { streak: number; right: number; total: number } };
    };
    session.hand = 5;
    session.mode = 'auto';
    session.startingSkills = { Order: { streak: 2, right: 2, total: 2 } };
    expect(t.v.question).toBeUndefined();
    session.startingSkills.Order.streak = 0;
    expect(t.v.question?.skill).toBe('Order');
    session.startingSkills.Order.streak = 3;
    expect(t.move({ type: 'mode', mode: 'always' }).question?.skill).toBe('Order');
  });
  it('practices hypothetical hand comparisons in shuffled deals without exposing a real holding', () => {
    const t = table('off');
    let examples = 0;
    for (let i = 0; i < 6; i++) {
      while (!t.v.isComplete) {
        if (t.v.actingSeat !== 0) {
          t.fast();
          continue;
        }
        if (['turn', 'river'].includes(t.v.street)) {
          t.move({ type: 'mode', mode: 'always' });
          while (t.v.question) {
            const { skill, options, prompt } = t.v.question;
            expect(new Set(options).size).toBe(3);
            if (skill === 'Reading') {
              examples++;
              expect(prompt).toContain('Suppose one opponent');
              const other = structuredClone(t.row);
              [other.state.players[3].holeCards, other.state.players[5].holeCards] = [
                other.state.players[5].holeCards,
                other.state.players[3].holeCards,
              ];
              expect(liveView(other).question).toEqual(t.v.question);
            }
            t.move({ type: 'answer', choice: 0 });
            t.move({ type: 'continue' });
          }
          t.move({ type: 'mode', mode: 'off' });
        }
        t.move({ type: 'play', action: { type: t.v.legal?.canCheck ? 'check' : 'call' } });
      }
      t.move({ type: 'deal', rebuy: true });
    }
    expect(examples).toBeGreaterThan(0);
  }, 15000);
  it('rotates all nine seats, conserves chips, caps all-ins, and requires consent for a rebuy', () => {
    const t = table('off');
    let rebuys = 0,
      invested = 200;
    for (let i = 0; i < 45; i++) {
      expect(t.v.buttonSeat).toBe(i % 9);
      expect(t.v.actingSeat).toBe((i + 3) % 9);
      expect(new Set(t.v.players.map((p) => p.pos)).size).toBe(9);
      const total = t.v.players.reduce((sum, p) => sum + p.start, 0);
      for (let n = 0; !t.v.isComplete; n++) {
        expect(n).toBeLessThan(120);
        const v = t.v;
        expect(v.question).toBeUndefined();
        expect(v.players.reduce((sum, p) => sum + p.stack, v.pot)).toBe(total);
        const l = v.legal;
        if (v.actingSeat !== 0) t.move({ type: 'step' });
        else if (l?.canRaise && i % 2 === 0)
          t.move({ type: 'play', action: { type: 'raise', amount: l.maxRaiseTo } });
        else if (l?.canBet && i % 2 === 0)
          t.move({ type: 'play', action: { type: 'bet', amount: l.maxBet } });
        else t.move({ type: 'play', action: { type: l?.canCheck ? 'check' : 'call' } });
      }
      const stacks = t.v.players.map((p) => p.stack);
      expect(stacks.reduce((a, b) => a + b, 0)).toBe(total);
      if (stacks[0] < 2) {
        expect(() => t.move({ type: 'deal' })).toThrow(/rebuy/);
        rebuys++;
        invested += 200 - stacks[0];
      }
      const next = t.move({ type: 'deal', rebuy: true });
      expect(next.invested).toBe(invested);
      expect(next.players.map((p) => p.start)).toEqual(stacks.map((n) => (n < 2 ? 200 : n)));
    }
    expect(rebuys).toBeGreaterThan(0);
  }, 20000);
});
