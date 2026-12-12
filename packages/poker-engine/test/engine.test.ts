import { describe, expect, it } from 'vitest';
import {
  DRILL_CATEGORIES,
  applyAction,
  assertChipConservation,
  calculatePotOdds,
  calculateSidePots,
  checkBestFiveSelection,
  compareHands,
  createHand,
  decideBotAction,
  describeCardPlain,
  evaluateBestFive,
  evaluateFiveCardHand,
  explainComparison,
  extractBotObservation,
  generateDrillQuestion,
  getBotActionForState,
  getLegalActions,
  getReplayView,
  parseCard,
  parseCards,
  startingHandNotation,
  toHandRecord,
  validateAllCurriculumContent,
} from '../src/index.js';

describe('Card utilities', () => {
  it('describes cards in plain English and formats starting hand notation', () => {
    expect(describeCardPlain(parseCard('Qc'))).toBe('queen of clubs');
    expect(describeCardPlain(parseCard('8h'))).toBe('eight of hearts');
    expect(describeCardPlain(parseCard('As'))).toBe('ace of spades');
    expect(startingHandNotation(parseCard('Ah'), parseCard('Kh'))).toBe('AKs');
    expect(startingHandNotation(parseCard('Kd'), parseCard('Ac'))).toBe('AKo');
    expect(startingHandNotation(parseCard('7s'), parseCard('7d'))).toBe('77');
  });
});

