import React, { useEffect, useMemo, useState } from 'react';
import {
  Card,
  FIRST_SESSION_CONFIG,
  checkBestFiveSelection,
  compareHands,
  describeCardPlain,
  evaluateBestFive,
  evaluateFiveCardHand,
  explainShowdownComparison,
  generateFreshPairVsHighCard,
  parseCard,
  parseCards,
} from '@poker-zero/poker-engine';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { LessonProgressRow, api } from '../api';
import { Term } from './GlossaryTerm';
import { PlayingCard, SuitIcon, getSuitDisplayColor } from './PlayingCard';

interface FirstSessionLessonProps {
  initialProgress?: LessonProgressRow;
  fourColor: boolean;
  speakCards: boolean;
  onProgressSaved: (row: LessonProgressRow) => void;
  onGoToWorkshop: () => void;
  onStartGuidedRoundWithRef: () => void;
  onOpenHandReference?: () => void;
}

const REPLACEMENT_POOL = ['5h', 'Kd', '8s', '8d', '8c', 'Jh', '3c'];

interface MiniGuidedHandSpec {
  id: string;
  title: string;
  heroHole: [string, string];
  oppHole: [string, string];
  board: [string, string, string, string, string];
  potBeforeCall: number;
  callCost: number;
  oppBetText: string;
  quietMode: boolean;
}

const MINI_GUIDED_HANDS: MiniGuidedHandSpec[] = [
  {
    id: 'first-guided-1',
    title: 'Your First Guided Hand',
    heroHole: ['8h', 'Kd'],
    oppHole: ['As', 'Qc'],
    board: ['8d', 'Js', '9c', '4h', '2s'],
    potBeforeCall: 10,
    callCost: 4,
    oppBetText: 'Leo bet 4 chips into a 6-chip pot (10 chips in the middle).',
    quietMode: false,
  },
  {
    id: 'first-guided-quiet-2',
    title: 'Fresh Hand (Quieter — Your Turn to Apply It)',
    heroHole: ['Th', 'Jd'],
    oppHole: ['Ac', '8s'],
    board: ['Tc', '7d', '4s', '2h', '5c'],
    potBeforeCall: 12,
    callCost: 4,
    oppBetText: 'Maya bet 4 chips (12 chips in the middle).',
    quietMode: true,
  },
  {
    id: 'first-guided-quiet-3',
    title: 'Fresh Hand #3 (Quieter Practice)',
    heroHole: ['Ks', '9h'],
    oppHole: ['Qd', 'Jc'],
    board: ['Kd', '6c', '3s', '2d', '7h'],
    potBeforeCall: 14,
    callCost: 6,
    oppBetText: 'Maya bet 6 chips (14 chips in the middle).',
    quietMode: true,
  },
];

