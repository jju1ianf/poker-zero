import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  DecisionEvaluationResult,
  DecisionExerciseType,
  DecisionProgressMetrics,
  generatePricingReverseQuestions,
  getCorePricingOffers,
  getFlushStillLosesExample,
  getUpdatingScenario,
} from '@poker-zero/poker-engine';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Eye,
  Filter,
  HelpCircle,
  LineChart,
  RefreshCw,
  Scale,
  Sparkles,
  Target,
} from 'lucide-react';
import { DecisionAttemptClient, DecisionSessionClient, api } from '../api';
import { Term } from './GlossaryTerm';
import { PlayingCard } from './PlayingCard';

interface DecisionPracticeViewProps {
  initialExercise?: DecisionExerciseType;
  initialSessionId?: string;
  fourColor: boolean;
  speakCards: boolean;
  onGoToReviewDecisions: () => void;
  onDataUpdated: () => void;
}

const STEP_LABELS = [
  { idx: 0, key: 'ex1_frequency' as const, short: '1. Frequency', title: 'How often does it happen?' },
  { idx: 1, key: 'ex2_pricing' as const, short: '2. Pricing', title: 'What price would you pay?' },
  { idx: 2, key: 'ex3_updating' as const, short: '3. Updating', title: 'What did you learn from their bet?' },
  { idx: 3, key: 'ex4_decision_review' as const, short: '4. Decision Review', title: 'Was it a good decision?' },
];

function exerciseToStep(ex?: DecisionExerciseType): number {
  if (ex === 'ex2_pricing') return 1;
  if (ex === 'ex3_updating') return 2;
  if (ex === 'ex4_decision_review') return 3;
  return 0;
}