describe('Five-card hand ordering, tie-breakers, and straights', () => {
  it('strictly orders all 10 hand rankings from High Card up to Royal Flush', () => {
    const orderedHands = [
      ['As', 'Kd', '9c', '6h', '2s'], // High Card
      ['2s', '2d', '9c', '6h', '4s'], // One Pair
      ['4s', '4d', '2c', '2h', '7s'], // Two Pair
      ['3s', '3h', '3d', '8c', '5s'], // Three of a Kind
      ['As', '2d', '3h', '4c', '5s'], // Ace-low Straight
      ['2h', '5h', '8h', 'Jh', 'Qh'], // Flush
      ['2s', '2h', '2d', '3c', '3s'], // Full House
      ['2s', '2h', '2d', '2c', '7s'], // Four of a Kind
      ['5d', '6d', '7d', '8d', '9d'], // Straight Flush
      ['Ts', 'Js', 'Qs', 'Ks', 'As'], // Royal Flush
    ].map((ids) => evaluateFiveCardHand(parseCards(ids)));

    expect(orderedHands[0].category).toBe('high_card');
    expect(orderedHands[1].category).toBe('one_pair');
    expect(orderedHands[2].category).toBe('two_pair');
    expect(orderedHands[3].category).toBe('three_of_a_kind');
    expect(orderedHands[4].category).toBe('straight');
    expect(orderedHands[5].category).toBe('flush');
    expect(orderedHands[6].category).toBe('full_house');
    expect(orderedHands[7].category).toBe('four_of_a_kind');
    expect(orderedHands[8].category).toBe('straight_flush');
    expect(orderedHands[8].isRoyalFlush).toBe(false);
    expect(orderedHands[9].category).toBe('straight_flush');
    expect(orderedHands[9].isRoyalFlush).toBe(true);

    for (let i = 0; i < orderedHands.length - 1; i++) {
      expect(compareHands(orderedHands[i], orderedHands[i + 1])).toBe(-1);
    }
  });

  it('handles Ace-low straights, Ace-high straights, and rejects wrap-arounds', () => {
    const wheel = evaluateFiveCardHand(parseCards(['As', '2d', '3h', '4c', '5s']));
    const sixHigh = evaluateFiveCardHand(parseCards(['2s', '3d', '4h', '5c', '6s']));
    const broadway = evaluateFiveCardHand(parseCards(['Ts', 'Jd', 'Qh', 'Kc', 'As']));
    const wrap1 = evaluateFiveCardHand(parseCards(['Ks', 'Ad', '2h', '3c', '4s']));
    const wrap2 = evaluateFiveCardHand(parseCards(['Qs', 'Kd', 'Ah', '2c', '3s']));

    expect(wheel.category).toBe('straight');
    expect(wheel.tiebreakers).toEqual([5]);
    expect(compareHands(wheel, sixHigh)).toBe(-1);
    expect(compareHands(sixHigh, broadway)).toBe(-1);
    expect(wrap1.category).toBe('high_card');
    expect(wrap2.category).toBe('high_card');
  });

  it('correctly resolves Two Pair vs One Pair of Aces and Two Pair tie-breakers + kickers', () => {
    const lowTwoPair = evaluateFiveCardHand(parseCards(['4s', '4d', '2c', '2h', '7s']));
    const pairOfAces = evaluateFiveCardHand(parseCards(['As', 'Ah', 'Kd', 'Qc', 'Js']));
    expect(compareHands(lowTwoPair, pairOfAces)).toBe(1);

    // Higher top pair wins
    const k2 = evaluateFiveCardHand(parseCards(['Ks', 'Kd', '2c', '2h', '3s']));
    const qj = evaluateFiveCardHand(parseCards(['Qs', 'Qh', 'Jd', 'Jc', 'As']));
    expect(compareHands(k2, qj)).toBe(1);

    // Lower pair breaks tie
    const k8 = evaluateFiveCardHand(parseCards(['Ks', 'Kd', '8c', '8h', '3s']));
    const k5 = evaluateFiveCardHand(parseCards(['Kh', 'Kc', '5d', '5s', 'As']));
    expect(compareHands(k8, k5)).toBe(1);

    // Kicker breaks tie
    const k8a = evaluateFiveCardHand(parseCards(['Ks', 'Kd', '8c', '8h', 'As']));
    const k8q = evaluateFiveCardHand(parseCards(['Kh', 'Kc', '8d', '8s', 'Qd']));
    expect(compareHands(k8a, k8q)).toBe(1);
    expect(explainComparison(k8a, k8q).decidingFactor).toBe('kicker');

    // Genuine tie regardless of suits
    const str1 = evaluateFiveCardHand(parseCards(['As', 'Kd', 'Qc', 'Jh', 'Ts']));
    const str2 = evaluateFiveCardHand(parseCards(['Ac', 'Kh', 'Qd', 'Js', 'Tc']));
    expect(compareHands(str1, str2)).toBe(0);
    expect(explainComparison(str1, str2).winner).toBe('tie');
  });

  it('handles Best-Five selection including playing the board and equivalent selections', () => {
    // Playing the board (0 hole cards used)
    const holeNone = parseCards(['2c', '4d']);
    const boardStraight = parseCards(['Th', 'Jh', 'Qd', 'Ks', 'Ac']);
    const checkNone = checkBestFiveSelection(holeNone, boardStraight, boardStraight);
    expect(checkNone.isBest).toBe(true);
    expect(checkNone.holeCardsUsed).toBe(0);

    // Equivalent best-five selections (two different Queen cards both produce identical Aces & Kings, Q kicker)
    const holeEq = parseCards(['As', '7h']);
    const boardEq = parseCards(['Kd', 'Kh', 'Qd', 'Qc', 'Ah']);
    const bestRes = evaluateBestFive([...holeEq, ...boardEq]);
    expect(bestRes.equivalentBestSets.length).toBe(2);

    const sel1 = parseCards(['As', 'Ah', 'Kd', 'Kh', 'Qd']);
    const sel2 = parseCards(['As', 'Ah', 'Kd', 'Kh', 'Qc']);
    expect(checkBestFiveSelection(holeEq, boardEq, sel1).isBest).toBe(true);
    expect(checkBestFiveSelection(holeEq, boardEq, sel2).isBest).toBe(true);
  });
});

