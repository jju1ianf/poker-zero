import React, { useEffect, useMemo, useState } from 'react';
import {
  Card,
  FIRST_SESSION_CONFIG,
  checkBestFiveSelection,
  compareHands,
  describeCardPlain,
  evaluateBestFive,
  evaluateFiveCardHand,
  generateFreshPairVsHighCard,
  parseCard,
  parseCards,
} from '@poker-zero/poker-engine';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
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
}

const REPLACEMENT_POOL_STEP2 = ['5h', 'Kd', '8s', '8d', '8c', 'Jh', '3c', 'Ah'];

export const FirstSessionLesson: React.FC<FirstSessionLessonProps> = ({
  initialProgress,
  fourColor,
  speakCards,
  onProgressSaved,
  onGoToWorkshop,
  onStartGuidedRoundWithRef,
}) => {
  const cp = (initialProgress?.checkpoint ?? {}) as Record<string, unknown>;
  const [step, setStep] = useState<number>(Math.min(4, Math.max(0, initialProgress?.stepIndex ?? 0)));

  // Step 1 state
  const [lastDescribedCard, setLastDescribedCard] = useState<string>('Tap any card to read it in plain text.');
  const [pointerFocus, setPointerFocus] = useState<'both' | 'rank' | 'suit'>('both');

  // Step 2 state (Pair -> 8h + 5h trap -> change second card to make pair again)
  const [step2Phase, setStep2Phase] = useState<'intro_pair' | 'trap_question' | 'fix_card' | 'solved'>(
    (cp.step2Phase as 'intro_pair' | 'trap_question' | 'fix_card' | 'solved') ?? 'intro_pair',
  );
  const [step2AnsweredYesMistake, setStep2AnsweredYesMistake] = useState<boolean>(
    Boolean(cp.step2AnsweredYesMistake),
  );
  const [step2SecondCardId, setStep2SecondCardId] = useState<string>(
    (cp.step2SecondCardId as string) ?? '5h',
  );

  // Step 3 state (Pair of 4s vs Ace-high + fresh example + reopen explanation)
  const [step3ExampleNum, setStep3ExampleNum] = useState<number>(0);
  const [step3Choice, setStep3Choice] = useState<'left' | 'right' | null>(null);
  const [step3ShowExplanation, setStep3ShowExplanation] = useState<boolean>(false);

  // Step 4 state (Two meanings of "hand")
  const [step4Answer, setStep4Answer] = useState<string | null>((cp.step4Answer as string) ?? null);

  // Step 5 state (Face-up table demo)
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
      step2Phase,
      step2AnsweredYesMistake,
      step2SecondCardId,
      step4Answer,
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
        label: `First Session · Step ${nextStep + 1} of 5`,
        stateJson: { stepIndex: nextStep },
      })
      .catch(() => {});
  };

  useEffect(() => {
    persistCheckpoint(step, {}, step === 4 && step5Checked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Step 3 dynamic hands (example 0 uses exact Pair of Fours vs Ace-High from prompt!)
  const step3Hands = useMemo(() => {
    if (step3ExampleNum === 0) {
      return {
        left: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardAIds),
        right: parseCards(FIRST_SESSION_CONFIG.pairVsHighCardBIds),
        pairSide: 'left' as const,
      };
    }
    const fresh = generateFreshPairVsHighCard(`step3-fresh-${step3ExampleNum}`);
    return fresh.pairOnLeft
      ? { left: fresh.pairHand, right: fresh.highCardHand, pairSide: 'left' as const }
      : { left: fresh.highCardHand, right: fresh.pairHand, pairSide: 'right' as const };
  }, [step3ExampleNum]);

  const step3EvalLeft = useMemo(() => evaluateFiveCardHand(step3Hands.left), [step3Hands.left]);
  const step3EvalRight = useMemo(() => evaluateFiveCardHand(step3Hands.right), [step3Hands.right]);
  const step3CorrectSide: 'left' | 'right' =
    compareHands(step3EvalLeft, step3EvalRight) === 1 ? 'left' : 'right';

  // Step 5 cards
  const demoHeroCards = useMemo(() => parseCards(FIRST_SESSION_CONFIG.heroHoleCardIds), []);
  const demoOppCards = useMemo(() => parseCards(FIRST_SESSION_CONFIG.opponentHoleCardIds), []);
  const demoBoardCards = useMemo(() => parseCards(FIRST_SESSION_CONFIG.boardCardIds), []);
  const demoHeroAll = useMemo(() => [...demoHeroCards, ...demoBoardCards], [demoHeroCards, demoBoardCards]);
  const demoOppBest = useMemo(
    () => evaluateBestFive([...demoOppCards, ...demoBoardCards]).best,
    [demoOppCards, demoBoardCards],
  );
  const demoHeroCheck = useMemo(() => {
    if (step5SelectedIds.length !== 5) return null;
    const chosen = demoHeroAll.filter((c) => step5SelectedIds.includes(c.id));
    if (chosen.length !== 5) return null;
    return checkBestFiveSelection(demoHeroCards, demoBoardCards, chosen);
  }, [step5SelectedIds, demoHeroAll, demoHeroCards, demoBoardCards]);

  const handleDescribe = (plain: string) => {
    setLastDescribedCard(plain);
  };

  const handleStep2Answer = (answer: 'yes' | 'no') => {
    if (answer === 'yes') {
      setStep2AnsweredYesMistake(true);
      setStep2Phase('fix_card');
      api.recordAttempt({
        skillKey: 'card_reading',
        source: 'lesson',
        category: 'first_session_pair',
        isCorrect: false,
        usedHint: false,
        mistakeTag: 'pair_suit_confusion',
      });
      persistCheckpoint(1, { step2AnsweredYesMistake: true, step2Phase: 'fix_card' });
    } else {
      setStep2AnsweredYesMistake(false);
      setStep2Phase('fix_card');
      api.recordAttempt({
        skillKey: 'card_reading',
        source: 'lesson',
        category: 'first_session_pair',
        isCorrect: true,
        usedHint: false,
        mistakeTag: 'pair_suit_confusion',
      });
      persistCheckpoint(1, { step2AnsweredYesMistake: false, step2Phase: 'fix_card' });
    }
  };

  const handleStep2SelectReplacement = (cardId: string) => {
    setStep2SecondCardId(cardId);
    const chosen = parseCard(cardId);
    setLastDescribedCard(describeCardPlain(chosen));
    if (chosen.rank === 8) {
      setStep2Phase('solved');
      persistCheckpoint(1, { step2SecondCardId: cardId, step2Phase: 'solved' });
    } else {
      persistCheckpoint(1, { step2SecondCardId: cardId });
    }
  };

  const handleStep3Pick = (side: 'left' | 'right') => {
    setStep3Choice(side);
    setStep3ShowExplanation(true);
    const correct = side === step3CorrectSide;
    api.recordAttempt({
      skillKey: 'hand_comparison',
      source: 'lesson',
      category: 'pair_vs_high_card',
      isCorrect: correct,
      usedHint: false,
      mistakeTag: 'low_pair_vs_ace_high',
    });
  };

  const toggleStep5Card = (id: string) => {
    setStep5Checked(false);
    setStep5SelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleStep5Submit = () => {
    if (!demoHeroCheck) return;
    setStep5Checked(true);
    api.recordAttempt({
      skillKey: 'best_five',
      source: 'lesson',
      category: 'first_session_demo',
      isCorrect: demoHeroCheck.isBest,
      usedHint: false,
      mistakeTag: 'best_five_selection',
    });
    persistCheckpoint(4, { step5SelectedIds, step5Checked: true }, demoHeroCheck.isBest);
  };

  const stepTitles = [
    '1. Meet a Playing Card',
    '2. Your First Pair',
    '3. Pair vs. High Card',
    '4. Two Meanings of “Hand”',
    '5. Your First Table Demo',
  ];

  return (
    <div className="stack-md" style={{ maxWidth: 1020, margin: '0 auto' }}>
      {/* Step Header & Progress */}
      <div className="panel-subtle stack-sm">
        <div className="row-between">
          <div>
            <span className="badge badge-gold">Opening Lesson · Step {step + 1} of 5</span>
            <h2 style={{ fontSize: 22, marginTop: 4 }}>{stepTitles[step]}</h2>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            {stepTitles.map((t, i) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${i === step ? 'btn-primary' : ''}`}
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

      {/* STEP 1: Meet 8♥ — Rank, Suit, 4 Suits, J/Q/K/A, Tap to Read */}
      {step === 0 && (
        <div className="panel stack-lg">
          <div className="grid-2" style={{ alignItems: 'center' }}>
            <div className="stack-md" style={{ alignItems: 'center' }}>
              <div style={{ position: 'relative', padding: '18px 24px' }}>
                <PlayingCard
                  card={parseCard('8h')}
                  size="xl"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                  highlightRank={pointerFocus === 'both' || pointerFocus === 'rank'}
                  highlightSuit={pointerFocus === 'both' || pointerFocus === 'suit'}
                />
              </div>
              <div
                className="callout callout-blue"
                style={{ width: '100%', textAlign: 'center', fontSize: 15 }}
                data-testid="card-plain-readout"
              >
                <strong>Card readout:</strong>{' '}
                <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>
                  {lastDescribedCard}
                </span>
              </div>
            </div>

            <div className="stack-md">
              <p style={{ margin: 0, fontSize: 16 }}>
                Every poker card has two simple pieces of information. Click the buttons below or
                tap the card itself:
              </p>

              <div
                className="callout callout-gold"
                style={{ cursor: 'pointer' }}
                onClick={() => setPointerFocus('rank')}
              >
                <strong>1. The 8 is called its <Term word="rank" /></strong>
                <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
                  Rank is the value of the card — from 2 (lowest) up through 10, then the picture
                  cards and Ace.
                </p>
              </div>

              <div
                className="callout callout-blue"
                style={{ cursor: 'pointer' }}
                onClick={() => setPointerFocus('suit')}
              >
                <strong>2. The heart (♥) is called its <Term word="suit" /></strong>
                <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
                  Suit is the symbol shape. There are four suits, and in Texas Hold’em all four are
                  completely equal in strength.
                </p>
              </div>

              <div className="row-wrap" style={{ gap: 8 }}>
                {(['spades', 'hearts', 'diamonds', 'clubs'] as const).map((s) => (
                  <div
                    key={s}
                    className="panel-subtle row-wrap"
                    style={{ padding: '7px 12px', gap: 7, background: '#fcfaf4', color: '#182026' }}
                  >
                    <SuitIcon suit={s} size={18} color={getSuitDisplayColor(s, fourColor)} />
                    <strong style={{ textTransform: 'capitalize', fontSize: 13.5 }}>{s}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="panel-subtle stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 15 }}>
                Meet the picture cards & Ace (tap any card to read it aloud in plain text!)
              </strong>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Order from lower to higher →
              </span>
            </div>
            <div className="card-row" style={{ gap: 14 }}>
              {[
                { id: 'Js', note: 'Jack (11)' },
                { id: 'Qc', note: 'Queen (12)' },
                { id: 'Kd', note: 'King (13)' },
                { id: 'Ah', note: 'Ace (highest!)' },
              ].map((item) => (
                <div key={item.id} className="stack-sm" style={{ alignItems: 'center' }}>
                  <PlayingCard
                    card={parseCard(item.id)}
                    size="md"
                    fourColor={fourColor}
                    speakOnTap={speakCards}
                    onDescribe={handleDescribe}
                  />
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{item.note}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="row-between">
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Tip: Try tapping the Queen of Clubs above to see “queen of clubs”.
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStep(1)}
              data-testid="step1-next"
            >
              Next: Make your first pair
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: 8♥ + 8♣ -> Replace with 5♥ -> Mistake highlight -> Build pair again */}
      {step === 1 && (
        <div className="panel stack-lg">
          {step2Phase === 'intro_pair' && (
            <>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 22, padding: '16px 0' }}>
                <PlayingCard
                  card={parseCard('8h')}
                  size="lg"
                  fourColor={fourColor}
                  highlighted
                  highlightRank
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
                <PlayingCard
                  card={parseCard('8c')}
                  size="lg"
                  fourColor={fourColor}
                  highlighted
                  highlightRank
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
              </div>
              <div className="callout callout-emerald" style={{ fontSize: 15.5 }}>
                <strong>Two cards with the same <Term word="rank" /> make a <Term word="pair" />.</strong>{' '}
                Here you have 8♥ and 8♣ — both are eights, so you have a <strong>pair of eights</strong>!
                Notice their suits (hearts and clubs) are different — suits do not need to match for a pair.
              </div>
              <div className="row-between">
                <button type="button" className="btn" onClick={() => setStep(0)}>
                  <ArrowLeft size={16} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setStep2SecondCardId('5h');
                    setStep2Phase('trap_question');
                    persistCheckpoint(1, { step2Phase: 'trap_question', step2SecondCardId: '5h' });
                  }}
                  data-testid="step2-swap-to-5h"
                >
                  Now swap 8♣ for 5♥
                  <ArrowRight size={17} />
                </button>
              </div>
            </>
          )}

          {step2Phase === 'trap_question' && (
            <>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 22, padding: '16px 0' }}>
                <PlayingCard
                  card={parseCard('8h')}
                  size="lg"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
                <PlayingCard
                  card={parseCard('5h')}
                  size="lg"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
              </div>
              <div className="callout callout-gold" style={{ textAlign: 'center' }}>
                <h3 style={{ fontSize: 21, marginBottom: 8 }}>
                  We replaced 8♣ with 5♥. Do you still have a pair?
                </h3>
                <div className="row-wrap" style={{ justifyContent: 'center', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-lg"
                    onClick={() => handleStep2Answer('yes')}
                    data-testid="step2-answer-yes"
                  >
                    Yes, it’s still a pair
                  </button>
                  <button
                    type="button"
                    className="btn btn-lg"
                    onClick={() => handleStep2Answer('no')}
                    data-testid="step2-answer-no"
                  >
                    No, not a pair
                  </button>
                </div>
              </div>
            </>
          )}

          {(step2Phase === 'fix_card' || step2Phase === 'solved') && (
            <>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 22, padding: '12px 0' }}>
                <PlayingCard
                  card={parseCard('8h')}
                  size="lg"
                  fourColor={fourColor}
                  highlighted={step2Phase === 'solved'}
                  highlightRank={step2Phase === 'fix_card'}
                  highlightSuit={step2Phase === 'fix_card' && step2SecondCardId === '5h'}
                  badge="FIXED CARD"
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
                <PlayingCard
                  card={parseCard(step2SecondCardId)}
                  size="lg"
                  fourColor={fourColor}
                  highlighted={step2Phase === 'solved'}
                  highlightRank={step2Phase === 'fix_card'}
                  highlightSuit={step2Phase === 'fix_card' && step2SecondCardId === '5h'}
                  badge="YOUR PICK"
                  speakOnTap={speakCards}
                  onDescribe={handleDescribe}
                />
              </div>

              {step2Phase === 'fix_card' && (
                <div
                  className={`callout ${step2AnsweredYesMistake ? 'callout-coral' : 'callout-emerald'}`}
                  data-testid="step2-feedback"
                >
                  {step2AnsweredYesMistake ? (
                    <>
                      <strong>Not quite — look at the highlighted symbols and numbers!</strong>{' '}
                      Both cards have a <strong>heart (♥)</strong> (matching <Term word="suit" />),
                      but their numbers are <strong>8 and 5</strong> (different <Term word="rank" />s).
                      A pair ONLY counts when the ranks match!
                    </>
                  ) : (
                    <>
                      <strong>Exactly right!</strong> Matching hearts does not make a pair because
                      the ranks (8 and 5) are different.
                    </>
                  )}
                  <div style={{ marginTop: 8 }}>
                    <strong>Your turn:</strong> Pick a replacement for the second card below until
                    you make a pair with 8♥ again!
                  </div>
                </div>
              )}

              {step2Phase === 'solved' && (
                <div className="callout callout-emerald" data-testid="step2-solved">
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <CheckCircle2 size={20} color="var(--accent-emerald)" />
                    <strong>
                      You made a Pair of Eights ({describeCardPlain(parseCard('8h'))} &{' '}
                      {describeCardPlain(parseCard(step2SecondCardId))})!
                    </strong>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
                    Two matching ranks always make a pair, regardless of suit.
                  </p>
                </div>
              )}

              <div className="panel-subtle stack-sm">
                <strong style={{ fontSize: 14 }}>Choose the second card:</strong>
                <div className="card-row">
                  {REPLACEMENT_POOL_STEP2.map((cid) => (
                    <PlayingCard
                      key={cid}
                      card={parseCard(cid)}
                      size="sm"
                      fourColor={fourColor}
                      selected={step2SecondCardId === cid}
                      onClick={() => handleStep2SelectReplacement(cid)}
                    />
                  ))}
                </div>
              </div>

              <div className="row-between">
                <button type="button" className="btn" onClick={() => setStep2Phase('intro_pair')}>
                  <ArrowLeft size={16} /> Replay Step 2
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={step2Phase !== 'solved'}
                  onClick={() => setStep(2)}
                  data-testid="step2-next"
                >
                  Next: Compare two 5-card groups
                  <ArrowRight size={17} />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP 3: Pair of Fours vs Ace-High */}
      {step === 2 && (
        <div className="panel stack-lg">
          <p style={{ margin: 0, fontSize: 15.5 }}>
            In poker, players compete with <strong>five-card groups</strong>. Look at these two
            groups — which one wins?
          </p>

          <div className="grid-2">
            {(['left', 'right'] as const).map((side) => {
              const cards = side === 'left' ? step3Hands.left : step3Hands.right;
              const ev = side === 'left' ? step3EvalLeft : step3EvalRight;
              const makingSet = new Set(ev.makingCardIds);
              const isWinner = side === step3CorrectSide;
              const isPicked = step3Choice === side;
              return (
                <div
                  key={side}
                  className="panel-subtle stack-md"
                  style={{
                    borderColor:
                      step3Choice !== null
                        ? isWinner
                          ? 'var(--accent-emerald)'
                          : isPicked
                            ? 'var(--accent-coral)'
                            : undefined
                        : undefined,
                  }}
                >
                  <div className="row-between">
                    <strong>Group {side === 'left' ? 'A' : 'B'}</strong>
                    {step3Choice !== null && (
                      <span className={`badge ${isWinner ? 'badge-emerald' : ''}`}>
                        {ev.label} {isWinner ? '· Winner' : ''}
                      </span>
                    )}
                  </div>
                  <div className="card-row" style={{ gap: 7 }}>
                    {cards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="sm"
                        fourColor={fourColor}
                        highlighted={step3Choice !== null && isWinner && makingSet.has(c.id)}
                        dimmed={step3Choice !== null && isWinner && !makingSet.has(c.id)}
                        speakOnTap={speakCards}
                        onDescribe={handleDescribe}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`btn ${isPicked ? 'btn-primary' : ''}`}
                    onClick={() => handleStep3Pick(side)}
                    data-testid={`step3-pick-${side}`}
                  >
                    Group {side === 'left' ? 'A' : 'B'} wins
                  </button>
                </div>
              );
            })}
          </div>

          {step3Choice !== null && (
            <div className="stack-sm">
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setStep3ShowExplanation((v) => !v)}
                  data-testid="step3-toggle-explanation"
                >
                  <HelpCircle size={15} />
                  {step3ShowExplanation ? 'Hide explanation' : 'Reopen explanation'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setStep3ExampleNum((n) => n + 1);
                    setStep3Choice(null);
                    setStep3ShowExplanation(false);
                  }}
                  data-testid="step3-fresh-example"
                >
                  <RefreshCw size={15} />
                  Try a fresh example
                </button>
              </div>

              {step3ShowExplanation && (
                <div
                  className={`callout ${
                    step3Choice === step3CorrectSide ? 'callout-emerald' : 'callout-gold'
                  }`}
                >
                  <strong>
                    {step3Choice === step3CorrectSide
                      ? 'Spot on! The Pair wins!'
                      : 'Good guess — that tricks almost every beginner! The Pair actually wins.'}
                  </strong>
                  <p style={{ margin: '6px 0 0', fontSize: 14.5 }}>
                    Look at the two highlighted matching cards (
                    {(step3CorrectSide === 'left' ? step3EvalLeft : step3EvalRight).shortDescription}
                    ). Even a low pair beats a hand whose best feature is a single high card like an
                    Ace (a <strong>High Card</strong> hand). Making a matching combination is much
                    stronger than holding one big solo card.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="row-between">
            <button type="button" className="btn" onClick={() => setStep(1)}>
              <ArrowLeft size={16} /> Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={step3Choice === null}
              onClick={() => setStep(3)}
              data-testid="step3-next"
            >
              Next: What does “hand” mean?
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Two meanings of "hand" */}
      {step === 3 && (
        <div className="panel stack-lg">
          <p style={{ margin: 0, fontSize: 15.5 }}>
            Before we walk over to a poker table, there is one word that confuses beginners because
            players use it in <strong>two different ways</strong>: the word{' '}
            <strong>“<Term word="hand" />”</strong>.
          </p>

          <div className="grid-2">
            <div className="callout callout-blue stack-sm">
              <span className="badge badge-blue" style={{ width: 'fit-content' }}>
                Meaning 1 · Your Cards
              </span>
              <h3 style={{ fontSize: 19 }}>“Your hand”</h3>
              <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)' }}>
                Refers to the 2 private cards you are holding, OR the 5-card combination you build
                to compete for the chips.
              </p>
              <div style={{ fontSize: 13.5, fontStyle: 'italic', color: 'var(--accent-gold)' }}>
                “My hand is a pair of eights.”
              </div>
            </div>

            <div className="callout callout-gold stack-sm">
              <span className="badge badge-gold" style={{ width: 'fit-content' }}>
                Meaning 2 · One Round
              </span>
              <h3 style={{ fontSize: 19 }}>“Let’s play a hand”</h3>
              <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)' }}>
                Refers to one complete round of the game — from dealing the cards, through betting,
                all the way to awarding the chips.
              </p>
              <div style={{ fontSize: 13.5, fontStyle: 'italic', color: 'var(--accent-gold)' }}>
                “We have time for one more hand before dinner.”
              </div>
            </div>
          </div>

          <div className="panel-subtle stack-sm">
            <strong>Quick check:</strong> When a dealer says <em>“New hand coming up!”</em>, which
            meaning are they using?
            <div className="row-wrap">
              <button
                type="button"
                className={`btn ${step4Answer === 'round' ? 'btn-emerald' : ''}`}
                onClick={() => {
                  setStep4Answer('round');
                  persistCheckpoint(3, { step4Answer: 'round' });
                }}
                data-testid="step4-pick-round"
              >
                One complete round of the game
              </button>
              <button
                type="button"
                className={`btn ${step4Answer === 'cards' ? 'btn-danger' : ''}`}
                onClick={() => {
                  setStep4Answer('cards');
                  persistCheckpoint(3, { step4Answer: 'cards' });
                }}
              >
                Only my five-card combination
              </button>
            </div>
            {step4Answer === 'round' && (
              <div style={{ fontSize: 14, color: '#6ee7b7' }}>
                ✓ Exactly! “New hand” means a brand-new round from dealing cards to awarding chips.
              </div>
            )}
            {step4Answer === 'cards' && (
              <div style={{ fontSize: 14, color: '#fda4af' }}>
                Here the dealer means a brand-new round of play (Meaning 2). Click “One complete
                round of the game” to continue!
              </div>
            )}
          </div>

          <div className="row-between">
            <button type="button" className="btn" onClick={() => setStep(2)}>
              <ArrowLeft size={16} /> Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={step4Answer !== 'round'}
              onClick={() => setStep(4)}
              data-testid="step4-next"
            >
              Next: Step up to the table
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Short Face-Up Table Demonstration */}
      {step === 4 && (
        <div className="panel stack-lg">
          <div className="callout callout-blue" style={{ fontSize: 14.5 }}>
            <strong>How Texas Hold’em works:</strong> You get 2 private cards (<Term word="hole cards" />
            ), and 5 shared cards (<Term word="community cards" />) are placed in the middle. Both
            you and your opponent can combine your own private cards with those same middle cards to
            build the best <strong>5-card hand</strong>.
          </div>

          <div className="felt-table-outer">
            <div className="felt-table-inner" style={{ minHeight: 410 }}>
              {/* Opponent face-up */}
              <div className="opponents-grid">
                <div className="seat-pod">
                  <div className="row-between">
                    <strong>Opponent (Face-Up Demo)</strong>
                    {step5Checked && (
                      <span className="badge">{demoOppBest.shortDescription}</span>
                    )}
                  </div>
                  <div className="card-row" style={{ gap: 8 }}>
                    {demoOppCards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="sm"
                        fourColor={fourColor}
                        highlighted={step5Checked && demoOppBest.cards.some((x) => x.id === c.id)}
                        speakOnTap={speakCards}
                        onDescribe={handleDescribe}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Community cards */}
              <div className="board-center-zone">
                <span className="badge badge-gold">
                  5 Shared Community Cards (click any to include in your 5)
                </span>
                <div className="card-row" style={{ justifyContent: 'center' }}>
                  {demoBoardCards.map((c) => {
                    const isSelected = step5SelectedIds.includes(c.id);
                    const oppUses = step5Checked && demoOppBest.cards.some((x) => x.id === c.id);
                    return (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="md"
                        fourColor={fourColor}
                        selected={isSelected}
                        badge={
                          isSelected && oppUses
                            ? 'BOTH USE'
                            : isSelected
                              ? 'YOUR 5'
                              : oppUses
                                ? 'OPP USES'
                                : undefined
                        }
                        onClick={() => toggleStep5Card(c.id)}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Hero cards */}
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <div className="seat-pod hero-pod">
                  <div className="row-between">
                    <strong>Your 2 Private Cards (click to select)</strong>
                    <span className="badge badge-emerald mono">
                      {step5SelectedIds.length} / 5 chosen
                    </span>
                  </div>
                  <div className="card-row" style={{ gap: 10 }}>
                    {demoHeroCards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="md"
                        fourColor={fourColor}
                        selected={step5SelectedIds.includes(c.id)}
                        badge={step5SelectedIds.includes(c.id) ? 'YOUR 5' : undefined}
                        onClick={() => toggleStep5Card(c.id)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="row-between">
            <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              Click <strong>5 cards total</strong> from your 2 private cards + the 5 middle cards to
              build your best Pair of Eights!
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setStep5SelectedIds(['8h', '8d', 'Kc', 'Js', '9s']);
                  setStep5Checked(false);
                }}
              >
                <Sparkles size={15} /> Show suggested 5
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={step5SelectedIds.length !== 5}
                onClick={handleStep5Submit}
                data-testid="step5-confirm-hand"
              >
                Compare against Opponent
              </button>
            </div>
          </div>

          {step5Checked && demoHeroCheck && (
            <div
              className={`callout ${demoHeroCheck.isBest ? 'callout-emerald' : 'callout-gold'} stack-md`}
              data-testid="step5-result"
            >
              <div>
                <strong>
                  {demoHeroCheck.isBest
                    ? `You win the demonstration! Your ${demoHeroCheck.selectedEval.shortDescription} beats Opponent’s ${demoOppBest.shortDescription}.`
                    : demoHeroCheck.feedback}
                </strong>
                <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
                  Notice the <strong>“BOTH USE”</strong> tags on the middle cards: both players
                  shared the exact same community cards, and your 8♥ paired with the 8♦ in the
                  middle to beat Opponent’s Queen-high hand!
                </p>
              </div>

              {demoHeroCheck.isBest && (
                <div className="panel-subtle stack-sm">
                  <strong style={{ fontSize: 15 }}>
                    Nice work! Choose what you want to do next:
                  </strong>
                  <div className="row-wrap" style={{ gap: 12 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onGoToWorkshop}
                      data-testid="next-step-workshop"
                    >
                      <BookOpen size={17} />
                      Continue learning the combinations
                    </button>
                    <button
                      type="button"
                      className="btn btn-emerald"
                      onClick={onStartGuidedRoundWithRef}
                      data-testid="next-step-guided-round"
                    >
                      <Play size={17} />
                      Play a slow guided round (with Hand Reference open)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