export const FirstSessionLesson: React.FC<FirstSessionLessonProps> = ({
  initialProgress,
  fourColor,
  speakCards,
  onProgressSaved,
  onGoToWorkshop,
  onStartGuidedRoundWithRef,
  onOpenHandReference,
}) => {
  const cp = (initialProgress?.checkpoint ?? {}) as Record<string, unknown>;
  const [step, setStep] = useState<number>(Math.min(4, Math.max(0, initialProgress?.stepIndex ?? 0)));

  // Step 1 (On-table Pair Lesson): 8♥ + 8♣ -> ask commonality -> name Pair -> swap to 5♥ -> fix pair!
  const [lastDescribedCard, setLastDescribedCard] = useState<string>('Tap either card to read its name.');
  const [pairPhase, setPairPhase] = useState<'commonality' | 'named_pair' | 'swap_trap' | 'fix_card' | 'solved'>(
    (cp.pairPhase as 'commonality' | 'named_pair' | 'swap_trap' | 'fix_card' | 'solved') ?? 'commonality',
  );
  const [commonChoice, setCommonChoice] = useState<'rank' | 'suit' | null>(null);
  const [confusedSuitForPair, setConfusedSuitForPair] = useState<boolean>(Boolean(cp.confusedSuitForPair));
  const [secondCardId, setSecondCardId] = useState<string>((cp.secondCardId as string) ?? '8c');

  // Step 2 (Short Guided Hand on the Felt + Quieter Fresh Variation)
  const [miniHandIdx, setMiniHandIdx] = useState<number>(0);
  const [miniStage, setMiniStage] = useState<'decision' | 'showdown'>('decision');
  const [miniActionTaken, setMiniActionTaken] = useState<'call' | 'fold' | null>(null);
  const [miniShowWhy, setMiniShowWhy] = useState<boolean>(false);

  // Step 3 (Suits & Face Cards)
  const [pointerFocus, setPointerFocus] = useState<'both' | 'rank' | 'suit'>('both');

  // Step 4 (Pair vs High Card)
  const [step4ExampleNum, setStep4ExampleNum] = useState<number>(0);
  const [step4Choice, setStep4Choice] = useState<'left' | 'right' | null>(null);
  const [step4ShowExplanation, setStep4ShowExplanation] = useState<boolean>(false);

  // Step 5 (Best 5 Selection from 7 cards)
  const [step5SelectedIds, setStep5SelectedIds] = useState<string[]>(
    Array.isArray(cp.step5SelectedIds) ? (cp.step5SelectedIds as string[]) : [],
  );
  const [step5Checked, setStep5Checked] = useState<boolean>(Boolean(cp.step5Checked));

  const persistCheckpoint = (
    nextStep: number,
    overrides: Record<string, unknown> = {},
    markComplete = false,
  ) => {
    const payload = {
      pairPhase,
      confusedSuitForPair,
      secondCardId,
      step5SelectedIds,
      step5Checked,
      ...overrides,
    };
    const status = markComplete ? 'completed' : 'in_progress';
    api
      .saveLessonProgress('first_session', {
        status,
        stepIndex: nextStep,
        checkpoint: payload,
        completedIndependently: true,
      })
      .then(onProgressSaved)
      .catch(() => {});
    api
      .updateResume({
        hasStarted: true,
        section: 'learn',
        routeKey: 'first_session',
        label:
          nextStep === 0
            ? 'First Lesson · Make a Pair'
            : nextStep === 1
              ? 'First Lesson · Guided Hand'
              : `First Lesson · Step ${nextStep + 1} of 5`,
        stateJson: { stepIndex: nextStep },
      })
      .catch(() => {});
  };

  useEffect(() => {
    persistCheckpoint(step, {}, step >= 1 && miniStage === 'showdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleDescribe = (plain: string) => setLastDescribedCard(plain);

  // Step 1 handlers
  const handleCommonalityPick = (choice: 'rank' | 'suit') => {
    setCommonChoice(choice);
    if (choice === 'rank') {
      setPairPhase('named_pair');
      persistCheckpoint(0, { pairPhase: 'named_pair' });
    }
  };

  const handleSwapTo5h = () => {
    setSecondCardId('5h');
    setPairPhase('swap_trap');
    setLastDescribedCard('five of hearts');
    persistCheckpoint(0, { secondCardId: '5h', pairPhase: 'swap_trap' });
  };

  const handleStillPairAnswer = (ans: 'yes' | 'no') => {
    const isMistake = ans === 'yes';
    setConfusedSuitForPair(isMistake);
    setPairPhase('fix_card');
    api.recordAttempt({
      skillKey: 'card_reading',
      source: 'lesson',
      category: 'first_session_pair',
      isCorrect: !isMistake,
      usedHint: false,
      mistakeTag: 'pair_suit_confusion',
    });
    persistCheckpoint(0, { confusedSuitForPair: isMistake, pairPhase: 'fix_card' });
  };

  const handlePickReplacement = (cardId: string) => {
    setSecondCardId(cardId);
    const card = parseCard(cardId);
    setLastDescribedCard(describeCardPlain(card));
    if (card.rank === 8) {
      setPairPhase('solved');
      persistCheckpoint(0, { secondCardId: cardId, pairPhase: 'solved' });
    }
  };

  // Step 2 (Short Guided Hand) computed evaluations
  const currentMini = MINI_GUIDED_HANDS[miniHandIdx % MINI_GUIDED_HANDS.length];
  const miniHeroCards = useMemo(() => parseCards(currentMini.heroHole) as [Card, Card], [currentMini]);
  const miniOppCards = useMemo(() => parseCards(currentMini.oppHole) as [Card, Card], [currentMini]);
  const miniBoardCards = useMemo(() => parseCards(currentMini.board), [currentMini]);
  const miniHeroBest = useMemo(() => evaluateBestFive([...miniHeroCards, ...miniBoardCards]).best, [miniHeroCards, miniBoardCards]);
  const miniOppBest = useMemo(() => evaluateBestFive([...miniOppCards, ...miniBoardCards]).best, [miniOppCards, miniBoardCards]);
  const miniShowdownBreakdown = useMemo(
    () =>
      explainShowdownComparison(miniBoardCards, [
        {
          seat: 0,
          playerName: 'You',
          holeCards: miniHeroCards,
          bestFive: miniHeroBest,
          totalWon: currentMini.potBeforeCall + currentMini.callCost,
        },
        {
          seat: 1,
          playerName: currentMini.quietMode ? 'Maya' : 'Leo',
          holeCards: miniOppCards,
          bestFive: miniOppBest,
          totalWon: 0,
        },
      ]),
    [miniBoardCards, miniHeroCards, miniHeroBest, miniOppCards, miniOppBest, currentMini],
  );

  const handleMiniAction = (act: 'call' | 'fold') => {
    setMiniActionTaken(act);
    setMiniStage('showdown');
    setMiniShowWhy(!currentMini.quietMode);
    persistCheckpoint(1, { miniCompleted: true }, true);
  };

  const handleNextFreshMiniHand = () => {
    setMiniHandIdx((i) => (i + 1) % MINI_GUIDED_HANDS.length);
    setMiniStage('decision');
    setMiniActionTaken(null);
    setMiniShowWhy(false);
  };

  // Step 4 (Pair vs High Card)
  const step4Hands = useMemo(() => {
    if (step4ExampleNum === 0) {
      return {
        left: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardAIds),
        right: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardBIds),
      };
    }
    const fresh = generateFreshPairVsHighCard(`step4-fresh-${step4ExampleNum}`);
    return fresh.pairOnLeft
      ? { left: fresh.pairHand, right: fresh.highCardHand }
      : { left: fresh.highCardHand, right: fresh.pairHand };
  }, [step4ExampleNum]);
  const step4EvalLeft = useMemo(() => evaluateFiveCardHand(step4Hands.left), [step4Hands.left]);
  const step4EvalRight = useMemo(() => evaluateFiveCardHand(step4Hands.right), [step4Hands.right]);
  const step4CorrectSide: 'left' | 'right' = compareHands(step4EvalLeft, step4EvalRight) === 1 ? 'left' : 'right';

  // Step 5 (Best 5 from 7 cards)
  const demoHeroCards = useMemo(() => parseCards(FIRST_SESSION_CONFIG.heroHoleCardIds), []);
  const demoBoardCards = useMemo(() => parseCards(FIRST_SESSION_CONFIG.boardCardIds), []);
  const demoHeroAll = useMemo(() => [...demoHeroCards, ...demoBoardCards], [demoHeroCards, demoBoardCards]);
  const demoHeroCheck = useMemo(() => {
    if (step5SelectedIds.length !== 5) return null;
    const chosen = demoHeroAll.filter((c) => step5SelectedIds.includes(c.id));
    if (chosen.length !== 5) return null;
    return checkBestFiveSelection(demoHeroCards, demoBoardCards, chosen);
  }, [step5SelectedIds, demoHeroAll, demoHeroCards, demoBoardCards]);

  const stepTitles = [
    '1. Your First Pair',
    '2. Short Guided Hand',
    '3. Suits & Picture Cards',
    '4. Pair vs. High Card',
    '5. Build Your Best 5',
  ];

  const activeSecondCard = parseCard(secondCardId);
  const highlightSuitConfusion = (pairPhase === 'fix_card' || pairPhase === 'swap_trap') && confusedSuitForPair && activeSecondCard.rank !== 8;
  const heroBestSet = new Set(miniHeroBest.cards.map((c) => c.id));
  const heroMakingSet = new Set(miniHeroBest.makingCardIds);

  return (
    <div className="stack-md" style={{ maxWidth: 960, margin: '0 auto' }}>
      {/* Compact Mobile Step Bar */}
      <div className="panel-subtle stack-sm" style={{ padding: '10px 12px' }}>
        <div className="row-between" style={{ gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <span className="badge badge-gold" style={{ fontSize: 11 }}>
              First 5 Minutes · {step + 1}/5
            </span>
            <h2 style={{ fontSize: 18, marginTop: 2 }}>{stepTitles[step]}</h2>
          </div>
          <div className="row-wrap" style={{ gap: 4 }}>
            {stepTitles.map((t, i) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${i === step ? 'btn-primary' : ''}`}
                style={{ minWidth: 36, minHeight: 36, padding: '4px 8px' }}
                onClick={() => setStep(i)}
                aria-label={`Jump to ${t}`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
        <div className="progress-bar-track">
          <div className="progress-bar-fill" style={{ width: `${((step + 1) / 5) * 100}%` }} />
        </div>
      </div>

      {/* STEP 1: ON THE TABLE — Two Eights -> Pair -> Swap to 5♥ -> Suit vs Rank Mistake -> Fix Pair! */}
      {step === 0 && (
        <div className="stack-md">
          <div className="felt-table-outer">
            <div className="felt-table-inner" style={{ minHeight: 230, justifyContent: 'center', gap: 12 }}>
              <div style={{ textAlign: 'center', fontSize: 12.5, color: 'rgba(255,255,255,0.8)', position: 'relative', zIndex: 2 }}>
                Tap either card to hear & read its name
              </div>

              <div className="card-row" style={{ justifyContent: 'center', gap: 16, position: 'relative', zIndex: 2 }}>
                <PlayingCard
                  card={parseCard('8h')}
                  size="lg"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                  highlighted={pairPhase === 'named_pair' || pairPhase === 'solved'}
                  highlightRank={highlightSuitConfusion || pairPhase === 'named_pair' || pairPhase === 'solved'}
                  highlightSuit={highlightSuitConfusion}
                />
                <PlayingCard
                  card={activeSecondCard}
                  size="lg"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                  highlighted={pairPhase === 'named_pair' || pairPhase === 'solved'}
                  highlightRank={highlightSuitConfusion || pairPhase === 'named_pair' || pairPhase === 'solved'}
                  highlightSuit={highlightSuitConfusion}
                />
              </div>

              <div
                className="pot-pill"
                style={{ alignSelf: 'center', fontSize: 13.5, padding: '5px 14px', position: 'relative', zIndex: 2 }}
                data-testid="card-plain-readout"
                aria-live="polite"
              >
                <strong style={{ color: 'var(--accent-gold)' }}>{lastDescribedCard}</strong>
              </div>
            </div>
          </div>

          <div className="panel stack-md">
            {pairPhase === 'commonality' && (
              <>
                <strong style={{ fontSize: 16 }}>What do these two cards have in common?</strong>
                <div className="grid-2" style={{ gap: 10 }}>
                  <button
                    type="button"
                    className="btn touch-target-lg"
                    onClick={() => handleCommonalityPick('rank')}
                    data-testid="step1-common-rank"
                  >
                    Same number (both are 8)
                  </button>
                  <button
                    type="button"
                    className="btn touch-target-lg"
                    onClick={() => handleCommonalityPick('suit')}
                    data-testid="step1-common-suit"
                  >
                    Same symbol shape
                  </button>
                </div>
                {commonChoice === 'suit' && (
                  <div className="callout callout-coral" style={{ fontSize: 14 }} data-testid="step1-common-wrong">
                    Look closely at the symbols: one is a <strong>heart (♥)</strong> and the other is a{' '}
                    <strong>club (♣)</strong> — different symbols! Now look at the numbers in the corners: both are <strong>8</strong>.
                  </div>
                )}
              </>
            )}

            {pairPhase === 'named_pair' && (
              <div className="stack-md">
                <div className="callout callout-emerald" style={{ fontSize: 14.5 }}>
                  <strong>That’s a Pair!</strong> Both cards share the same <Term word="rank" /> (<strong>8</strong>), even though their{' '}
                  <Term word="suit">suits</Term> (heart ♥ and club ♣) are different.
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-lg touch-target-lg"
                  onClick={handleSwapTo5h}
                  data-testid="step2-swap-to-5h"
                  style={{ width: '100%' }}
                >
                  Swap the 8♣ for a 5♥ →
                </button>
              </div>
            )}

            {pairPhase === 'swap_trap' && (
              <div className="stack-md">
                <strong style={{ fontSize: 16 }}>Now you hold 8♥ and 5♥. Do you still have a pair?</strong>
                <div className="grid-2" style={{ gap: 10 }}>
                  <button
                    type="button"
                    className="btn touch-target-lg"
                    onClick={() => handleStillPairAnswer('yes')}
                    data-testid="step2-answer-yes"
                  >
                    Yes — still a pair
                  </button>
                  <button
                    type="button"
                    className="btn touch-target-lg"
                    onClick={() => handleStillPairAnswer('no')}
                    data-testid="step2-answer-no"
                  >
                    No — not a pair
                  </button>
                </div>
              </div>
            )}

            {pairPhase === 'fix_card' && (
              <div className="stack-md">
                <div
                  className={`callout ${confusedSuitForPair ? 'callout-coral' : 'callout-emerald'}`}
                  style={{ fontSize: 14 }}
                  data-testid="step2-feedback"
                >
                  {confusedSuitForPair ? (
                    <>
                      <strong>Good catch to check!</strong> Look at the highlighted symbols above: both are{' '}
                      <strong>hearts (♥)</strong> — that’s matching <em>suit</em>. Look at the highlighted numbers:{' '}
                      <strong>8 and 5</strong> are different ranks, so it is <strong>not a pair</strong>.
                    </>
                  ) : (
                    <>
                      <strong>Spot on!</strong> Matching hearts (♥) does not make a pair — a pair needs matching numbers (ranks), and <strong>8 and 5</strong> don’t match.
                    </>
                  )}
                </div>

                <strong style={{ fontSize: 15 }}>Tap a card below to replace the 5♥ and make a pair again:</strong>
                <div className="card-row" style={{ gap: 8, justifyContent: 'center' }}>
                  {REPLACEMENT_POOL.map((cid) => (
                    <PlayingCard
                      key={cid}
                      card={parseCard(cid)}
                      size="sm"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      selected={secondCardId === cid}
                      onClick={() => handlePickReplacement(cid)}
                    />
                  ))}
                </div>
              </div>
            )}

            {pairPhase === 'solved' && (
              <div className="stack-md" data-testid="step2-solved">
                <div className="callout callout-emerald" style={{ fontSize: 14.5 }}>
                  <CheckCircle2 size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  <strong>Pair made!</strong> Two 8s ({describeCardPlain(parseCard('8h'))} &{' '}
                  {describeCardPlain(activeSecondCard)}) make a pair — regardless of suit.
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-lg touch-target-lg"
                  onClick={() => setStep(1)}
                  data-testid="step1-to-guided-hand"
                  style={{ width: '100%' }}
                >
                  Play your first short guided hand <ArrowRight size={19} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: SHORT GUIDED HAND ON THE FELT + 4 CORE QUESTIONS + QUIETER FRESH VARIATION */}
      {step === 1 && (
        <div className="stack-md" data-testid="first-guided-hand-step">
          <div className="felt-table-outer">
            <div className="felt-table-inner" style={{ minHeight: 280, gap: 10 }}>
              {/* Opponent */}
              <div className="row-between" style={{ position: 'relative', zIndex: 2 }}>
                <div className="compact-seat-chip">
                  <strong>{currentMini.quietMode ? 'Maya' : 'Leo'}</strong>
                  <span className="badge badge-gold mono">Bet {currentMini.callCost}</span>
                </div>
                <div className="card-row" style={{ gap: 5 }}>
                  {miniStage === 'showdown' ? (
                    miniOppCards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="xs"
                        fourColor={fourColor}
                        dimmed={miniActionTaken === 'call'}
                      />
                    ))
                  ) : (
                    <>
                      <PlayingCard faceDown size="xs" />
                      <PlayingCard faceDown size="xs" />
                    </>
                  )}
                </div>
              </div>

              {/* Shared Board */}
              <div className="board-center-zone" style={{ gap: 6 }}>
                <div className="pot-pill" style={{ fontSize: 13.5, padding: '4px 14px' }}>
                  <span className="pot-chip-dot" />
                  <span>
                    <Term word="pot">Pot</Term>:{' '}
                    <strong className="mono">
                      {miniStage === 'showdown' && miniActionTaken === 'call'
                        ? currentMini.potBeforeCall + currentMini.callCost
                        : currentMini.potBeforeCall}
                    </strong>{' '}
                    chips (incl. bets)
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.78)' }}>
                  Shared cards (both players can use these)
                </div>
                <div className="board-five-row">
                  {miniBoardCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="sm"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      onDescribe={handleDescribe}
                      highlighted={miniStage === 'showdown' && heroMakingSet.has(c.id)}
                      dimmed={miniStage === 'showdown' && !heroBestSet.has(c.id)}
                    />
                  ))}
                </div>
              </div>

              {/* Hero Private Cards */}
              <div className="hero-mobile-tray">
                <div className="row-between" style={{ width: '100%' }}>
                  <span className="badge badge-emerald" style={{ fontSize: 11 }}>
                    Your private cards (only you see)
                  </span>
                  {miniStage === 'decision' && <span className="badge badge-gold">YOUR TURN</span>}
                </div>
                <div className="card-row" style={{ gap: 10, justifyContent: 'center' }}>
                  {miniHeroCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="md"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      onDescribe={handleDescribe}
                      highlighted={miniStage === 'showdown' && heroMakingSet.has(c.id)}
                      dimmed={miniStage === 'showdown' && !heroBestSet.has(c.id)}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {miniStage === 'decision' ? (
            <div className="panel stack-md">
              <div style={{ fontSize: 14.5 }}>
                <strong>{currentMini.oppBetText}</strong>
                {!currentMini.quietMode && (
                  <div style={{ marginTop: 4, color: 'var(--text-secondary)', fontSize: 13.5 }}>
                    Look at your two private cards and the five shared cards. Your{' '}
                    <strong>{describeCardPlain(miniHeroCards[0])}</strong> matches the board to make{' '}
                    <strong>{miniHeroBest.shortDescription}</strong>!
                  </div>
                )}
              </div>

              <div className="mobile-action-pair">
                <button
                  type="button"
                  className="action-btn fold touch-target-lg"
                  onClick={() => handleMiniAction('fold')}
                  data-testid="first-hand-fold-btn"
                  aria-label="Fold and give up this pot"
                >
                  <span className="action-btn-title">Fold</span>
                  <span className="action-btn-sub">Give up pot (0 chips)</span>
                </button>
                <button
                  type="button"
                  className="action-btn check-call touch-target-lg"
                  onClick={() => handleMiniAction('call')}
                  data-testid="first-hand-call-btn"
                  aria-label={`Call ${currentMini.callCost} chips`}
                >
                  <span className="action-btn-title">Call {currentMini.callCost}</span>
                  <span className="action-btn-sub">Add {currentMini.callCost} chips to see cards</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="panel stack-md" data-testid="first-hand-showdown">
              <div className="callout callout-emerald stack-sm">
                <strong style={{ fontSize: 16 }}>
                  {miniActionTaken === 'call'
                    ? `You win ${currentMini.potBeforeCall + currentMini.callCost} chips! ${miniShowdownBreakdown.headline}`
                    : `You folded and saved ${currentMini.callCost} chips — though your ${miniHeroBest.shortDescription} would have beaten ${miniOppBest.shortDescription}!`}
                </strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: 'fit-content' }}
                  onClick={() => setMiniShowWhy((v) => !v)}
                  data-testid="first-hand-why-btn"
                >
                  {miniShowWhy ? 'Hide 4-question breakdown' : 'Why did the pot go to the winner?'}
                </button>
              </div>

              {miniShowWhy && (
                <div className="stack-sm" style={{ fontSize: 13.5 }}>
                  <div className="panel-subtle">
                    <strong>1. Which cards could you use?</strong> Your 2 private cards + the 5 shared cards (7 total) — poker always picks your strongest 5.
                  </div>
                  <div className="panel-subtle">
                    <strong>2. What was your best 5-card hand?</strong> {miniHeroBest.shortDescription} (highlighted on the felt above).
                  </div>
                  <div className="panel-subtle">
                    <strong>3. What did your action cost?</strong>{' '}
                    {miniActionTaken === 'call'
                      ? `Calling cost ${currentMini.callCost} chips to compete for the ${currentMini.potBeforeCall + currentMini.callCost}-chip pot.`
                      : 'Folding cost 0 extra chips and gave up the pot.'}
                  </div>
                  <div className="panel-subtle">
                    <strong>4. Why did the pot go to that player?</strong>{' '}
                    {miniShowdownBreakdown.steps[miniShowdownBreakdown.steps.length - 1]?.detail}
                  </div>
                </div>
              )}

              {/* Smooth 4-Street Flow Bridge before jumping to the Full Guided Table */}
              <div className="four-street-bridge stack-xs" data-testid="first-session-street-bridge">
                <span className="section-eyebrow">How a Real Hand Flows (4 Streets)</span>
                <div className="four-street-bridge-grid">
                  <div>
                    <strong>1. Preflop</strong>
                    <span>2 private cards · Judge hand tier + seat position (skip draw math).</span>
                  </div>
                  <div>
                    <strong>2. Flop (3 cards)</strong>
                    <span>Classify Made vs Draw + board texture (Rule of 2/4 if drawing).</span>
                  </div>
                  <div>
                    <strong>3. Turn (4th)</strong>
                    <span>Big bets polarize · Exact 1-card odds (Outs ÷ 46) vs Pot Odds.</span>
                  </div>
                  <div>
                    <strong>4. River (5th)</strong>
                    <span>0 draws left · Value bet strong hands or bluff-catch vs Pot Odds.</span>
                  </div>
                </div>
              </div>

              <div className="stack-sm">
                <button
                  type="button"
                  className="btn btn-primary btn-lg touch-target-lg"
                  onClick={handleNextFreshMiniHand}
                  data-testid="first-hand-quieter-fresh"
                  style={{ width: '100%' }}
                >
                  <RefreshCw size={18} /> Play a quieter fresh hand
                </button>
                <div className="welcome-secondary-row">
                  <button
                    type="button"
                    className="btn btn-emerald touch-target"
                    onClick={onStartGuidedRoundWithRef}
                    data-testid="next-step-guided-round"
                    style={{ flex: 1 }}
                  >
                    <Play size={16} /> Full Guided Table
                  </button>
                  <button
                    type="button"
                    className="btn touch-target"
                    onClick={onOpenHandReference ?? onGoToWorkshop}
                    data-testid="next-step-hand-workshop"
                    style={{ flex: 1 }}
                  >
                    <BookOpen size={16} /> Hand Chart
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 3: Suits & Picture Cards (Tap to Read) */}
      {step === 2 && (
        <div className="panel stack-md">
          <div className="row-wrap" style={{ justifyContent: 'center', gap: 14 }}>
            <PlayingCard
              card={parseCard('8h')}
              size="lg"
              fourColor={fourColor}
              speakOnTap={speakCards}
              onDescribe={handleDescribe}
              highlightRank={pointerFocus === 'both' || pointerFocus === 'rank'}
              highlightSuit={pointerFocus === 'both' || pointerFocus === 'suit'}
            />
            <div className="stack-sm" style={{ flex: '1 1 220px' }}>
              <div className="callout callout-gold" onClick={() => setPointerFocus('rank')} style={{ cursor: 'pointer' }}>
                <strong>Rank (8)</strong> — value from 2 up to Ace.
              </div>
              <div className="callout callout-blue" onClick={() => setPointerFocus('suit')} style={{ cursor: 'pointer' }}>
                <strong>Suit (♥)</strong> — symbol shape. All 4 suits are equal.
              </div>
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 8, justifyContent: 'center' }}>
            {(['spades', 'hearts', 'diamonds', 'clubs'] as const).map((s) => (
              <div
                key={s}
                className="panel-subtle row-wrap"
                style={{ padding: '6px 10px', gap: 6, background: '#fcfaf4', color: '#182026' }}
              >
                <SuitIcon suit={s} size={16} color={getSuitDisplayColor(s, fourColor)} />
                <strong style={{ textTransform: 'capitalize', fontSize: 13 }}>{s}</strong>
              </div>
            ))}
          </div>

          <div className="panel-subtle stack-sm">
            <strong style={{ fontSize: 14 }}>Picture cards & Ace (tap any card to read):</strong>
            <div className="card-row" style={{ gap: 10, justifyContent: 'center' }}>
              {[
                { id: 'Js', note: 'Jack' },
                { id: 'Qc', note: 'Queen' },
                { id: 'Kd', note: 'King' },
                { id: 'Ah', note: 'Ace (High)' },
              ].map((item) => (
                <div key={item.id} className="stack-sm" style={{ alignItems: 'center', gap: 4 }}>
                  <PlayingCard
                    card={parseCard(item.id)}
                    size="sm"
                    fourColor={fourColor}
                    speakOnTap={speakCards}
                    onDescribe={handleDescribe}
                  />
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{item.note}</span>
                </div>
              ))}
            </div>
            <div style={{ textAlign: 'center', fontSize: 13, color: 'var(--accent-gold)' }} data-testid="card-plain-readout">
              {lastDescribedCard}
            </div>
          </div>

          <div className="row-between">
            <button type="button" className="btn touch-target" onClick={() => setStep(1)}>
              <ArrowLeft size={16} /> Back
            </button>
            <button type="button" className="btn btn-primary touch-target" onClick={() => setStep(3)}>
              Next: Pair vs High Card <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Pair vs. High Card */}
      {step === 3 && (
        <div className="panel stack-md">
          <div className="row-between">
            <strong style={{ fontSize: 16 }}>Which 5-card hand wins?</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setStep4ExampleNum((n) => n + 1);
                setStep4Choice(null);
                setStep4ShowExplanation(false);
              }}
              data-testid="step3-fresh-example"
            >
              <RefreshCw size={14} /> Fresh Example
            </button>
          </div>

          <div className="grid-2">
            {(['left', 'right'] as const).map((side) => {
              const cards = side === 'left' ? step4Hands.left : step4Hands.right;
              const ev = side === 'left' ? step4EvalLeft : step4EvalRight;
              const making = new Set(ev.makingCardIds);
              return (
                <div key={side} className="panel-subtle stack-sm">
                  <strong>{side === 'left' ? 'Hand A' : 'Hand B'}</strong>
                  <div className="board-five-row">
                    {cards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="sm"
                        fourColor={fourColor}
                        highlighted={step4Choice !== null && making.has(c.id)}
                        dimmed={step4Choice !== null && !making.has(c.id)}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`btn touch-target ${step4Choice === side ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setStep4Choice(side);
                      setStep4ShowExplanation(true);
                    }}
                    data-testid={`step3-pick-${side}`}
                  >
                    {side === 'left' ? 'Hand A Wins' : 'Hand B Wins'}
                  </button>
                </div>
              );
            })}
          </div>

          {step4Choice && (
            <div className={`callout ${step4Choice === step4CorrectSide ? 'callout-emerald' : 'callout-coral'} stack-sm`}>
              <strong>
                {step4Choice === step4CorrectSide ? 'Correct!' : 'A low pair always beats High Card!'}
              </strong>
              {step4ShowExplanation && (
                <div style={{ fontSize: 13.5 }}>
                  Even a small pair beats Ace-high with four unrelated cards — making any pair moves you up an entire tier on the hand chart.
                </div>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: 'fit-content' }}
                onClick={() => setStep4ShowExplanation((v) => !v)}
                data-testid="step3-toggle-explanation"
              >
                {step4ShowExplanation ? 'Hide explanation' : 'Reopen explanation'}
              </button>
            </div>
          )}

          <div className="row-between">
            <button type="button" className="btn touch-target" onClick={() => setStep(2)}>
              <ArrowLeft size={16} /> Back
            </button>
            <button type="button" className="btn btn-primary touch-target" onClick={() => setStep(4)}>
              Next: Build Best 5 <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Best 5 from 7 Cards */}
      {step === 4 && (
        <div className="panel stack-md">
          <div className="row-between">
            <strong style={{ fontSize: 16 }}>Tap 5 cards from these 7 to build your best hand</strong>
            <span className="badge badge-gold mono">{step5SelectedIds.length}/5 selected</span>
          </div>

          <div className="panel-subtle stack-sm">
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Your 2 private cards + 5 shared cards:</span>
            <div className="card-row" style={{ gap: 8, justifyContent: 'center' }}>
              {demoHeroAll.map((c) => (
                <PlayingCard
                  key={c.id}
                  card={c}
                  size="sm"
                  fourColor={fourColor}
                  selected={step5SelectedIds.includes(c.id)}
                  onClick={() => {
                    setStep5Checked(false);
                    setStep5SelectedIds((prev) =>
                      prev.includes(c.id)
                        ? prev.filter((x) => x !== c.id)
                        : prev.length >= 5
                          ? prev
                          : [...prev, c.id],
                    );
                  }}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-lg touch-target-lg"
            disabled={step5SelectedIds.length !== 5}
            onClick={() => setStep5Checked(true)}
            data-testid="step5-confirm-hand"
          >
            <Sparkles size={17} /> Check My 5-Card Hand
          </button>

          {step5Checked && demoHeroCheck && (
            <div
              className={`callout ${demoHeroCheck.isBest ? 'callout-emerald' : 'callout-coral'} stack-sm`}
              data-testid="step5-result"
            >
              <strong>
                {demoHeroCheck.isBest
                  ? `You win with ${demoHeroCheck.selectedEval.shortDescription}!`
                  : `You made ${demoHeroCheck.selectedEval.shortDescription}, but you can make ${demoHeroCheck.bestEval.shortDescription}.`}
              </strong>
            </div>
          )}

          <div className="welcome-secondary-row">
            <button type="button" className="btn btn-emerald touch-target" onClick={onStartGuidedRoundWithRef} style={{ flex: 1 }}>
              <Play size={16} /> Play Guided Table
            </button>
            <button type="button" className="btn touch-target" onClick={onGoToWorkshop} style={{ flex: 1 }}>
              <BookOpen size={16} /> All 10 Hands Workshop
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