describe('No-Limit Texas Hold’em Table Rules Engine', () => {
  it('enforces heads-up action order (Button=SB acts first preflop, BB acts first postflop) and BB option', () => {
    let st = createHand({
      handId: 'hu-order',
      seed: 'hu-seed-1',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
      buttonSeat: 0,
      players: [
        { seat: 0, id: 'p0', name: 'Hero', isHuman: true, stack: 200 },
        { seat: 1, id: 'p1', name: 'Bot', isHuman: false, stack: 200 },
      ],
    });

    // Seat 0 is BTN/SB and acts first preflop
    expect(st.sbSeat).toBe(0);
    expect(st.bbSeat).toBe(1);
    expect(st.actingSeat).toBe(0);
    expect(st.pot).toBe(3);

    // Hero calls 1 to match BB (2) -> BB must get Big Blind's Option!
    st = applyAction(st, { type: 'call' });
    expect(st.street).toBe('preflop');
    expect(st.actingSeat).toBe(1);
    const bbLegal = getLegalActions(st)!;
    expect(bbLegal.canCheck).toBe(true);
    expect(bbLegal.canRaise).toBe(true);
    expect(bbLegal.minRaiseTo).toBe(4);

    // BB checks option -> advances to Flop, where BB (seat 1) acts FIRST!
    st = applyAction(st, { type: 'check' });
    expect(st.street).toBe('flop');
    expect(st.board.length).toBe(3);
    expect(st.actingSeat).toBe(1);
  });

  it('enforces 6-player action order (UTG first preflop, first active left of BTN first postflop)', () => {
    let st = createHand({
      handId: '6max-order',
      seed: '6max-seed',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 6 },
      buttonSeat: 0,
      players: [0, 1, 2, 3, 4, 5].map((i) => ({
        seat: i,
        id: `p${i}`,
        name: `P${i}`,
        isHuman: i === 0,
        stack: 200,
      })),
    });

    expect(st.sbSeat).toBe(1);
    expect(st.bbSeat).toBe(2);
    expect(st.actingSeat).toBe(3); // UTG

    // UTG(3) folds, HJ(4) folds, CO(5) calls, BTN(0) calls, SB(1) folds, BB(2) checks option
    st = applyAction(st, { type: 'fold' });
    st = applyAction(st, { type: 'fold' });
    st = applyAction(st, { type: 'call' });
    st = applyAction(st, { type: 'call' });
    st = applyAction(st, { type: 'fold' });
    expect(st.actingSeat).toBe(2); // BB option!
    st = applyAction(st, { type: 'check' });

    // On Flop: SB(1) folded, so BB(2) is first active seat left of BTN(0)
    expect(st.street).toBe('flop');
    expect(st.actingSeat).toBe(2);
  });

  it('enforces minimum raises and short all-in non-reopening rule', () => {
    let st = createHand({
      handId: 'short-allin',
      seed: 'short-seed',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 3 },
      buttonSeat: 0,
      players: [
        { seat: 0, id: 'p0', name: 'BTN', isHuman: true, stack: 200 },
        { seat: 1, id: 'p1', name: 'SB-Short', isHuman: false, stack: 13 },
        { seat: 2, id: 'p2', name: 'BB', isHuman: false, stack: 200 },
      ],
    });

    // BTN acts first preflop in 3-handed (left of BB seat 2 is seat 0)
    expect(st.actingSeat).toBe(0);
    // Raise to 10 (+8 raise size)
    st = applyAction(st, { type: 'raise', amount: 10 });
    expect(st.lastFullRaiseSize).toBe(8);

    // SB only has 12 left (1 already posted = 13 total). Goes all-in to 13 (+3 < +8 full raise!)
    const sbLegal = getLegalActions(st)!;
    expect(sbLegal.canRaise).toBe(true);
    expect(sbLegal.minRaiseTo).toBe(13);
    expect(sbLegal.maxRaiseTo).toBe(13);
    st = applyAction(st, { type: 'raise', amount: 13 });

    // BB has NOT acted yet at 10 -> BB CAN still raise (min raise is 13 + 8 = 21) or call 13!
    const bbLegal = getLegalActions(st)!;
    expect(bbLegal.canRaise).toBe(true);
    expect(bbLegal.minRaiseTo).toBe(21);
    st = applyAction(st, { type: 'call' }); // BB calls 13

    // Action returns to BTN who ALREADY acted at 10 -> raising MUST be closed!
    const btnLegal = getLegalActions(st)!;
    expect(btnLegal.seat).toBe(0);
    expect(btnLegal.canCall).toBe(true);
    expect(btnLegal.callAmount).toBe(3);
    expect(btnLegal.canRaise).toBe(false);
    expect(btnLegal.raiseBlockedByShortAllIn).toBe(true);
    expect(() => applyAction(st, { type: 'raise', amount: 30 })).toThrow();
  });

  it('computes multi-way side pots, folded dead money, and exact split pots with chip conservation', () => {
    // 4 players:
    // Seat 0 (BTN, stack 20): AA -> goes all-in for 20
    // Seat 1 (SB, stack 100): KK -> raises to 60
    // Seat 2 (BB, stack 100): QQ -> calls 60
    // Seat 3 (UTG, stack 100): 72o -> calls 20 then folds to 60 (20 dead money!)
    let st = createHand({
      handId: 'side-pots',
      seed: 'sp-seed',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 4 },
      buttonSeat: 0,
      customDeckIds: [
        'As', 'Ad', // Seat 0 (wins Main Pot with AA)
        'Ks', 'Kd', // Seat 1 (wins Side Pot 1 with KK)
        'Qs', 'Qd', // Seat 2 (loses both)
        '7c', '2h', // Seat 3 (folds with dead money)
        '9s', '8d', '5c', '4h', '3s', // Dry board
      ],
      players: [
        { seat: 0, id: 'p0', name: 'Short-AA', isHuman: true, stack: 20 },
        { seat: 1, id: 'p1', name: 'Deep-KK', isHuman: false, stack: 100 },
        { seat: 2, id: 'p2', name: 'Deep-QQ', isHuman: false, stack: 100 },
        { seat: 3, id: 'p3', name: 'Folder', isHuman: false, stack: 100 },
      ],
    });

    // UTG(3) raises to 20
    st = applyAction(st, { type: 'raise', amount: 20 });
    // BTN(0) calls all-in for 20
    st = applyAction(st, { type: 'call' });
    // SB(1) raises to 60
    st = applyAction(st, { type: 'raise', amount: 60 });
    // BB(2) calls 60
    st = applyAction(st, { type: 'call' });
    // UTG(3) folds (leaving 20 dead money in the Main Pot!)
    st = applyAction(st, { type: 'fold' });

    // Check side pots right now on flop:
    // Main Pot: 20 * 4 = 80 (eligible: seats 0, 1, 2)
    // Side Pot 1: (60 - 20) * 2 = 80 (eligible: seats 1, 2)
    const pots = calculateSidePots(st.players);
    expect(pots.length).toBe(2);
    expect(pots[0].amount).toBe(80);
    expect(pots[0].eligibleSeats).toEqual([0, 1, 2]);
    expect(pots[1].amount).toBe(80);
    expect(pots[1].eligibleSeats).toEqual([1, 2]);

    // Check down flop, turn, river
    for (let i = 0; i < 6; i++) {
      st = applyAction(st, { type: 'check' });
    }
    expect(st.isComplete).toBe(true);
    expect(st.players[0].stack).toBe(80); // Won Main Pot (80)
    expect(st.players[1].stack).toBe(120); // 40 remaining + 80 Side Pot 1
    expect(st.players[2].stack).toBe(40);
    expect(st.players[3].stack).toBe(80);
    assertChipConservation(st);
  });

  it('splits pots evenly on exact ties and awards odd chip clockwise from dealer button', () => {
    // Board is A-K-Q-J-T straight -> both players play the board!
    let st = createHand({
      handId: 'split-odd',
      seed: 'split-seed',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
      buttonSeat: 0,
      customDeckIds: [
        '2c', '3d', // Seat 0 (BTN)
        '4c', '5d', // Seat 1 (BB — first left of BTN, gets odd chip!)
        'As', 'Kd', 'Qc', 'Jh', 'Ts',
      ],
      players: [
        { seat: 0, id: 'p0', name: 'BTN', isHuman: true, stack: 100 },
        { seat: 1, id: 'p1', name: 'BB', isHuman: false, stack: 100 },
      ],
    });
    // Seat 0 calls 2 -> pot 4; Seat 1 raises to 5 -> Seat 0 calls (pot 10, wait let's create odd pot with 3 players or 1/2 blind fold? Wait in HU with 2 players equal bets are always even; use 3 players with 1-chip SB folded!)
    let st3 = createHand({
      handId: 'split-odd-3',
      seed: 'split-seed-3',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 3 },
      buttonSeat: 0,
      customDeckIds: [
        '2c', '3d', // Seat 0 (BTN)
        '7c', '8d', // Seat 1 (SB — folds 1 chip!)
        '4c', '5d', // Seat 2 (BB — ties with BTN, sits left of BTN so gets odd chip!)
        'As', 'Kd', 'Qc', 'Jh', 'Ts',
      ],
      players: [
        { seat: 0, id: 'p0', name: 'BTN', isHuman: true, stack: 100 },
        { seat: 1, id: 'p1', name: 'SB', isHuman: false, stack: 100 },
        { seat: 2, id: 'p2', name: 'BB', isHuman: false, stack: 100 },
      ],
    });
    // BTN calls 2, SB folds (1 dead chip -> pot = 5!), BB checks
    st3 = applyAction(st3, { type: 'call' });
    st3 = applyAction(st3, { type: 'fold' });
    st3 = applyAction(st3, { type: 'check' });
    // Check down flop/turn/river
    for (let i = 0; i < 6; i++) {
      st3 = applyAction(st3, { type: 'check' });
    }
    expect(st3.isComplete).toBe(true);
    expect(st3.resolution?.pots[0].isSplit).toBe(true);
    // Pot was 5: Seat 2 (first left of BTN) gets 3, Seat 0 gets 2
    expect(st3.players[2].stack).toBe(101); // 98 + 3
    expect(st3.players[0].stack).toBe(100); // 98 + 2
    expect(st3.players[1].stack).toBe(99);
    assertChipConservation(st3);
  });

  it('preserves chip conservation across 120 full simulated heads-up and 6-max hands', () => {
    for (let i = 0; i < 120; i++) {
      const seatCount = i % 2 === 0 ? 2 : 6;
      const archetypes = [
        'balanced',
        'tight_passive',
        'loose_passive',
        'aggressive',
        'cautious_beginner',
        'balanced',
      ] as const;
      let st = createHand({
        handId: `sim-${i}`,
        seed: `sim-seed-${i}`,
        config: { smallBlind: 1, bigBlind: 2, seatCount },
        buttonSeat: i % seatCount,
        players: Array.from({ length: seatCount }, (_, s) => ({
          seat: s,
          id: `p${s}`,
          name: `P${s}`,
          isHuman: false,
          archetype: archetypes[s],
          stack: 40 + ((i * 17 + s * 29) % 180),
        })),
      });

      let guard = 0;
      while (!st.isComplete && guard < 200) {
        const action = getBotActionForState(st, st.actingSeat!);
        st = applyAction(st, action);
        assertChipConservation(st);
        guard += 1;
      }
      expect(st.isComplete).toBe(true);
      assertChipConservation(st);
    }
  });
});