export const DecisionPracticeView: React.FC<DecisionPracticeViewProps> = ({
  initialExercise,
  initialSessionId,
  fourColor,
  speakCards,
  onGoToReviewDecisions,
  onDataUpdated,
}) => {
  const [session, setSession] = useState<DecisionSessionClient | null>(null);
  const [step, setStep] = useState<number>(exerciseToStep(initialExercise));
  const [sessionFinished, setSessionFinished] = useState(false);
  const [sessionMetrics, setSessionMetrics] = useState<DecisionProgressMetrics | null>(null);
  const [showTradingDebrief, setShowTradingDebrief] = useState(false);
  const [loading, setLoading] = useState(true);

  const bootSession = useCallback(async () => {
    setLoading(true);
    try {
      const sum = await api.getDecisionPracticeSummary(initialSessionId);
      if (initialExercise) {
        const targetStep = exerciseToStep(initialExercise);
        const s = await api.startDecisionSession({
          mode: 'five_min_sequence',
          startStep: targetStep,
          resumeExisting: false,
          initialState: { targetExercise: initialExercise },
        });
        setSession(s);
        setStep(targetStep);
        setSessionFinished(false);
      } else if (sum.activeSession && sum.activeSession.status === 'in_progress') {
        setSession(sum.activeSession);
        setStep(Math.min(3, Math.max(0, sum.activeSession.currentStep)));
        setSessionFinished(false);
      } else {
        const s = await api.startDecisionSession({
          mode: 'five_min_sequence',
          startStep: 0,
          resumeExisting: false,
        });
        setSession(s);
        setStep(0);
        setSessionFinished(false);
      }
      setSessionMetrics(sum.sessionMetrics ?? sum.metrics);
    } finally {
      setLoading(false);
    }
  }, [initialExercise, initialSessionId]);

  useEffect(() => {
    bootSession().catch(() => {});
  }, [bootSession]);

  const goToStep = async (nextStep: number) => {
    setStep(nextStep);
    setSessionFinished(false);
    if (session) {
      const updated = await api.updateDecisionSession(session.sessionId, {
        currentStep: nextStep,
        status: 'in_progress',
        state: { ...session.state, currentStep: nextStep },
      });
      setSession(updated);
    }
  };

  const finishSession = async () => {
    if (session) {
      await api.updateDecisionSession(session.sessionId, {
        currentStep: 3,
        status: 'completed',
        state: { ...session.state, completed: true },
      });
      const sum = await api.getDecisionPracticeSummary(session.sessionId);
      setSessionMetrics(sum.sessionMetrics ?? sum.metrics);
    }
    setSessionFinished(true);
    onDataUpdated();
  };

  const startFreshFiveMinSession = async (startAtStep = 0) => {
    const s = await api.startDecisionSession({
      mode: 'five_min_sequence',
      startStep: startAtStep,
      resumeExisting: false,
    });
    setSession(s);
    setStep(startAtStep);
    setSessionFinished(false);
    setShowTradingDebrief(false);
  };

  if (loading || !session) {
    return <div className="panel">Setting up your 5-minute Decision Practice table…</div>;
  }

  return (
    <div className="stack-md" style={{ maxWidth: 1180, margin: '0 auto' }} data-testid="decision-practice-root">
      {/* Compact Session Progress Header */}
      <div className="panel-subtle stack-sm">
        <div className="row-between">
          <div>
            <span className="badge badge-gold">Decision Practice · 5-Min Session</span>
            <h2 style={{ fontSize: 22, marginTop: 4 }}>
              {sessionFinished ? 'Session Debrief' : STEP_LABELS[step].title}
            </h2>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            {STEP_LABELS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`btn btn-sm ${!sessionFinished && step === s.idx ? 'btn-primary' : ''}`}
                onClick={() => goToStep(s.idx)}
                data-testid={`dp-step-btn-${s.idx + 1}`}
              >
                {s.short}
              </button>
            ))}
          </div>
        </div>
        <div className="progress-bar-track">
          <div
            className="progress-bar-fill"
            style={{ width: `${sessionFinished ? 100 : ((step + 1) / 4) * 100}%` }}
          />
        </div>
      </div>

      {/* Exercise 1: How often does it happen? */}
      {!sessionFinished && step === 0 && (
        <Exercise1Frequency
          sessionId={session.sessionId}
          fourColor={fourColor}
          speakCards={speakCards}
          onMetrics={setSessionMetrics}
          onNext={() => goToStep(1)}
        />
      )}

      {/* Exercise 2: What price would you pay? */}
      {!sessionFinished && step === 1 && (
        <Exercise2Pricing
          sessionId={session.sessionId}
          fourColor={fourColor}
          speakCards={speakCards}
          onMetrics={setSessionMetrics}
          onNext={() => goToStep(2)}
        />
      )}

      {/* Exercise 3: What did you learn from their bet? */}
      {!sessionFinished && step === 2 && (
        <Exercise3Updating
          sessionId={session.sessionId}
          fourColor={fourColor}
          speakCards={speakCards}
          onMetrics={setSessionMetrics}
          onNext={() => goToStep(3)}
        />
      )}

      {/* Exercise 4: Was it a good decision? */}
      {!sessionFinished && step === 3 && (
        <Exercise4DecisionReview
          sessionId={session.sessionId}
          fourColor={fourColor}
          speakCards={speakCards}
          onMetrics={setSessionMetrics}
          onFinishSession={finishSession}
        />
      )}

      {/* End-of-Session Observation + Optional Trading Debrief */}
      {sessionFinished && (
        <div className="stack-lg" data-testid="dp-session-complete">
          <div className="panel stack-md">
            <div className="row-between">
              <div className="row-wrap">
                <CheckCircle2 size={24} color="var(--accent-emerald)" />
                <h3 style={{ fontSize: 24 }}>5-Minute Session Complete</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onGoToReviewDecisions}
                data-testid="dp-open-review-btn"
              >
                Inspect Saved Decisions & Calibration →
              </button>
            </div>

            {sessionMetrics && (
              <div className="callout callout-gold row-between" data-testid="dp-session-observation">
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div style={{ fontSize: 12, color: 'var(--accent-gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                    One Specific Observation (from your actual attempts)
                  </div>
                  <div style={{ fontSize: 15.5, marginTop: 4 }}>{sessionMetrics.observation.message}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => startFreshFiveMinSession(exerciseToStep(sessionMetrics.observation.recommendedExercise))}
                  data-testid="dp-launch-recommended-drill"
                >
                  <Target size={16} />
                  {sessionMetrics.observation.recommendedLabel}
                </button>
              </div>
            )}

            <div className="row-wrap" style={{ gap: 10 }}>
              <button
                type="button"
                className="btn btn-emerald"
                onClick={() => setShowTradingDebrief((v) => !v)}
                data-testid="toggle-trading-debrief-btn"
              >
                <LineChart size={16} />
                {showTradingDebrief
                  ? 'Hide Optional Trading Debrief'
                  : 'Optional: Connect this session to trading (2-min debrief)'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => startFreshFiveMinSession(0)}
              >
                <RefreshCw size={15} /> Start a Fresh 5-Min Session
              </button>
            </div>
          </div>

          {showTradingDebrief && (
            <TradingDebriefPanel
              sessionId={session.sessionId}
              onRecorded={() => onDataUpdated()}
            />
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   EXERCISE 1: HOW OFTEN DOES IT HAPPEN?
   ============================================================================ */
const Exercise1Frequency: React.FC<{
  sessionId: string;
  fourColor: boolean;
  speakCards: boolean;
  onMetrics: (m: DecisionProgressMetrics) => void;
  onNext: () => void;
}> = ({ sessionId, fourColor, speakCards, onMetrics, onNext }) => {
  const [spot, setSpot] = useState<DecisionAttemptClient | null>(null);
  const [estimateInput, setEstimateInput] = useState<string>('20');
  const [usedCounterHint, setUsedCounterHint] = useState(false);
  const [showFormula, setShowFormula] = useState(false);
  const [spotlightHearts, setSpotlightHearts] = useState(false);
  const [showFlushLoses, setShowFlushLoses] = useState(false);
  const [spotlightOppWinningCards, setSpotlightOppWinningCards] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const flushLoses = useMemo(() => getFlushStillLosesExample(), []);

  const loadSpot = useCallback(
    async (variant: 'intro' | 'fresh') => {
      setSpotlightHearts(false);
      setUsedCounterHint(false);
      setShowFormula(false);
      setEstimateInput('20');
      const created = await api.createDecisionSpot({
        exerciseType: 'ex1_frequency',
        sessionId,
        variant,
      });
      setSpot(created);
    },
    [sessionId],
  );

  useEffect(() => {
    loadSpot('intro').catch(() => {});
  }, [loadSpot]);

  if (!spot) return <div className="panel">Dealing four shared cards and your two private cards…</div>;

  const snap = spot.promptSnapshot as {
    targetSuit: string;
    holeCards: Card[];
    turnBoard: Card[];
    visibleTargetSuitIds: string[];
    totalDeckCards: number;
    visibleCardCount: number;
    unseenCardCount: number;
    targetSuitInDeck: number;
    targetSuitVisible: number;
    targetSuitRemaining: number;
    prompt: string;
  };
  const heartIdSet = new Set(snap.visibleTargetSuitIds ?? []);
  const revealedRiver = spot.revealed ? ((spot.outcomeDetail?.riverCard as Card | undefined) ?? null) : null;
  const targetHit = Boolean(spot.outcomeHappened);

  const handleCommit = async () => {
    const val = Number(estimateInput);
    if (Number.isNaN(val) || val < 0 || val > 100) return;
    setSubmitting(true);
    try {
      const res = await api.commitDecisionAttempt(spot.attemptId, {
        userEstimatePct: val,
        usedHint: usedCounterHint,
      });
      setSpot(res.attempt);
      onMetrics(res.metrics);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="play-workspace">
        {/* LEFT: Card Table */}
        <div className="felt-table-outer">
          <div className="felt-table-inner" style={{ minHeight: 350 }}>
            <div className="board-center-zone">
              <span className="badge badge-gold">
                4 Shared Cards on the Turn · 1 Card Left to Be Dealt
              </span>
              <div className="card-row" style={{ justifyContent: 'center' }}>
                {snap.turnBoard.map((c) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    size="md"
                    fourColor={fourColor}
                    speakOnTap={speakCards}
                    highlighted={(spotlightHearts || spot.revealed) && heartIdSet.has(c.id)}
                    badge={spotlightHearts && heartIdSet.has(c.id) ? 'HEART' : undefined}
                  />
                ))}
                {revealedRiver ? (
                  <PlayingCard
                    card={revealedRiver}
                    size="md"
                    fourColor={fourColor}
                    highlighted={targetHit}
                    badge={targetHit ? 'RIVER HIT!' : 'RIVER'}
                  />
                ) : (
                  <PlayingCard faceDown size="md" />
                )}
              </div>
            </div>

            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <div className="seat-pod hero-pod">
                <div className="row-between">
                  <strong>Your 2 Private Cards</strong>
                  <span className="badge mono">6 visible · 46 unseen</span>
                </div>
                <div className="card-row" style={{ gap: 10 }}>
                  {snap.holeCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="md"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      highlighted={(spotlightHearts || spot.revealed) && heartIdSet.has(c.id)}
                      badge={spotlightHearts && heartIdSet.has(c.id) ? 'HEART' : undefined}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: One Clear Question */}
        <div className="panel stack-md">
          <div>
            <span className="badge badge-blue">Exercise 1 · Counting Unseen Cards</span>
            <h3 style={{ fontSize: 20, marginTop: 6 }}>{snap.prompt}</h3>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Notice the precise wording: this asks only whether the last card is a{' '}
            <strong>{snap.targetSuit.slice(0, -1)}</strong> — not yet whether you win the hand.
          </p>

          {!spot.revealed ? (
            <div className="stack-md">
              <div className="panel-subtle stack-sm">
                <label style={{ fontSize: 14, fontWeight: 600 }}>
                  Your estimate (%):
                  <div className="row-wrap" style={{ marginTop: 6 }}>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={estimateInput}
                      onChange={(e) => setEstimateInput(e.target.value)}
                      style={{ width: 96 }}
                      className="mono"
                      data-testid="ex1-estimate-input"
                    />
                    <span className="mono">%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={Number(estimateInput) || 0}
                      onChange={(e) => setEstimateInput(e.target.value)}
                      style={{ flex: 1 }}
                    />
                  </div>
                </label>
              </div>

              <div className="row-wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setUsedCounterHint(true);
                    setSpotlightHearts(true);
                  }}
                  data-testid="ex1-count-on-screen-btn"
                >
                  <HelpCircle size={15} /> Help me count on screen
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSpotlightHearts((v) => !v)}
                  data-testid="ex1-show-on-table-btn"
                >
                  <Eye size={15} /> Show me on the table
                </button>
              </div>

              {usedCounterHint && (
                <div className="callout callout-gold stack-sm" style={{ fontSize: 13.5 }} data-testid="ex1-counter-box">
                  <strong>On-Screen Deck Counter:</strong>
                  <div>• A full deck has <strong>{snap.targetSuitInDeck}</strong> {snap.targetSuit}.</div>
                  <div>• You can see <strong>{snap.targetSuitVisible}</strong> {snap.targetSuit} highlighted on the table.</div>
                  <div>
                    • That leaves <strong>{snap.targetSuitInDeck} − {snap.targetSuitVisible} = {snap.targetSuitRemaining}</strong> unseen {snap.targetSuit}.
                  </div>
                  <div>
                    • Total unseen cards: <strong>{snap.totalDeckCards} − {snap.visibleCardCount} = {snap.unseenCardCount}</strong>.
                  </div>
                  <div className="mono" style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>
                    {snap.targetSuitRemaining} / {snap.unseenCardCount} ≈ 19.6%
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={handleCommit}
                data-testid="ex1-submit-btn"
              >
                Lock Estimate & Deal Last Card
              </button>
            </div>
          ) : (
            <div className="stack-md" data-testid="ex1-reveal-box">
              <div className={`callout ${Math.abs((spot.userEstimatePct ?? 0) - (spot.trueProbabilityPct ?? 19.6)) <= 3 ? 'callout-emerald' : 'callout-gold'} stack-sm`}>
                <strong>
                  Exact chance: {snap.targetSuitRemaining}/{snap.unseenCardCount} = {spot.trueProbabilityPct}%
                  {' '}(your estimate: {spot.userEstimatePct}%)
                </strong>
                <div style={{ fontSize: 14 }}>
                  Last card dealt: <strong>{revealedRiver ? `${revealedRiver.rank === 14 ? 'A' : revealedRiver.rank === 13 ? 'K' : revealedRiver.rank === 12 ? 'Q' : revealedRiver.rank === 11 ? 'J' : revealedRiver.rank} of ${revealedRiver.suit}` : ''}</strong> —{' '}
                  {targetHit ? `a ${snap.targetSuit.slice(0, -1)} appeared!` : `not a ${snap.targetSuit.slice(0, -1)} this time.`}
                </div>
              </div>

              <div className="row-wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowFormula((v) => !v)}
                >
                  <Calculator size={14} /> {showFormula ? 'Hide math' : 'Show math'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSpotlightHearts((v) => !v)}
                >
                  <Eye size={14} /> Show me on the table
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => loadSpot('fresh')}
                  data-testid="ex1-fresh-spot-btn"
                >
                  <RefreshCw size={14} /> Fresh verified example
                </button>
              </div>

              {showFormula && (
                <div className="panel-subtle mono" style={{ fontSize: 13 }}>
                  P(last card is {snap.targetSuit.slice(0, -1)}) = (13 − 4) / (52 − 6) = 9 / 46 = 19.57% ≈ 19.6%
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                onClick={onNext}
                data-testid="ex1-next-btn"
              >
                Next: Exercise 2 — Pricing a Bet <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Worked Example: Making a Flush Still Loses! */}
      <div className="panel stack-md">
        <div className="row-between">
          <div>
            <strong>Why “a heart appears” ≠ “you win the hand”</strong>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Inspect a worked example where hitting the heart completes your Ace-high Flush and you still lose the pot.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowFlushLoses((v) => !v)}
            data-testid="ex1-toggle-flush-loses"
          >
            {showFlushLoses ? 'Hide worked example' : 'Show worked example (Flush still loses)'}
          </button>
        </div>

        {showFlushLoses && (
          <div className="stack-md">
            <div className="felt-table-outer">
              <div className="felt-table-inner" style={{ minHeight: 270 }}>
                <div className="opponents-grid">
                  <div className="seat-pod">
                    <div className="row-between">
                      <strong>Opponent</strong>
                      <span className="badge badge-coral">{flushLoses.opponentHandDescription}</span>
                    </div>
                    <div className="card-row" style={{ gap: 6 }}>
                      {flushLoses.opponentHoleCards.map((c) => (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="sm"
                          fourColor={fourColor}
                          highlighted={spotlightOppWinningCards || true}
                          badge="WINNER"
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="board-center-zone">
                  <div className="card-row" style={{ justifyContent: 'center' }}>
                    {flushLoses.boardFive.map((c) => {
                      const oppUses = flushLoses.opponentMakingCardIds.includes(c.id);
                      const heroUses = flushLoses.heroMakingCardIds.includes(c.id);
                      return (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="sm"
                          fourColor={fourColor}
                          highlighted={spotlightOppWinningCards ? oppUses : heroUses}
                          badge={spotlightOppWinningCards && oppUses ? 'OPP 5' : undefined}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="row-wrap" style={{ justifyContent: 'center' }}>
                  <div className="seat-pod hero-pod">
                    <div className="row-between">
                      <strong>You</strong>
                      <span className="badge">{flushLoses.heroHandDescription}</span>
                    </div>
                    <div className="card-row" style={{ gap: 6 }}>
                      {flushLoses.heroHoleCards.map((c) => (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="sm"
                          fourColor={fourColor}
                          dimmed={spotlightOppWinningCards}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="callout callout-coral row-between">
              <div style={{ flex: 1, fontSize: 14 }}>{flushLoses.explanation}</div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSpotlightOppWinningCards((v) => !v)}
              >
                <Eye size={14} />{' '}
                {spotlightOppWinningCards ? 'Show my Flush cards' : 'Show opponent’s winning cards on table'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   EXERCISE 2: WHAT PRICE WOULD YOU PAY?
   ============================================================================ */
const Exercise2Pricing: React.FC<{
  sessionId: string;
  fourColor: boolean;
  speakCards: boolean;
  onMetrics: (m: DecisionProgressMetrics) => void;
  onNext: () => void;
}> = ({ sessionId, fourColor, speakCards, onMetrics, onNext }) => {
  const { heroHoleCards, boardFive, offerA, offerB } = useMemo(() => getCorePricingOffers(), []);
  const [reverseSeed, setReverseSeed] = useState('ex2-rev-1');
  const reverseQuestions = useMemo(() => generatePricingReverseQuestions(reverseSeed), [reverseSeed]);

  const [pickA, setPickA] = useState<'call' | 'fold' | null>(null);
  const [pickB, setPickB] = useState<'call' | 'fold' | null>(null);
  const [whatChangedPick, setWhatChangedPick] = useState<string | null>(null);
  const [spotlightHeroPair, setSpotlightHeroPair] = useState(false);
  const [showFormula, setShowFormula] = useState(false);

  // Reverse questions
  const [revInput1, setRevInput1] = useState('');
  const [revResult1, setRevResult1] = useState<{ correct: boolean; trapHit: boolean; msg: string } | null>(null);
  const [revInput2, setRevInput2] = useState('');
  const [revResult2, setRevResult2] = useState<{ correct: boolean; msg: string } | null>(null);

  const activeOffer = pickA === null ? offerA : offerB;

  const handleActOffer = async (offer: typeof offerA, action: 'call' | 'fold') => {
    if (offer.id === offerA.id) setPickA(action);
    else setPickB(action);

    const res = await api.recordDecisionAttempt({
      sessionId,
      exerciseType: 'ex2_pricing',
      variantKey: offer.id,
      isScripted: true,
      userEstimatePct: offer.statedWinPct,
      trueProbabilityPct: offer.statedWinPct,
      modelProbabilityPct: offer.statedWinPct,
      offeredPotAfterBet: offer.potAfterOpponentBet,
      offeredCallCost: offer.callCost,
      userAction: action,
      promptSnapshot: {
        label: offer.label,
        potAfterOpponentBet: offer.potAfterOpponentBet,
        callCost: offer.callCost,
        finalPotIfCall: offer.finalPotIfCall,
        statedWinPct: offer.statedWinPct,
        heroHoleCards,
        boardFive,
      },
    });
    onMetrics(res.metrics);
  };

  const handleCheckRev1 = async () => {
    const q = reverseQuestions[0];
    const val = Number(revInput1);
    if (Number.isNaN(val)) return;
    const correct = Math.abs(val - q.exactAnswer) <= 1.2;
    const trapHit =
      !correct &&
      q.omittedCallTrapAnswer !== undefined &&
      Math.abs(val - q.omittedCallTrapAnswer) <= 1.5;

    setRevResult1({
      correct,
      trapHit,
      msg: correct
        ? `Exactly right (${q.exactAnswer}%)! ${q.explanation}`
        : trapHit
          ? `Caught the classic trap! Dividing ${q.callCost} ÷ ${q.potAfterOpponentBet} (${q.omittedCallTrapAnswer}%) leaves your own call out of the final pot. ${q.explanation}`
          : `Not quite — exact break-even is ${q.exactAnswer}%. ${q.explanation}`,
    });

    const res = await api.recordDecisionAttempt({
      sessionId,
      exerciseType: 'ex2_pricing',
      variantKey: q.id,
      isScripted: true,
      userEstimatePct: val,
      trueProbabilityPct: q.exactAnswer,
      offeredPotAfterBet: q.potAfterOpponentBet,
      offeredCallCost: q.callCost ?? null,
      arithmeticErrorTag: trapHit ? 'omitted_call_from_final_pot' : null,
      promptSnapshot: { prompt: q.prompt, potClarityLine: q.potClarityLine },
    });
    onMetrics(res.metrics);
  };

  const handleCheckRev2 = async () => {
    const q = reverseQuestions[1];
    const val = Number(revInput2);
    if (Number.isNaN(val)) return;
    const correct = Math.abs(val - q.exactAnswer) <= 1;
    setRevResult2({
      correct,
      msg: correct
        ? `Spot on (${q.exactAnswer} chips)! ${q.explanation}`
        : `Exact maximum call is ${q.exactAnswer} chips. ${q.explanation}`,
    });

    const res = await api.recordDecisionAttempt({
      sessionId,
      exerciseType: 'ex2_pricing',
      variantKey: q.id,
      isScripted: true,
      userEstimatePct: q.finalPot ? Math.round((val / q.finalPot) * 1000) / 10 : null,
      trueProbabilityPct: q.statedWinPct ?? null,
      promptSnapshot: { prompt: q.prompt, potClarityLine: q.potClarityLine },
    });
    onMetrics(res.metrics);
  };

  return (
    <div className="stack-md">
      <div className="play-workspace">
        {/* LEFT: River Card Table */}
        <div className="felt-table-outer">
          <div className="felt-table-inner" style={{ minHeight: 350 }}>
            <div className="board-center-zone">
              <span className="badge badge-gold">
                River (5th & Final Shared Card · No More Cards Will Be Dealt)
              </span>
              <div className="pot-pill">
                <span className="pot-chip-dot" />
                <span>
                  Middle pot: <strong className="mono">{activeOffer.potAfterOpponentBet}</strong> chips{' '}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    (includes opponent’s {activeOffer.callCost}-chip bet)
                  </span>
                </span>
              </div>
              <div className="badge badge-blue mono">
                Call costs {activeOffer.callCost} → Final pot = {activeOffer.finalPotIfCall} chips
              </div>

              <div className="card-row" style={{ justifyContent: 'center' }}>
                {boardFive.map((c) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    size="sm"
                    fourColor={fourColor}
                    speakOnTap={speakCards}
                    highlighted={spotlightHeroPair && c.rank === 13}
                  />
                ))}
              </div>
            </div>

            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <div className="seat-pod hero-pod">
                <div className="row-between">
                  <strong>Your Cards (Top Pair of Kings)</strong>
                  <span className="badge badge-emerald mono">Stated win chance: 25%</span>
                </div>
                <div className="card-row" style={{ gap: 8 }}>
                  {heroHoleCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="sm"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      highlighted={spotlightHeroPair && c.rank === 13}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Sequential Pricing Decisions */}
        <div className="panel stack-md">
          <div className="row-between">
            <span className="badge badge-blue">Exercise 2 · Pricing a River Bet</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSpotlightHeroPair((v) => !v)}
            >
              <Eye size={14} /> Show me on the table
            </button>
          </div>

          <div className="callout callout-blue" style={{ fontSize: 13.5 }}>
            <strong>Simplified rules for this drill:</strong> The <Term word="river" /> is the last
            shared card — no more cards will be dealt. Assume an exact <strong>25% chance to win</strong>,
            no ties, no fees, and only two choices: <strong>Call</strong> or <strong>Fold</strong>.
          </div>

          {/* Offer 1: 80 in middle, 20 to call */}
          <div className="panel-subtle stack-sm">
            <strong>1. {offerA.label}</strong>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{offerA.potClarityLine}</div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn ${pickA === 'call' ? 'btn-emerald' : ''}`}
                disabled={pickA !== null}
                onClick={() => handleActOffer(offerA, 'call')}
                data-testid="ex2-offerA-call"
              >
                Call 20
              </button>
              <button
                type="button"
                className={`btn ${pickA === 'fold' ? 'btn-danger' : ''}`}
                disabled={pickA !== null}
                onClick={() => handleActOffer(offerA, 'fold')}
                data-testid="ex2-offerA-fold"
              >
                Fold (0)
              </button>
            </div>
            {pickA && (
              <div className={`callout ${pickA === 'call' ? 'callout-emerald' : 'callout-gold'}`} style={{ fontSize: 13.5 }}>
                {offerA.arithmeticExplanation}
              </div>
            )}
          </div>

          {/* Offer 2: 70 in middle, 30 to call */}
          {pickA && (
            <div className="panel-subtle stack-sm">
              <strong>2. Same cards & 25% win chance — {offerB.label}</strong>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{offerB.potClarityLine}</div>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn ${pickB === 'call' ? 'btn-danger' : ''}`}
                  disabled={pickB !== null}
                  onClick={() => handleActOffer(offerB, 'call')}
                  data-testid="ex2-offerB-call"
                >
                  Call 30
                </button>
                <button
                  type="button"
                  className={`btn ${pickB === 'fold' ? 'btn-emerald' : ''}`}
                  disabled={pickB !== null}
                  onClick={() => handleActOffer(offerB, 'fold')}
                  data-testid="ex2-offerB-fold"
                >
                  Fold (0)
                </button>
              </div>
              {pickB && (
                <div className={`callout ${pickB === 'fold' ? 'callout-emerald' : 'callout-coral'}`} style={{ fontSize: 13.5 }}>
                  {offerB.arithmeticExplanation}
                </div>
              )}
            </div>
          )}

          {/* Side-by-side comparison + naming Expected Value & Break-Even Probability */}
          {pickA && pickB && (
            <div className="stack-md">
              <div className="grid-2">
                <div className="callout callout-emerald stack-sm" style={{ fontSize: 13 }}>
                  <strong>Offer 1 (80 middle / 20 call → 100 final)</strong>
                  <div>Need 20% to break even · Have 25%</div>
                  <strong className="mono">Average result: +5 chips → Call</strong>
                </div>
                <div className="callout callout-coral stack-sm" style={{ fontSize: 13 }}>
                  <strong>Offer 2 (70 middle / 30 call → 100 final)</strong>
                  <div>Need 30% to break even · Have 25%</div>
                  <strong className="mono">Average result: −5 chips → Fold</strong>
                </div>
              </div>

              <div className="panel-subtle stack-sm">
                <strong>What changed your answer between Offer 1 and Offer 2?</strong>
                <div className="row-wrap">
                  {[
                    { id: 'price', label: 'Only the price changed (20 vs. 30 for the same 100-chip final pot)' },
                    { id: 'cards', label: 'My cards got weaker' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`btn btn-sm ${whatChangedPick === opt.id ? 'btn-primary' : ''}`}
                      onClick={() => setWhatChangedPick(opt.id)}
                      data-testid={`ex2-changed-${opt.id}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {whatChangedPick && (
                  <div className="callout callout-gold" style={{ fontSize: 13.5 }}>
                    <strong>Two names for the exact math you just did:</strong>
                    <div>
                      • <strong><Term word="expected value">Expected value</Term> (EV):</strong> the average chip gain or loss per call (+5 chips in Offer 1, −5 chips in Offer 2).
                    </div>
                    <div>
                      • <strong>Break-even probability:</strong> the minimum win chance where calling earns 0 (20% in Offer 1, 30% in Offer 2).
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowFormula((v) => !v)}
              >
                <Calculator size={14} /> {showFormula ? 'Hide formulas' : 'Show formulas on demand'}
              </button>
              {showFormula && (
                <div className="panel-subtle mono" style={{ fontSize: 12.5 }}>
                  EV(Call) = p × (Pot after opp bet) − (1 − p) × (Call Cost)
                  <br />
                  Break-Even Probability = Call Cost ÷ (Pot after opp bet + Call Cost)
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reverse Pricing Checks */}
      {pickA && pickB && (
        <div className="panel stack-md">
          <div className="row-between">
            <strong>Now Reverse It (Both Directions)</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setReverseSeed(`rev-${Date.now().toString(36)}`);
                setRevInput1('');
                setRevResult1(null);
                setRevInput2('');
                setRevResult2(null);
              }}
            >
              <RefreshCw size={14} /> Fresh numbers
            </button>
          </div>
          <div className="grid-2">
            {/* Price -> Break-even % */}
            <div className="panel-subtle stack-sm">
              <span className="badge badge-blue" style={{ width: 'fit-content' }}>
                Price → Break-Even Probability
              </span>
              <p style={{ margin: 0, fontSize: 14 }}>{reverseQuestions[0].prompt}</p>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {reverseQuestions[0].potClarityLine}
              </div>
              <div className="row-wrap">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 25"
                  value={revInput1}
                  onChange={(e) => setRevInput1(e.target.value)}
                  style={{ width: 95 }}
                  className="mono"
                  data-testid="ex2-rev1-input"
                />
                <span className="mono">%</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleCheckRev1}
                  data-testid="ex2-rev1-submit"
                >
                  Check
                </button>
              </div>
              {revResult1 && (
                <div className={`callout ${revResult1.correct ? 'callout-emerald' : 'callout-coral'}`} style={{ fontSize: 13.5 }}>
                  {revResult1.msg}
                </div>
              )}
            </div>

            {/* Probability -> Max call price */}
            <div className="panel-subtle stack-sm">
              <span className="badge badge-gold" style={{ width: 'fit-content' }}>
                Probability → Most You Would Pay
              </span>
              <p style={{ margin: 0, fontSize: 14 }}>{reverseQuestions[1].prompt}</p>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {reverseQuestions[1].potClarityLine}
              </div>
              <div className="row-wrap">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="chips"
                  value={revInput2}
                  onChange={(e) => setRevInput2(e.target.value)}
                  style={{ width: 95 }}
                  className="mono"
                  data-testid="ex2-rev2-input"
                />
                <span>chips</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleCheckRev2}
                  data-testid="ex2-rev2-submit"
                >
                  Check
                </button>
              </div>
              {revResult2 && (
                <div className={`callout ${revResult2.correct ? 'callout-emerald' : 'callout-coral'}`} style={{ fontSize: 13.5 }}>
                  {revResult2.msg}
                </div>
              )}
            </div>
          </div>

          <div className="row-between">
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Ready to see how an opponent’s bet changes your probability estimate?
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onNext}
              data-testid="ex2-next-btn"
            >
              Next: Exercise 3 — Updating From a Bet <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   EXERCISE 3: WHAT DID YOU LEARN FROM THEIR BET?
   ============================================================================ */
const Exercise3Updating: React.FC<{
  sessionId: string;
  fourColor: boolean;
  speakCards: boolean;
  onMetrics: (m: DecisionProgressMetrics) => void;
  onNext: () => void;
}> = ({ sessionId, fourColor, speakCards, onMetrics, onNext }) => {
  const [variant, setVariant] = useState<'tight_value' | 'loose_bluffy' | 'card_combos'>('tight_value');
  const scenario = useMemo(() => getUpdatingScenario(variant), [variant]);

  const [priorInput, setPriorInput] = useState('');
  const [priorChecked, setPriorChecked] = useState(false);
  const [filteredToBets, setFilteredToBets] = useState(false);
  const [posteriorInput, setPosteriorInput] = useState('');
  const [posteriorChecked, setPosteriorChecked] = useState(false);
  const [actionPick, setActionPick] = useState<'call' | 'fold' | null>(null);
  const [showFormula, setShowFormula] = useState(false);

  const switchVariant = (nextVar: 'tight_value' | 'loose_bluffy' | 'card_combos') => {
    setVariant(nextVar);
    setPriorInput('');
    setPriorChecked(false);
    setFilteredToBets(false);
    setPosteriorInput('');
    setPosteriorChecked(false);
    setActionPick(null);
  };

  const handleAction = async (act: 'call' | 'fold') => {
    setActionPick(act);
    const postVal = Number(posteriorInput);
    const res = await api.recordDecisionAttempt({
      sessionId,
      exerciseType: 'ex3_updating',
      variantKey: scenario.id,
      isScripted: true,
      userEstimatePct: Number.isNaN(postVal) ? scenario.posteriorAheadPct : postVal,
      trueProbabilityPct: scenario.posteriorAheadPct,
      modelProbabilityPct: scenario.posteriorAheadPct,
      offeredPotAfterBet: scenario.offeredPotAfterBet,
      offeredCallCost: scenario.offeredCallCost,
      userAction: act,
      promptSnapshot: {
        title: scenario.title,
        assumptionDisclosure: scenario.assumptionDisclosure,
        heroHoleCards: scenario.heroHoleCards,
        boardFive: scenario.boardFive,
      },
    });
    onMetrics(res.metrics);
  };

  const visibleTiles = filteredToBets ? scenario.tiles.filter((t) => t.takesBetAction) : scenario.tiles;

  return (
    <div className="stack-md">
      {/* Variant switcher + board header */}
      <div className="panel-subtle row-between">
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'tight_value' ? 'btn-primary' : ''}`}
            onClick={() => switchVariant('tight_value')}
            data-testid="ex3-variant-tight"
          >
            Opponent A (Value-Heavy · 20 tiles)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'loose_bluffy' ? 'btn-primary' : ''}`}
            onClick={() => switchVariant('loose_bluffy')}
            data-testid="ex3-variant-loose"
          >
            Replay Same Board vs. Opponent B (More Bluffs)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'card_combos' ? 'btn-primary' : ''}`}
            onClick={() => switchVariant('card_combos')}
            data-testid="ex3-variant-combos"
          >
            Verified Card Combos (12 hands)
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 10 }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Your Hand:</span>
          <div className="card-row" style={{ gap: 4 }}>
            {scenario.heroHoleCards.map((c) => (
              <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} speakOnTap={speakCards} />
            ))}
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Board:</span>
          <div className="card-row" style={{ gap: 4 }}>
            {scenario.boardFive.map((c) => (
              <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
            ))}
          </div>
        </div>
      </div>

      <div className="callout callout-blue" style={{ fontSize: 13.5 }}>
        <strong>Supplied Assumptions:</strong> {scenario.assumptionDisclosure}
      </div>

      <div className="play-workspace">
        {/* LEFT: Interactive 20-Tile Population */}
        <div className="panel stack-md">
          <div className="row-between">
            <strong>
              {filteredToBets
                ? `Filtered to Hands That Bet (${visibleTiles.length} of ${scenario.totalCount})`
                : `All ${scenario.totalCount} Equally Likely Holdings Before the Bet`}
            </strong>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="badge badge-coral">
                Beats you: {visibleTiles.filter((t) => t.category === 'beats_you').length}
              </span>
              <span className="badge badge-emerald">
                You beat: {visibleTiles.filter((t) => t.category === 'you_beat').length}
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))',
              gap: 8,
            }}
            data-testid="ex3-tiles-grid"
          >
            {scenario.tiles.map((tile) => {
              const hiddenByFilter = filteredToBets && !tile.takesBetAction;
              return (
                <div
                  key={tile.id}
                  className="panel-subtle"
                  style={{
                    padding: '8px 9px',
                    fontSize: 12,
                    borderColor:
                      tile.category === 'you_beat'
                        ? 'rgba(44, 197, 139, 0.45)'
                        : 'rgba(229, 99, 83, 0.45)',
                    background:
                      tile.category === 'you_beat'
                        ? 'rgba(44, 197, 139, 0.1)'
                        : 'rgba(229, 99, 83, 0.1)',
                    opacity: hiddenByFilter ? 0.14 : 1,
                    transform: hiddenByFilter ? 'scale(0.92)' : 'scale(1)',
                    transition: 'opacity 0.2s ease, transform 0.2s ease',
                  }}
                >
                  <div style={{ fontWeight: 700, color: tile.category === 'you_beat' ? '#6ee7b7' : '#fda4af' }}>
                    {tile.category === 'you_beat' ? 'You beat' : 'Beats you'}
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-primary)' }}>
                    {tile.cardNotation}
                  </div>
                  {priorChecked && (
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {tile.takesBetAction ? 'Bets river' : 'Checks (dropped)'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Step-by-Step Updating Flow */}
        <div className="panel stack-md">
          {/* Step 1: Prior */}
          <div className="panel-subtle stack-sm">
            <strong>Step 1 · Before the bet, how often are you ahead?</strong>
            <div className="row-wrap">
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 50"
                value={priorInput}
                onChange={(e) => setPriorInput(e.target.value)}
                style={{ width: 90 }}
                className="mono"
                data-testid="ex3-prior-input"
              />
              <span className="mono">%</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setPriorChecked(true)}
                data-testid="ex3-prior-submit"
              >
                Check Prior
              </button>
            </div>
            {priorChecked && (
              <div className="callout callout-emerald" style={{ fontSize: 13.5 }}>
                Before any bet, you beat <strong>{scenario.priorAheadCount} of {scenario.totalCount}</strong> equally likely holdings = <strong>{scenario.priorAheadPct}%</strong>.
              </div>
            )}
          </div>

          {/* Step 2: Reveal bet & physically filter */}
          {priorChecked && (
            <div className="panel-subtle stack-sm">
              <strong>Step 2 · Opponent bets {scenario.offeredCallCost} chips!</strong>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                This opponent bets <strong>{scenario.betsFromBeatsYou}</strong> of the holdings that
                beat you and <strong>{scenario.betsFromYouBeat}</strong> of the holdings you beat.
                Filter out the hands that check!
              </p>
              <button
                type="button"
                className={`btn ${filteredToBets ? 'btn-emerald' : 'btn-primary'}`}
                onClick={() => setFilteredToBets((v) => !v)}
                data-testid="ex3-filter-btn"
              >
                <Filter size={15} />
                {filteredToBets
                  ? `Showing ONLY the ${scenario.totalBettingCount} betting holdings ✓`
                  : `Filter ${scenario.totalCount} tiles → ${scenario.totalBettingCount} betting hands`}
              </button>
            </div>
          )}

          {/* Step 3: Revised estimate + Price decision */}
          {filteredToBets && (
            <div className="panel-subtle stack-sm">
              <strong>
                Step 3 · Among the {scenario.totalBettingCount} remaining betting hands, how often are
                you ahead now?
              </strong>
              <div className="row-wrap">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="%"
                  value={posteriorInput}
                  onChange={(e) => setPosteriorInput(e.target.value)}
                  style={{ width: 90 }}
                  className="mono"
                  data-testid="ex3-posterior-input"
                />
                <span className="mono">%</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setPosteriorChecked(true)}
                  data-testid="ex3-posterior-submit"
                >
                  Check Updated Odds
                </button>
              </div>
              {posteriorChecked && (
                <div className="callout callout-gold" style={{ fontSize: 13.5 }}>
                  You beat <strong>{scenario.betsFromYouBeat}</strong> of the{' '}
                  <strong>{scenario.totalBettingCount}</strong> hands that bet ={' '}
                  <strong>{scenario.posteriorAheadPct}%</strong>!
                </div>
              )}
            </div>
          )}

          {posteriorChecked && (
            <div className="callout callout-blue stack-sm">
              <strong>
                Step 4 · Price Decision: {scenario.offeredPotAfterBet} chips in the middle (includes
                their {scenario.offeredCallCost} bet). Calling costs {scenario.offeredCallCost} →{' '}
                {scenario.finalPotIfCall} final pot (need {scenario.breakEvenPct}%).
              </strong>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn ${actionPick === 'call' ? 'btn-primary' : ''}`}
                  onClick={() => handleAction('call')}
                  data-testid="ex3-act-call"
                >
                  Call {scenario.offeredCallCost}
                </button>
                <button
                  type="button"
                  className={`btn ${actionPick === 'fold' ? 'btn-primary' : ''}`}
                  onClick={() => handleAction('fold')}
                  data-testid="ex3-act-fold"
                >
                  Fold (0)
                </button>
              </div>
              {actionPick && (
                <div className="callout callout-emerald" style={{ fontSize: 13.5 }}>
                  At the updated {scenario.posteriorAheadPct}% win chance against a {scenario.breakEvenPct}%
                  break-even price, calling has{' '}
                  <strong className="mono">
                    {scenario.evAtPosterior >= 0 ? `+${scenario.evAtPosterior}` : scenario.evAtPosterior} chips EV
                  </strong>{' '}
                  → <strong>{scenario.profitableActionAtModel.toUpperCase()}</strong>.
                  {variant === 'tight_value' && (
                    <div style={{ marginTop: 6 }}>
                      Now click <strong>“Replay Same Board vs. Opponent B”</strong> above to see how
                      an identical-looking bet changes everything when the opponent bluffs more!
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="row-between">
            <button type="button" className="btn btn-sm" onClick={() => setShowFormula((v) => !v)}>
              <Calculator size={14} /> {showFormula ? 'Hide Bayes note' : 'Show Bayes formula'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onNext}
              data-testid="ex3-next-btn"
            >
              Next: Exercise 4 — Honest Decision Review <ArrowRight size={16} />
            </button>
          </div>
          {showFormula && (
            <div className="panel-subtle mono" style={{ fontSize: 12.5 }}>
              P(Ahead | Bet) = (# Ahead & Bets) ÷ (# Ahead & Bets + # Behind & Bets) ={' '}
              {scenario.betsFromYouBeat} ÷ ({scenario.betsFromYouBeat} + {scenario.betsFromBeatsYou}) ={' '}
              {scenario.posteriorAheadPct}%
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   EXERCISE 4: WAS IT A GOOD DECISION? (PRE-REVEAL LOCK + DUAL-MODEL REVIEW)
   ============================================================================ */
const Exercise4DecisionReview: React.FC<{
  sessionId: string;
  fourColor: boolean;
  speakCards: boolean;
  onMetrics: (m: DecisionProgressMetrics) => void;
  onFinishSession: () => void;
}> = ({ sessionId, fourColor, speakCards, onMetrics, onFinishSession }) => {
  const [variant, setVariant] = useState<'authored_good_loses' | 'authored_bad_wins' | 'fresh'>(
    'authored_good_loses',
  );
  const [spot, setSpot] = useState<DecisionAttemptClient | null>(null);
  const [evaluation, setEvaluation] = useState<DecisionEvaluationResult | null>(null);

  const [estimateInput, setEstimateInput] = useState('30');
  const [actionPick, setActionPick] = useState<'call' | 'fold'>('call');
  const [reasonInput, setReasonInput] = useState('');
  const [spotlightBoard, setSpotlightBoard] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadVariant = useCallback(
    async (v: 'authored_good_loses' | 'authored_bad_wins' | 'fresh') => {
      setVariant(v);
      setEvaluation(null);
      setReasonInput('');
      setEstimateInput(v === 'authored_good_loses' ? '30' : v === 'authored_bad_wins' ? '30' : '35');
      setActionPick('call');
      const created = await api.createDecisionSpot({
        exerciseType: 'ex4_decision_review',
        sessionId,
        variant: v,
      });
      setSpot(created);
    },
    [sessionId],
  );

  useEffect(() => {
    loadVariant('authored_good_loses').catch(() => {});
  }, [loadVariant]);

  if (!spot) return <div className="panel">Setting up river decision spot…</div>;

  const snap = spot.promptSnapshot as {
    title: string;
    heroHoleCards: Card[];
    boardFive: Card[];
    potAfterOpponentBet: number;
    callCost: number;
    finalPotIfCall: number;
    breakEvenPct: number;
    opponentProfileLabel: string;
    modelAssumptionNote: string;
    potClarityLine: string;
  };
  const oppCards = spot.revealed ? ((spot.outcomeDetail?.opponentHoleCards as Card[] | undefined) ?? null) : null;
  const outcomeSummary = spot.revealed ? String(spot.outcomeDetail?.outcomeSummary ?? '') : '';

  const handleCommit = async () => {
    const est = Number(estimateInput);
    if (Number.isNaN(est) || est < 0 || est > 100) return;
    setSubmitting(true);
    try {
      const res = await api.commitDecisionAttempt(spot.attemptId, {
        userEstimatePct: est,
        userAction: actionPick,
        userReason: reasonInput,
      });
      setSpot(res.attempt);
      setEvaluation(res.evaluation ?? null);
      onMetrics(res.metrics);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="panel-subtle row-between">
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'authored_good_loses' ? 'btn-primary' : ''}`}
            onClick={() => loadVariant('authored_good_loses')}
            data-testid="ex4-case-good-loses"
          >
            Case A: Profitable Call That Loses
          </button>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'authored_bad_wins' ? 'btn-primary' : ''}`}
            onClick={() => loadVariant('authored_bad_wins')}
            data-testid="ex4-case-bad-wins"
          >
            Case B: Unprofitable Call That Wins
          </button>
          <button
            type="button"
            className={`btn btn-sm ${variant === 'fresh' ? 'btn-emerald' : ''}`}
            onClick={() => loadVariant('fresh')}
            data-testid="ex4-case-fresh"
          >
            <Sparkles size={14} /> Fresh Unscripted Spot (Counts for Calibration)
          </button>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setSpotlightBoard((v) => !v)}>
          <Eye size={14} /> Show me on the table
        </button>
      </div>

      <div className="play-workspace">
        {/* LEFT: River Card Table */}
        <div className="felt-table-outer">
          <div className="felt-table-inner" style={{ minHeight: 350 }}>
            <div className="opponents-grid">
              <div className="seat-pod">
                <div className="row-between">
                  <strong>Opponent</strong>
                  <span className="badge badge-gold mono">Bet {snap.callCost}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {snap.opponentProfileLabel}
                </div>
                <div className="card-row" style={{ gap: 6, justifyContent: 'center' }}>
                  {oppCards ? (
                    oppCards.map((c) => (
                      <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} highlighted={!spot.outcomeHappened} />
                    ))
                  ) : (
                    <>
                      <PlayingCard faceDown size="sm" />
                      <PlayingCard faceDown size="sm" />
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="board-center-zone">
              <div className="pot-pill">
                <span className="pot-chip-dot" />
                <span>
                  Middle: <strong className="mono">{snap.potAfterOpponentBet}</strong> · Call:{' '}
                  <strong className="mono">{snap.callCost}</strong> → Final:{' '}
                  <strong className="mono">{snap.finalPotIfCall}</strong>
                </span>
              </div>
              <div className="card-row" style={{ justifyContent: 'center' }}>
                {snap.boardFive.map((c) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    size="sm"
                    fourColor={fourColor}
                    speakOnTap={speakCards}
                    highlighted={spotlightBoard && snap.heroHoleCards.some((h) => h.rank === c.rank)}
                  />
                ))}
              </div>
            </div>

            <div className="row-wrap" style={{ justifyContent: 'center' }}>
              <div className="seat-pod hero-pod">
                <div className="row-between">
                  <strong>Your Cards</strong>
                  <span className="badge badge-blue mono">Break-even: {snap.breakEvenPct}%</span>
                </div>
                <div className="card-row" style={{ gap: 8 }}>
                  {snap.heroHoleCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="sm"
                      fourColor={fourColor}
                      speakOnTap={speakCards}
                      highlighted={spotlightBoard}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Pre-Reveal Lock -> Post-Reveal Dual-Model Evaluation */}
        <div className="panel stack-md">
          <h3 style={{ fontSize: 20 }}>{snap.title}</h3>
          <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{snap.potClarityLine}</div>

          {!spot.revealed ? (
            <div className="stack-md" data-testid="ex4-pre-reveal-form">
              <div className="callout callout-gold" style={{ fontSize: 13.5 }}>
                <strong>Lock your reasoning before the cards turn over:</strong> Your estimate,
                action, and one-sentence reason are saved locally before the outcome is revealed.
              </div>

              <label className="stack-sm" style={{ fontSize: 14, fontWeight: 600 }}>
                1. Your estimated chance to win (%):
                <div className="row-wrap">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={estimateInput}
                    onChange={(e) => setEstimateInput(e.target.value)}
                    style={{ width: 90 }}
                    className="mono"
                    data-testid="ex4-estimate-input"
                  />
                  <span className="mono">%</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Number(estimateInput) || 0}
                    onChange={(e) => setEstimateInput(e.target.value)}
                    style={{ flex: 1 }}
                  />
                </div>
              </label>

              <div className="stack-sm">
                <strong style={{ fontSize: 14 }}>2. Your Action:</strong>
                <div className="row-wrap">
                  <button
                    type="button"
                    className={`btn ${actionPick === 'call' ? 'btn-emerald' : ''}`}
                    onClick={() => setActionPick('call')}
                    data-testid="ex4-pick-call"
                  >
                    Call {snap.callCost}
                  </button>
                  <button
                    type="button"
                    className={`btn ${actionPick === 'fold' ? 'btn-danger' : ''}`}
                    onClick={() => setActionPick('fold')}
                    data-testid="ex4-pick-fold"
                  >
                    Fold (0)
                  </button>
                </div>
              </div>

              <label className="stack-sm" style={{ fontSize: 14, fontWeight: 600 }}>
                3. Optional one-sentence reason (saved for Review):
                <input
                  type="text"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="e.g. 'They miss enough draws here that I win more than 20% of the time.'"
                  data-testid="ex4-reason-input"
                />
              </label>

              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={handleCommit}
                data-testid="ex4-commit-btn"
              >
                Lock Decision & Reveal Outcome
              </button>
            </div>
          ) : (
            <div className="stack-md" data-testid="ex4-revealed-analysis">
              <div className={`callout ${spot.outcomeHappened ? 'callout-emerald' : 'callout-coral'} stack-sm`}>
                <strong>
                  Outcome: {spot.outcomeHappened ? 'You WON the pot!' : 'You LOST the pot.'}
                </strong>
                <div style={{ fontSize: 14 }}>{outcomeSummary}</div>
              </div>

              {evaluation && (
                <div className="stack-sm">
                  <div className="grid-2">
                    <div className="panel-subtle">
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>AT YOUR ESTIMATE ({evaluation.userEstimatePct}%)</div>
                      <strong className="mono" style={{ fontSize: 16, color: evaluation.evAtUserEstimate >= 0 ? '#6ee7b7' : '#fda4af' }}>
                        Call EV: {evaluation.evAtUserEstimate >= 0 ? `+${evaluation.evAtUserEstimate}` : evaluation.evAtUserEstimate} chips
                      </strong>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        Implies: <strong>{evaluation.optimalActionForUserEstimate.toUpperCase()}</strong>
                      </div>
                    </div>
                    <div className="panel-subtle">
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>EXERCISE MODEL ({evaluation.modelWinPct}%)</div>
                      <strong className="mono" style={{ fontSize: 16, color: evaluation.evAtModelEstimate >= 0 ? '#6ee7b7' : '#fda4af' }}>
                        Call EV: {evaluation.evAtModelEstimate >= 0 ? `+${evaluation.evAtModelEstimate}` : evaluation.evAtModelEstimate} chips
                      </strong>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        Implies: <strong>{evaluation.optimalActionForModel.toUpperCase()}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="callout callout-blue stack-sm" style={{ fontSize: 13.5 }}>
                    <div><strong>1. Arithmetic & Action Check:</strong> {evaluation.arithmeticSummary}</div>
                    <div><strong>2. Your Estimate vs. Exercise Model:</strong> {evaluation.disagreementSummary}</div>
                    <div><strong>3. Assumption That Mattered Most:</strong> {snap.modelAssumptionNote}</div>
                  </div>
                </div>
              )}

              <div className="row-wrap" style={{ gap: 8 }}>
                {variant === 'authored_good_loses' && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => loadVariant('authored_bad_wins')}
                  >
                    Try Case B (Unprofitable Call That Wins)
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onFinishSession}
                  data-testid="ex4-finish-session-btn"
                >
                  Finish 5-Min Session & See Debrief <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   OPTIONAL POST-SESSION TRADING DEBRIEF (BINARY CONTRACT + MARKET SIGNAL)
   ============================================================================ */
const TradingDebriefPanel: React.FC<{
  sessionId: string;
  onRecorded: () => void;
}> = ({ sessionId, onRecorded }) => {
  // 1. Binary Contract Pricing ($1 / $0, 25% estimate, buy at $0.20 vs $0.30, zero fees)
  const [buy20, setBuy20] = useState<'buy' | 'pass' | null>(null);
  const [buy30, setBuy30] = useState<'buy' | 'pass' | null>(null);
  const [hardestInput, setHardestInput] = useState<string | null>(null);

  // 2. Market Signal Updating (20 cases: 10 Thesis Right / 10 Thesis Wrong; 8/10 vs 2/10 signal)
  const [signalFiltered, setSignalFiltered] = useState(false);
  const [signalNoisy, setSignalNoisy] = useState(false);
  const [signalEstimate, setSignalEstimate] = useState('');
  const [signalChecked, setSignalChecked] = useState(false);

  const rightFires = signalNoisy ? 6 : 8;
  const wrongFires = signalNoisy ? 6 : 2;
  const totalFires = rightFires + wrongFires;
  const updatedThesisPct = Math.round((rightFires / totalFires) * 1000) / 10;

  const recordTradingPricing = async (priceCents: number, choice: 'buy' | 'pass') => {
    if (priceCents === 20) setBuy20(choice);
    else setBuy30(choice);
    await api.recordDecisionAttempt({
      sessionId,
      exerciseType: 'trading_pricing',
      variantKey: `contract_${priceCents}c`,
      isScripted: true,
      userEstimatePct: 25,
      trueProbabilityPct: 25,
      offeredPotAfterBet: 100 - priceCents,
      offeredCallCost: priceCents,
      userAction: choice === 'buy' ? 'call' : 'fold',
      promptSnapshot: { contractPayout: '$1 / $0', price: `$0.${priceCents}`, estimate: '25%' },
    });
    onRecorded();
  };

  const handleCheckSignal = async () => {
    setSignalChecked(true);
    const val = Number(signalEstimate);
    if (!Number.isNaN(val)) {
      await api.recordDecisionAttempt({
        sessionId,
        exerciseType: 'trading_updating',
        variantKey: signalNoisy ? 'signal_noisy' : 'signal_clean',
        isScripted: true,
        userEstimatePct: val,
        trueProbabilityPct: updatedThesisPct,
        promptSnapshot: { rightFires, wrongFires, totalFires },
      });
      onRecorded();
    }
  };

  return (
    <div className="panel stack-lg" data-testid="trading-debrief-panel">
      <div className="row-between">
        <div>
          <span className="badge badge-emerald">Optional Debrief · Connecting Poker to Markets</span>
          <h3 style={{ fontSize: 22, marginTop: 4 }}>Same Math, Market Context</h3>
        </div>
        <Scale size={22} color="var(--accent-gold)" />
      </div>

      <div className="grid-2">
        {/* Market Pricing Exercise */}
        <div className="panel-subtle stack-md">
          <strong>1. Pricing a Binary Contract ($1 if event happens, $0 otherwise · zero fees)</strong>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Your estimated probability is <strong>25%</strong> — identical to Exercise 2’s river hand.
          </p>

          <div className="stack-sm">
            <div style={{ fontSize: 14 }}>Would you buy the contract at <strong>$0.20</strong>?</div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${buy20 === 'buy' ? 'btn-emerald' : ''}`}
                onClick={() => recordTradingPricing(20, 'buy')}
                data-testid="trading-buy-20"
              >
                Buy at $0.20
              </button>
              <button
                type="button"
                className={`btn btn-sm ${buy20 === 'pass' ? 'btn-danger' : ''}`}
                onClick={() => recordTradingPricing(20, 'pass')}
              >
                Pass
              </button>
            </div>
            {buy20 && (
              <div className="callout callout-emerald" style={{ fontSize: 13 }}>
                At $0.20: win +$0.80 (25%) or lose −$0.20 (75%) → EV = <strong>+$0.05</strong> per contract (exact match to calling 20 into 80!).
              </div>
            )}
          </div>

          <div className="stack-sm">
            <div style={{ fontSize: 14 }}>Now the quote moves to <strong>$0.30</strong> (same 25% view). Buy or pass?</div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${buy30 === 'buy' ? 'btn-danger' : ''}`}
                onClick={() => recordTradingPricing(30, 'buy')}
              >
                Buy at $0.30
              </button>
              <button
                type="button"
                className={`btn btn-sm ${buy30 === 'pass' ? 'btn-emerald' : ''}`}
                onClick={() => recordTradingPricing(30, 'pass')}
                data-testid="trading-pass-30"
              >
                Pass
              </button>
            </div>
            {buy30 && (
              <div className="callout callout-gold" style={{ fontSize: 13 }}>
                At $0.30: win +$0.70 (25%) or lose −$0.30 (75%) → EV = <strong>−$0.05</strong> per contract (exact match to folding 30 into 70!).
              </div>
            )}
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: 13.5 }}>In a real trade, which input is hardest to estimate?</strong>
            <div className="row-wrap">
              {[
                { id: 'prob', label: 'The true probability of the event' },
                { id: 'price', label: 'The quoted market price' },
                { id: 'fees', label: 'The exchange fees' },
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`btn btn-sm ${hardestInput === o.id ? 'btn-primary' : ''}`}
                  onClick={() => setHardestInput(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {hardestInput && (
              <div className="callout callout-blue" style={{ fontSize: 13 }}>
                {hardestInput === 'prob'
                  ? 'Exactly! Market prices and fees are printed on the screen — just like pot size and call cost on the poker table. Estimating true probability is where real edge (and calibration error) lives.'
                  : 'Price and fees are visible before you click. The hardest input in both markets and poker is estimating the true probability.'}
              </div>
            )}
          </div>
        </div>

        {/* Market Updating Exercise */}
        <div className="panel-subtle stack-md">
          <div className="row-between">
            <strong>2. Updating on a Hypothetical Market Signal (20 Cases)</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSignalNoisy((v) => !v);
                setSignalFiltered(false);
                setSignalChecked(false);
              }}
            >
              {signalNoisy ? 'Use clean signal (8/10 vs 2/10)' : 'Try noisier signal (6/10 vs 6/10)'}
            </button>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Start with 20 equally likely scenarios: <strong>10 Thesis Right</strong> and{' '}
            <strong>10 Thesis Wrong</strong> (50% prior). This hypothetical signal fires in{' '}
            <strong>{rightFires} of 10</strong> right cases and <strong>{wrongFires} of 10</strong>{' '}
            wrong cases.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
            {Array.from({ length: 20 }, (_, i) => {
              const isRight = i < 10;
              const fires = isRight ? i < rightFires : i - 10 < wrongFires;
              const dim = signalFiltered && !fires;
              return (
                <div
                  key={i}
                  style={{
                    padding: '6px 4px',
                    borderRadius: 6,
                    textAlign: 'center',
                    fontSize: 11,
                    fontWeight: 600,
                    background: isRight ? 'rgba(44, 197, 139, 0.16)' : 'rgba(229, 99, 83, 0.16)',
                    border: `1px solid ${isRight ? 'rgba(44, 197, 139, 0.45)' : 'rgba(229, 99, 83, 0.45)'}`,
                    opacity: dim ? 0.15 : 1,
                  }}
                >
                  {isRight ? 'Right' : 'Wrong'}
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {fires ? 'Signal' : 'Quiet'}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSignalFiltered((v) => !v)}
            data-testid="trading-signal-filter-btn"
          >
            <Filter size={14} />{' '}
            {signalFiltered ? `Showing ${totalFires} cases where signal fired ✓` : `Filter to ${totalFires} cases where signal fired`}
          </button>

          <div className="row-wrap">
            <span style={{ fontSize: 13.5 }}>Updated P(Thesis Right | Signal):</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="%"
              value={signalEstimate}
              onChange={(e) => setSignalEstimate(e.target.value)}
              style={{ width: 80 }}
              className="mono"
              data-testid="trading-signal-input"
            />
            <span className="mono">%</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCheckSignal}>
              Check
            </button>
          </div>
          {signalChecked && (
            <div className="callout callout-emerald" style={{ fontSize: 13 }}>
              Among the {totalFires} cases where the signal fired, {rightFires} are Thesis Right →{' '}
              <strong>
                {rightFires}/{totalFires} = {updatedThesisPct}%
              </strong>
              . Counting filtered cases is identical to filtering an opponent’s betting hands!
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