describe('Bot Information Hiding & Replay Fog-of-War', () => {
  it('guarantees bots cannot see opponent hole cards or undealt future deck cards', () => {
    const baseState = createHand({
      handId: 'info-hide',
      seed: 'hide-seed-1',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
      buttonSeat: 0,
      players: [
        { seat: 0, id: 'p0', name: 'Hero', isHuman: true, stack: 200 },
        { seat: 1, id: 'p1', name: 'Bot', isHuman: false, archetype: 'balanced', stack: 200 },
      ],
    });
    const afterHeroRaise = applyAction(baseState, { type: 'raise', amount: 6 });

    // Create a mutated clone where Hero's hole cards AND all undealt deck cards are completely swapped
    const mutatedState = {
      ...afterHeroRaise,
      players: afterHeroRaise.players.map((p) =>
        p.seat === 0
          ? { ...p, holeCards: parseCards(['2c', '7d']) as [typeof p.holeCards[0], typeof p.holeCards[1]] }
          : p,
      ),
      deck: [...afterHeroRaise.deck].reverse(),
    };

    const obs1 = extractBotObservation(afterHeroRaise, 1);
    const obs2 = extractBotObservation(mutatedState, 1);

    expect(obs1).toEqual(obs2);
    expect(decideBotAction(obs1)).toEqual(decideBotAction(obs2));
  });

  it('keeps hidden opponent hole cards and future board cards concealed during step-by-step replay', () => {
    let st = createHand({
      handId: 'replay-fog',
      seed: 'fog-seed',
      config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
      buttonSeat: 0,
      players: [
        { seat: 0, id: 'p0', name: 'Hero', isHuman: true, stack: 200 },
        { seat: 1, id: 'p1', name: 'Leo', isHuman: false, archetype: 'cautious_beginner', stack: 200 },
      ],
    });
    st = applyAction(st, { type: 'call' });
    st = applyAction(st, { type: 'check' }); // Flop
    st = applyAction(st, { type: 'check' });
    st = applyAction(st, { type: 'check' }); // Turn
    st = applyAction(st, { type: 'check' });
    st = applyAction(st, { type: 'check' }); // River
    st = applyAction(st, { type: 'check' });
    st = applyAction(st, { type: 'check' }); // Showdown

    const rec = toHandRecord(st, {
      mode: 'independent',
      heroSeat: 0,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    });

    // At step 1 (preflop): board must be empty, opponent hole cards must be null!
    const step1 = getReplayView(rec, 1, 0, false);
    expect(step1.board.length).toBe(0);
    expect(step1.players[0].visibleHoleCards).not.toBeNull();
    expect(step1.players[1].visibleHoleCards).toBeNull();

    // At final step (showdown): board has 5 cards and opponent hole cards are revealed!
    const finalStep = getReplayView(rec, rec.actions.length, 0, false);
    expect(finalStep.board.length).toBe(5);
    expect(finalStep.players[1].visibleHoleCards).not.toBeNull();
  });
});

describe('Curriculum, Pot Odds Math, and Drills Validation', () => {
  it('validates every authored curriculum example against the rules engine', () => {
    const res = validateAllCurriculumContent();
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
    expect(res.checkedCount).toBeGreaterThanOrEqual(60);
  });

  it('computes exact pot odds for the worked 60-pot + 20-bet river example', () => {
    const odds = calculatePotOdds(60, 20);
    expect(odds.potAfterBet).toBe(80);
    expect(odds.callCost).toBe(20);
    expect(odds.finalPot).toBe(100);
    expect(odds.requiredEquityPct).toBe(20);
  });

  it('generates valid questions across all 8 drill categories', () => {
    for (const cat of DRILL_CATEGORIES) {
      for (let i = 0; i < 5; i++) {
        const q = generateDrillQuestion(cat.id, `test-${cat.id}-${i}`);
        expect(q.prompt.length).toBeGreaterThan(10);
        expect(q.explanation.length).toBeGreaterThan(10);
        if (q.questionType === 'multiple_choice') {
          expect(q.options && q.options.length >= 2).toBe(true);
          expect(q.options!.some((o) => o.id === q.correctOptionId)).toBe(true);
        } else {
          expect(q.holeCards?.length).toBe(2);
          expect(q.boardCards?.length).toBe(5);
        }
      }
    }
  });
});
