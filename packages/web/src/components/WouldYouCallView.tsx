import React, { useEffect, useMemo, useState } from 'react';
import {
  INDEPENDENT_VS_DECK_EXERCISES,
  buildBreakEvenPriceExercise,
  buildResultingPairExercise,
  buildTenTileUpdatingExercise,
  evaluateFixedPotPrice,
  gradeDecisionProcess,
  simulateTwentyHands,
} from '@poker-zero/poker-engine';
import {
  Activity,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Eye,
  Filter,
  HelpCircle,
  RefreshCw,
  Scale,
  TrendingUp,
} from 'lucide-react';
import { reportStorageError } from '../storage';
import { api, PreOutcomeDecisionRecord, preOutcomeStore } from '../api';
import { PlayingCard } from './PlayingCard';

export type WouldYouCallTab = 'resulting' | 'pricing' | 'updating' | 'variance';

interface WouldYouCallViewProps {
  initialTab?: WouldYouCallTab;
  fourColor: boolean;
  speakCards: boolean;
  onBackToPoker?: () => void;
  onDataUpdated?: () => void;
}

const SESSION_STATE_KEY = 'poker_zero_wyc_mid_decision_v1';

export const WouldYouCallView: React.FC<WouldYouCallViewProps> = ({
  initialTab = 'pricing',
  fourColor,
  speakCards,
  onBackToPoker,
  onDataUpdated,
}) => {
  const [tab, setTab] = useState<WouldYouCallTab>(initialTab);
  React.useEffect(() => {
    api.updateResume({hasStarted:true, section:'drills', routeKey:'would_you_call',
      label: `Would you call? · ${tab.replaceAll('_', ' ')}`, stateJson:{tab}}).catch(() => {});
  }, [tab]);
  const [showMath, setShowMath] = useState(false);

  // ============================================================================
  // TAB 1: PRE-OUTCOME REVIEW + DUKE "RESULTING" PAIRED EXERCISE
  // ============================================================================
  const pair = useMemo(() => buildResultingPairExercise(), []);
  const [savedDecision, setSavedDecision] = useState<PreOutcomeDecisionRecord | null>(() => {
    try {
      const raw = window.localStorage.getItem(SESSION_STATE_KEY);
      return raw ? (JSON.parse(raw) as PreOutcomeDecisionRecord) : null;
    } catch {
      return null;
    }
  });
  const [estOutOf10, setEstOutOf10] = useState<number>(3);
  const [reasonTag, setReasonTag] = useState<string>('They could be bluffing');
  const [reassessAction, setReassessAction] = useState<'call' | 'fold' | null>(null);
  const [reassessEst, setReassessEst] = useState<number>(3);

  // Duke Resulting Pair ratings (rate Hand A [wins] and Hand B [loses] separately!)
  const [ratingA, setRatingA] = useState<'good' | 'bad' | null>(null);
  const [ratingB, setRatingB] = useState<'good' | 'bad' | null>(null);
  const [resultingAnswer, setResultingAnswer] = useState<string | null>(null);

  useEffect(() => {
    if (savedDecision) {
      try {
        window.localStorage.setItem(SESSION_STATE_KEY, JSON.stringify(savedDecision));
      } catch {
        reportStorageError();
      }
    }
  }, [savedDecision]);

  const handleRecordPreOutcome = (act: 'call' | 'fold') => {
    const rec: PreOutcomeDecisionRecord = {
      id: `wyc-${Date.now()}`,
      handId: pair.id,
      createdAt: new Date().toISOString(),
      street: 'river',
      heroHoleCards: pair.heroHoleCards,
      board: pair.boardFive,
      potBeforeCall: pair.potBeforeCall,
      callCost: pair.callCost,
      opponentSummary: pair.opponentActionLine,
      originalEstimateOutOf10: estOutOf10,
      originalReason: reasonTag,
      originalAction: act,
      revisedAssessment: null,
      revealed: false,
      outcomeSummary: pair.versionB.outcomeSummary,
    };
    setSavedDecision(rec);
    setReassessAction(act);
    setReassessEst(estOutOf10);
    preOutcomeStore.save(rec);
    onDataUpdated?.();
  };

  const handleSaveRevisedAssessment = () => {
    if (!savedDecision || !reassessAction) return;
    const updated: PreOutcomeDecisionRecord = {
      ...savedDecision,
      revisedAssessment: {
        revisedAction: reassessAction,
        revisedEstimateOutOf10: reassessEst,
        revisedAt: new Date().toISOString(),
      },
    };
    setSavedDecision(updated);
    preOutcomeStore.update(updated.id, { revisedAssessment: updated.revisedAssessment });
    onDataUpdated?.();
  };

  const handleRevealSavedOutcome = () => {
    if (!savedDecision) return;
    const updated: PreOutcomeDecisionRecord = { ...savedDecision, revealed: true };
    setSavedDecision(updated);
    preOutcomeStore.update(updated.id, { revealed: true });
    onDataUpdated?.();
  };

  const handleResetPreOutcome = () => {
    setSavedDecision(null);
    window.localStorage.removeItem(SESSION_STATE_KEY);
  };

  const winProcessFb = useMemo(
    () =>
      gradeDecisionProcess({
        potBeforeCall: pair.potBeforeCall,
        callCost: pair.callCost,
        statedWinProb: pair.statedWinProb,
        userEstimateOutOf10: 3,
        action: 'call',
      }),
    [pair],
  );

  // ============================================================================
  // TAB 2: SKLANSKY BREAK-EVEN PRICE (80/20 vs 70/30 + Slider to 25 + $1 Debrief)
  // ============================================================================
  const priceEx = useMemo(() => buildBreakEvenPriceExercise(), []);
  const [priceStep, setPriceStep] = useState<0 | 1 | 2 | 3>(0); // 0=80/20, 1=70/30, 2=Find 25, 3=Trading debrief
  const [offerAChoice, setOfferAChoice] = useState<'call' | 'fold' | null>(null);
  const [offerBChoice, setOfferBChoice] = useState<'call' | 'fold' | null>(null);
  const [tappedStackIdx, setTappedStackIdx] = useState<number | null>(null);
  const [sliderCallCost, setSliderCallCost] = useState<number>(20);
  const [breakEvenCommitted, setBreakEvenCommitted] = useState<boolean>(false);
  const [tradingInput, setTradingInput] = useState<string>('');
  const [tradingChecked, setTradingChecked] = useState<boolean>(false);

  const sliderEval = useMemo(
    () => evaluateFixedPotPrice(sliderCallCost, priceEx.fixedFinalPot, priceEx.winProb),
    [sliderCallCost, priceEx],
  );

  // ============================================================================
  // TAB 3: 10-TILE OPPONENT ACTION UPDATER (5/10 -> 1/6 + Bluffy 4/9 Replay)
  // ============================================================================
  const [oppVariant, setOppVariant] = useState<'tight_opponent' | 'bluffy_opponent'>('tight_opponent');
  const oppEx = useMemo(() => buildTenTileUpdatingExercise(oppVariant), [oppVariant]);
  const [priorPick, setPriorPick] = useState<number | null>(null);
  const [filteredByBet, setFilteredByBet] = useState<boolean>(false);
  const [oppCallAction, setOppCallAction] = useState<'call' | 'fold' | null>(null);
  const [userAssumedEstOutOf10, setUserAssumedEstOutOf10] = useState<number>(2);

  useEffect(() => {
    setPriorPick(null);
    setFilteredByBet(false);
    setOppCallAction(null);
    setUserAssumedEstOutOf10(oppVariant === 'tight_opponent' ? 2 : 4);
  }, [oppVariant]);

  const oppProcessFb = useMemo(() => {
    if (!oppCallAction) return null;
    return gradeDecisionProcess({
      potBeforeCall: oppEx.potBeforeCall,
      callCost: oppEx.callCost,
      statedWinProb: oppEx.bettingYouBeat / oppEx.bettingTotal,
      userEstimateOutOf10: userAssumedEstOutOf10,
      action: oppCallAction,
    });
  }, [oppCallAction, oppEx, userAssumedEstOutOf10]);

  // ============================================================================
  // TAB 4: DEAL THIS SPOT 20 TIMES (SVG Chart + Gambler's Fallacy vs Deck Removal)
  // ============================================================================
  const [simSeedNum, setSimSeedNum] = useState<number>(1);
  const run20 = useMemo(() => simulateTwentyHands(`run-${simSeedNum}`, 80, 20, 0.25), [simSeedNum]);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);
  const [indepChoice, setIndepChoice] = useState<Record<string, string>>({});

  // Compact mobile SVG chart geometry
  const chartGeom = useMemo(() => {
    const W = 320;
    const H = 150;
    const padL = 34;
    const padR = 12;
    const padT = 14;
    const padB = 22;
    const vals = [
      0,
      ...run20.points.map((p) => p.cumulativeActual),
      ...run20.points.map((p) => p.cumulativeExpected),
    ];
    const minY = Math.min(-60, ...vals);
    const maxY = Math.max(110, ...vals);
    const xOf = (i: number) => padL + (i / 20) * (W - padL - padR);
    const yOf = (v: number) => padT + ((maxY - v) / (maxY - minY || 1)) * (H - padT - padB);

    const actualPts = [`${xOf(0)},${yOf(0)}`, ...run20.points.map((p) => `${xOf(p.handIndex)},${yOf(p.cumulativeActual)}`)].join(' ');
    const expPts = [`${xOf(0)},${yOf(0)}`, ...run20.points.map((p) => `${xOf(p.handIndex)},${yOf(p.cumulativeExpected)}`)].join(' ');
    return { W, H, xOf, yOf, actualPts, expPts, zeroY: yOf(0) };
  }, [run20]);

  return (
    <div className="stack-md" style={{ maxWidth: 820, margin: '0 auto' }} data-testid="would-you-call-view">
      {/* Compact Header + 4 Module Pills */}
      <div className="panel-subtle stack-sm" style={{ padding: '10px 12px' }}>
        <div className="row-between">
          <div>
            <span className="badge badge-gold">Would You Call? · 3-Min Decision Studio</span>
            <h2 style={{ fontSize: 19, marginTop: 3 }}>Thinking in Bets & Getting the Best of It</h2>
          </div>
          {onBackToPoker && (
            <button type="button" className="btn btn-sm" onClick={onBackToPoker}>
              Back to Poker
            </button>
          )}
        </div>
        <div className="wyc-tab-row">
          {(
            [
              { id: 'pricing', label: '1. Find the Price', icon: <Calculator size={13} /> },
              { id: 'updating', label: '2. Opponent’s Bet', icon: <Filter size={13} /> },
              { id: 'resulting', label: '3. Before Outcome', icon: <Scale size={13} /> },
              { id: 'variance', label: '4. Deal 20 Times', icon: <Activity size={13} /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn btn-sm touch-target ${tab === t.id ? 'btn-primary' : ''}`}
              onClick={() => {
                setTab(t.id);
                setShowMath(false);
              }}
              data-testid={`wyc-tab-${t.id}`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1 (DEFAULT): SKLANSKY BREAK-EVEN PRICE & TAPPABLE 4-STACK CHIPS */}
      {/* ==================================================================== */}
      {tab === 'pricing' && (
        <div className="panel stack-md" data-testid="wyc-pricing-panel">
          {/* Keep relevant cards, pot & price visible */}
          <div className="felt-table-outer">
            <div className="felt-table-inner" style={{ minHeight: 170, gap: 8 }}>
              <div className="row-between" style={{ position: 'relative', zIndex: 2 }}>
                <span className="badge badge-blue">River (All 5 Shared Cards Out)</span>
                <span className="badge badge-gold mono">Win rate: 1 in 4 (25%)</span>
              </div>
              <div className="board-five-row" style={{ position: 'relative', zIndex: 2 }}>
                {priceEx.boardFive.map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} speakOnTap={speakCards} />
                ))}
              </div>
              <div className="row-between" style={{ position: 'relative', zIndex: 2 }}>
                <div className="card-row" style={{ gap: 6 }}>
                  {priceEx.heroHoleCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
                  ))}
                </div>
                <div className="pot-pill-compact">
                  <span className="pot-chip-dot" />
                  <span>
                    Middle:{' '}
                    <strong className="mono">
                      {priceStep === 0
                        ? priceEx.offerA.potInMiddle
                        : priceStep === 1
                          ? priceEx.offerB.potInMiddle
                          : sliderEval.potInMiddle}
                    </strong>{' '}
                    · Call:{' '}
                    <strong className="mono">
                      {priceStep === 0
                        ? priceEx.offerA.callCost
                        : priceStep === 1
                          ? priceEx.offerB.callCost
                          : sliderEval.callCost}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{priceEx.riverRulesNote}</div>

          {/* Step 0: Offer A (80 in middle, 20 to call -> +5 EV) */}
          {priceStep === 0 && (
            <div className="stack-md">
              <strong style={{ fontSize: 16 }}>
                Offer 1: There are 80 chips in the middle (including their bet). Calling costs 20. You win 1 time in 4. Call or Fold?
              </strong>

              <div className="mobile-action-pair">
                <button
                  type="button"
                  className={`action-btn fold touch-target-lg ${offerAChoice === 'fold' ? 'selected-ring' : ''}`}
                  onClick={() => setOfferAChoice('fold')}
                  data-testid="price-offerA-fold"
                >
                  <span className="action-btn-title">Fold</span>
                  <span className="action-btn-sub">0 chips</span>
                </button>
                <button
                  type="button"
                  className={`action-btn check-call touch-target-lg ${offerAChoice === 'call' ? 'selected-ring' : ''}`}
                  onClick={() => setOfferAChoice('call')}
                  data-testid="price-offerA-call"
                >
                  <span className="action-btn-title">Call 20</span>
                  <span className="action-btn-sub">Win +80 / Lose −20</span>
                </button>
              </div>

              {offerAChoice && (
                <div className="stack-md" data-testid="price-offerA-reveal">
                  <div className={`callout ${offerAChoice === 'call' ? 'callout-emerald' : 'callout-gold'} stack-sm`}>
                    <strong>
                      {offerAChoice === 'call'
                        ? 'Great call — you lose 3 out of 4 times and STILL come out ahead!'
                        : 'Notice the price: even though you lose 3 times in 4, calling gains +5 chips on average!'}
                    </strong>
                    <div style={{ fontSize: 13.5 }}>{priceEx.offerA.summary}</div>
                  </div>

                  {/* 4 Tappable Chip-Stack Outcomes */}
                  <div className="stack-sm">
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Tap any of the 4 illustrative hands (shows the average — 4 real hands can finish in any mix!):
                    </span>
                    <div className="chip-stacks-4">
                      {priceEx.offerA.fourHandOutcomes.map((o, idx) => (
                        <button
                          key={o.handNumber}
                          type="button"
                          className={`chip-stack-tile ${o.result} ${tappedStackIdx === idx ? 'active' : ''}`}
                          onClick={() => setTappedStackIdx(idx)}
                        >
                          <span className="mono" style={{ fontSize: 11 }}>Hand {o.handNumber}</span>
                          <strong className="mono" style={{ fontSize: 15 }}>{o.label}</strong>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary touch-target-lg"
                    onClick={() => {
                      setPriceStep(1);
                      setTappedStackIdx(null);
                    }}
                    data-testid="price-to-offerB"
                  >
                    Next: Same 1-in-4 Odds, New Price (70 / 30) <ArrowRight size={17} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 1: Offer B (70 in middle, 30 to call -> -5 EV) */}
          {priceStep === 1 && (
            <div className="stack-md">
              <strong style={{ fontSize: 16 }}>
                Offer 2: Still 100 total final pot and 1-in-4 to win — now 70 chips are in the middle and calling costs 30. Call or Fold?
              </strong>

              <div className="mobile-action-pair">
                <button
                  type="button"
                  className="action-btn fold touch-target-lg"
                  onClick={() => setOfferBChoice('fold')}
                  data-testid="price-offerB-fold"
                >
                  <span className="action-btn-title">Fold</span>
                  <span className="action-btn-sub">0 chips</span>
                </button>
                <button
                  type="button"
                  className="action-btn check-call touch-target-lg"
                  onClick={() => setOfferBChoice('call')}
                  data-testid="price-offerB-call"
                >
                  <span className="action-btn-title">Call 30</span>
                  <span className="action-btn-sub">Win +70 / Lose −30</span>
                </button>
              </div>

              {offerBChoice && (
                <div className="stack-md" data-testid="price-offerB-reveal">
                  <div className={`callout ${offerBChoice === 'fold' ? 'callout-emerald' : 'callout-gold'} stack-sm`}>
                    <strong>{offerBChoice === 'fold' ? 'Disciplined fold!' : 'Too expensive at 30 chips!'}</strong>
                    <div style={{ fontSize: 13.5 }}>{priceEx.offerB.summary}</div>
                  </div>
                  <div className="chip-stacks-4">
                    {priceEx.offerB.fourHandOutcomes.map((o) => (
                      <div key={o.handNumber} className={`chip-stack-tile ${o.result}`}>
                        <span className="mono" style={{ fontSize: 11 }}>Hand {o.handNumber}</span>
                        <strong className="mono" style={{ fontSize: 15 }}>{o.label}</strong>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary touch-target-lg"
                    onClick={() => setPriceStep(2)}
                    data-testid="price-to-breakeven-finder"
                  >
                    Now YOU find the exact break-even price →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Interactive Break-Even Price Finder (Fixed 100 Pot -> 25 Chips!) */}
          {priceStep === 2 && (
            <div className="stack-md" data-testid="breakeven-finder-step">
              <strong style={{ fontSize: 16 }}>
                Final pot stays 100 chips. You still win 1 time in 4. Slide the call cost to find the exact price where Call and Fold have equal value:
              </strong>

              <div className="panel-subtle stack-sm">
                <div className="row-between mono" style={{ fontSize: 14 }}>
                  <span>In middle: <strong>{sliderEval.potInMiddle}</strong></span>
                  <span>Call cost: <strong style={{ color: 'var(--accent-gold)' }}>{sliderEval.callCost}</strong></span>
                  <span>Final pot: <strong>100</strong></span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={sliderCallCost}
                  onChange={(e) => {
                    setSliderCallCost(Number(e.target.value));
                    setBreakEvenCommitted(false);
                  }}
                  aria-label="Adjust call cost"
                  data-testid="breakeven-slider"
                />
                <div className="row-between">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSliderCallCost((v) => Math.max(5, v - 1));
                      setBreakEvenCommitted(false);
                    }}
                  >
                    −1 chip
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSliderCallCost((v) => Math.min(50, v + 1));
                      setBreakEvenCommitted(false);
                    }}
                  >
                    +1 chip
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg touch-target-lg"
                onClick={() => setBreakEvenCommitted(true)}
                data-testid="breakeven-commit-btn"
              >
                Lock In {sliderCallCost} Chips as Break-Even
              </button>

              {breakEvenCommitted && (
                <div
                  className={`callout ${sliderEval.isBreakEven ? 'callout-emerald' : 'callout-gold'} stack-sm`}
                  data-testid="breakeven-result"
                >
                  <strong>
                    {sliderEval.isBreakEven
                      ? 'Exact! 25 chips is the break-even price (Expected Value = 0).'
                      : `At ${sliderCallCost} chips, EV is ${sliderEval.evOfCall >= 0 ? '+' : ''}${sliderEval.evOfCall} chips. Exact break-even is 25 chips (75 in middle, 25 to call).`}
                  </strong>
                  <div style={{ fontSize: 13.5 }}>
                    This threshold is called your <strong>break-even price</strong>, and the average gain/loss per call is your{' '}
                    <strong>expected value (EV)</strong>. Notice: at 20 chips you lose 75% of hands yet make +5 EV — losing most hands can still be a winning bet!
                  </div>

                  <div className="row-wrap" style={{ gap: 8 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setShowMath((v) => !v)}>
                      {showMath ? 'Hide the math' : 'Show the math'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      onClick={() => setPriceStep(3)}
                      data-testid="to-trading-debrief-btn"
                    >
                      <TrendingUp size={14} /> Optional 1-Q Trading Debrief →
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setTab('variance')}
                    >
                      Deal this spot 20 times →
                    </button>
                  </div>

                  {showMath && (
                    <div className="panel-subtle mono" style={{ fontSize: 12.5 }}>
                      EV = (0.25 × 75) − (0.75 × 25) = +18.75 − 18.75 = 0 chips
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 3: Optional 1-Question Trading Debrief ($1 binary contract @ 25%) */}
          {priceStep === 3 && (
            <div className="stack-md" data-testid="wyc-trading-debrief">
              <span className="badge badge-blue" style={{ width: 'fit-content' }}>
                Optional Trading Debrief (1 Question)
              </span>
              <strong style={{ fontSize: 16 }}>{priceEx.tradingDebrief.prompt}</strong>
              <div className="row-wrap">
                <span className="mono">$0.</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="25"
                  value={tradingInput}
                  onChange={(e) => setTradingInput(e.target.value)}
                  className="mono"
                  style={{ width: 90 }}
                  data-testid="trading-price-input"
                />
                <button
                  type="button"
                  className="btn btn-primary touch-target"
                  onClick={() => setTradingChecked(true)}
                  data-testid="trading-price-submit"
                >
                  Check
                </button>
              </div>
              {tradingChecked && (
                <div className="callout callout-emerald stack-sm" data-testid="trading-debrief-feedback">
                  <strong>
                    {Number(tradingInput.replace(/[^0-9.]/g, '')) === 25 ||
                    Number(tradingInput.replace(/[^0-9.]/g, '')) === 0.25
                      ? 'Exact — $0.25!'
                      : 'Indifferent price is $0.25!'}
                  </strong>
                  <div style={{ fontSize: 13.5 }}>{priceEx.tradingDebrief.explanation}</div>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-primary touch-target" onClick={() => setTab('updating')}>
                      Back to Poker: Read Opponent’s Bet →
                    </button>
                    {onBackToPoker && (
                      <button type="button" className="btn touch-target" onClick={onBackToPoker}>
                        Return to Table
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: 10-TILE OPPONENT ACTION UPDATER (5/10 -> 1/6, + BLUFFY 4/9)   */}
      {/* ==================================================================== */}
      {tab === 'updating' && (
        <div className="panel stack-md" data-testid="wyc-updating-panel">
          <div className="row-between">
            <strong style={{ fontSize: 17 }}>{oppEx.title}</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setOppVariant((v) => (v === 'tight_opponent' ? 'bluffy_opponent' : 'tight_opponent'))
              }
              data-testid="wyc-switch-opponent-btn"
            >
              <RefreshCw size={13} />{' '}
              {oppVariant === 'tight_opponent' ? 'Replay vs. Bluffy Opponent' : 'Back to Tight Opponent'}
            </button>
          </div>

          <div className="callout callout-blue" style={{ fontSize: 13 }}>
            <strong>Stated Model Assumption:</strong> {oppEx.assumptionNote}
          </div>

          {/* Visible Cards + Pot/Price */}
          <div className="row-between panel-subtle">
            <div className="card-row" style={{ gap: 5 }}>
              {oppEx.heroHoleCards.map((c) => (
                <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
              ))}
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>vs.</span>
              {oppEx.boardFive.map((c) => (
                <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
              ))}
            </div>
            <span className="badge badge-gold mono">Pot 75 · Call 25</span>
          </div>

          {/* 10 Equally Likely Possible Hand Tiles */}
          <div className="stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 14 }}>
                {filteredByBet
                  ? `Hands that bet: ${oppEx.bettingTotal} left (you beat ${oppEx.bettingYouBeat} of ${oppEx.bettingTotal} = ${oppEx.posteriorPct}%)`
                  : `10 equally likely hands (${oppEx.priorYouBeat} beat you · ${oppEx.priorYouBeat} you beat)`}
              </strong>
            </div>

            <div className="ten-tiles-grid" data-testid="ten-tiles-grid">
              {oppEx.tiles.map((tile) => {
                const dropped = filteredByBet && !tile.betsRiver;
                return (
                  <div
                    key={tile.id}
                    className={`opp-tile ${tile.category} ${dropped ? 'dropped' : ''}`}
                    data-dropped={dropped ? 'true' : 'false'}
                  >
                    <div className="row-between" style={{ gap: 4 }}>
                      <strong className="mono" style={{ fontSize: 12.5 }}>{tile.notation}</strong>
                      <span style={{ fontSize: 10, fontWeight: 700 }}>
                        {dropped ? 'Checks' : tile.category === 'you_beat' ? 'You beat' : 'Beats you'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{tile.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step A: Ask prior before opponent acts */}
          {!filteredByBet ? (
            <div className="stack-sm">
              <strong style={{ fontSize: 15 }}>Before {oppEx.opponentName} acts, how often are you ahead?</strong>
              <div className="row-wrap">
                {[3, 5, 7].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn touch-target ${priorPick === n ? 'btn-primary' : ''}`}
                    onClick={() => setPriorPick(n)}
                    data-testid={`prior-pick-${n}`}
                  >
                    {n} out of 10 ({n * 10}%)
                  </button>
                ))}
              </div>
              {priorPick !== null && (
                <div className="callout callout-gold stack-sm" style={{ fontSize: 13.5 }}>
                  <strong>{priorPick === 5 ? 'Right — 5 out of 10 (50%)!' : 'Count the green tiles: 5 out of 10 (50%)!'}</strong>
                  <div>Now {oppEx.opponentName} bets 25 into a 50 pot (75 in the middle, 25 to call).</div>
                  <button
                    type="button"
                    className="btn btn-primary touch-target-lg"
                    onClick={() => setFilteredByBet(true)}
                    data-testid="which-hands-bet-btn"
                  >
                    <Filter size={16} /> Which hands would do that?
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Step B: After filtering — decide Call vs Fold at 75 pot / 25 call (25% break-even) */
            <div className="stack-md" data-testid="updating-decision-step">
              <div className="callout callout-emerald" style={{ fontSize: 14 }}>
                <strong>
                  {10 - oppEx.bettingTotal} checking hands dropped away!
                </strong>{' '}
                Only <strong>{oppEx.bettingTotal}</strong> betting hands remain, and you beat{' '}
                <strong>
                  {oppEx.bettingYouBeat} of {oppEx.bettingTotal} ({oppEx.posteriorPct}%)
                </strong>
                . Calling 25 into 75 needs 25% to break even.
              </div>

              <div className="panel-subtle stack-sm">
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Your own personal estimate out of 10 (optional — lets us spot assumption disagreements):
                </span>
                <div className="row-wrap" style={{ gap: 5 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`btn btn-sm ${userAssumedEstOutOf10 === n ? 'btn-primary' : ''}`}
                      onClick={() => setUserAssumedEstOutOf10(n)}
                    >
                      {n}/10 ({n * 10}%)
                    </button>
                  ))}
                </div>
              </div>

              <div className="mobile-action-pair">
                <button
                  type="button"
                  className="action-btn fold touch-target-lg"
                  onClick={() => setOppCallAction('fold')}
                  data-testid="updating-fold-btn"
                >
                  <span className="action-btn-title">Fold</span>
                  <span className="action-btn-sub">0 chips</span>
                </button>
                <button
                  type="button"
                  className="action-btn check-call touch-target-lg"
                  onClick={() => setOppCallAction('call')}
                  data-testid="updating-call-btn"
                >
                  <span className="action-btn-title">Call 25</span>
                  <span className="action-btn-sub">Final pot 100</span>
                </button>
              </div>

              {oppProcessFb && (
                <div className="callout callout-gold stack-sm" data-testid="updating-feedback">
                  <strong>{oppProcessFb.headline}</strong>
                  <div style={{ fontSize: 13.5 }}>{oppProcessFb.explanation}</div>
                  {oppProcessFb.assumptionDisagreement && (
                    <div className="callout callout-blue" style={{ fontSize: 13 }}>
                      <strong>Assumption check:</strong> {oppProcessFb.assumptionDisagreement}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary touch-target"
                    onClick={() =>
                      setOppVariant((v) => (v === 'tight_opponent' ? 'bluffy_opponent' : 'tight_opponent'))
                    }
                    data-testid="updating-replay-bluffy-btn"
                  >
                    <RefreshCw size={15} />{' '}
                    {oppVariant === 'tight_opponent'
                      ? 'Replay Same Board vs. Bluffy Opponent →'
                      : 'Back to Tight Opponent'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: PRE-OUTCOME REVIEW (HIDDEN RESULT) + DUKE "RESULTING" PAIR    */}
      {/* ==================================================================== */}
      {tab === 'resulting' && (
        <div className="stack-md" data-testid="wyc-resulting-panel">
          {/* Part A: Record Pre-Outcome Estimate & Reassess With Result Hidden (survives reload!) */}
          <div className="panel stack-md">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>1. Decide Before Knowing How It Ended</strong>
              {savedDecision && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetPreOutcome}>
                  Reset spot
                </button>
              )}
            </div>

            <div className="panel-subtle stack-sm">
              <div className="row-between">
                <div className="card-row" style={{ gap: 5 }}>
                  {pair.heroHoleCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
                  ))}
                  {pair.boardFive.map((c) => (
                    <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                  ))}
                </div>
                <span className="badge badge-gold mono">Pot 80 · Call 20</span>
              </div>
              <div style={{ fontSize: 13.5 }}>{pair.opponentActionLine}</div>
            </div>

            {!savedDecision ? (
              <div className="stack-md">
                <strong style={{ fontSize: 15 }}>Out of 10 hands like this, how often do you think you win?</strong>
                <div className="belief-ten-grid">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`btn touch-target mono ${estOutOf10 === n ? 'btn-primary' : ''}`}
                      onClick={() => setEstOutOf10(n)}
                      data-testid={`wyc-est-${n}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {['They could be bluffing', 'Top pair is strong enough', 'Pot price (20 to win 80) is good'].map(
                    (r) => (
                      <button
                        key={r}
                        type="button"
                        className={`btn btn-sm ${reasonTag === r ? 'btn-emerald' : ''}`}
                        onClick={() => setReasonTag(r)}
                      >
                        {r}
                      </button>
                    ),
                  )}
                </div>
                <div className="mobile-action-pair">
                  <button
                    type="button"
                    className="action-btn fold touch-target-lg"
                    onClick={() => handleRecordPreOutcome('fold')}
                    data-testid="wyc-preoutcome-fold"
                  >
                    <span className="action-btn-title">Fold</span>
                    <span className="action-btn-sub">Save belief & fold</span>
                  </button>
                  <button
                    type="button"
                    className="action-btn check-call touch-target-lg"
                    onClick={() => handleRecordPreOutcome('call')}
                    data-testid="wyc-preoutcome-call"
                  >
                    <span className="action-btn-title">Call 20</span>
                    <span className="action-btn-sub">Save belief & call</span>
                  </button>
                </div>
              </div>
            ) : !savedDecision.revealed ? (
              /* Outcome STILL HIDDEN even after reload/backgrounding! */
              <div className="stack-md" data-testid="wyc-hidden-outcome-review">
                <div className="callout callout-blue stack-sm">
                  <strong style={{ fontSize: 14.5 }}>Outcome Hidden · Revisit Before Revealing</strong>
                  <div style={{ fontSize: 13.5 }}>
                    Your original choice: <strong>{savedDecision.originalAction.toUpperCase()}</strong> with{' '}
                    <strong>{savedDecision.originalEstimateOutOf10}/10</strong> ({savedDecision.originalReason}).
                  </div>
                  <div style={{ fontSize: 13.5 }}>
                    <strong>Would you make the same call?</strong> You can record a revised view below (both are preserved).
                  </div>
                </div>

                <div className="row-wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className={`btn touch-target ${reassessAction === 'call' ? 'btn-emerald' : ''}`}
                    onClick={() => setReassessAction('call')}
                  >
                    Still Call
                  </button>
                  <button
                    type="button"
                    className={`btn touch-target ${reassessAction === 'fold' ? 'btn-danger' : ''}`}
                    onClick={() => setReassessAction('fold')}
                  >
                    Change to Fold
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleSaveRevisedAssessment}
                    data-testid="wyc-save-revision-btn"
                  >
                    Save Revised View
                  </button>
                </div>

                {/* Physically separate Reveal Result button! */}
                <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg touch-target-lg"
                    onClick={handleRevealSavedOutcome}
                    data-testid="wyc-reveal-result-btn"
                    style={{ width: '100%' }}
                  >
                    <Eye size={18} /> Reveal Result
                  </button>
                </div>
              </div>
            ) : (
              <div className="callout callout-gold stack-sm" data-testid="wyc-revealed-result">
                <strong>Result: {savedDecision.outcomeSummary}</strong>
                <div style={{ fontSize: 13.5 }}>
                  Original view: <strong>{savedDecision.originalAction.toUpperCase()}</strong> ({savedDecision.originalEstimateOutOf10}/10)
                  {savedDecision.revisedAssessment && (
                    <>
                      {' · '}Revised view: <strong>{savedDecision.revisedAssessment.revisedAction.toUpperCase()}</strong> (
                      {savedDecision.revisedAssessment.revisedEstimateOutOf10}/10)
                    </>
                  )}
                </div>
                <div style={{ fontSize: 13.5 }}>{winProcessFb.headline}</div>
              </div>
            )}
          </div>

          {/* Part B: Paired "Resulting" Exercise (Identical Decision -> 1 Wins, 1 Loses!) */}
          <div className="panel stack-md" data-testid="duke-resulting-pair">
            <strong style={{ fontSize: 17 }}>2. Rate Two Versions of the Exact Same Call</strong>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{pair.sharedInformationNote}</div>

            <div className="grid-2">
              <div className="panel-subtle stack-sm">
                <span className="badge badge-emerald">Hand A · Won +80</span>
                <div style={{ fontSize: 13.5 }}>{pair.versionA.outcomeSummary}</div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm touch-target ${ratingA === 'good' ? 'btn-emerald' : ''}`}
                    onClick={() => setRatingA('good')}
                    data-testid="rate-handA-good"
                  >
                    Good decision
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm touch-target ${ratingA === 'bad' ? 'btn-danger' : ''}`}
                    onClick={() => setRatingA('bad')}
                    data-testid="rate-handA-bad"
                  >
                    Bad decision
                  </button>
                </div>
              </div>

              <div className="panel-subtle stack-sm">
                <span className="badge badge-coral">Hand B · Lost −20</span>
                <div style={{ fontSize: 13.5 }}>{pair.versionB.outcomeSummary}</div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm touch-target ${ratingB === 'good' ? 'btn-emerald' : ''}`}
                    onClick={() => setRatingB('good')}
                    data-testid="rate-handB-good"
                  >
                    Good decision
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm touch-target ${ratingB === 'bad' ? 'btn-danger' : ''}`}
                    onClick={() => setRatingB('bad')}
                    data-testid="rate-handB-bad"
                  >
                    Bad decision
                  </button>
                </div>
              </div>
            </div>

            {ratingA && ratingB && (
              <div className="callout callout-gold stack-sm" data-testid="resulting-comparison-result">
                <div className="row-between">
                  <strong>Your ratings side by side: Hand A = {ratingA.toUpperCase()} · Hand B = {ratingB.toUpperCase()}</strong>
                </div>
                {ratingA !== ratingB ? (
                  <div className="stack-sm">
                    <strong style={{ color: 'var(--accent-gold)' }}>{pair.resultingQuestion}</strong>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${resultingAnswer === 'none' ? 'btn-primary' : ''}`}
                        onClick={() => setResultingAnswer('none')}
                        data-testid="resulting-answer-none"
                      >
                        None — the pre-call information was identical
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 13.5 }}>
                    <CheckCircle2 size={15} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    Consistent! Both calls had identical odds and price before the reveal.
                  </div>
                )}

                {(ratingA === ratingB || resultingAnswer) && (
                  <div className="callout callout-emerald stack-sm" style={{ fontSize: 13.5 }}>
                    <strong>Process Feedback (Identical for Both Hands):</strong> {winProcessFb.headline}{' '}
                    {winProcessFb.explanation}
                    <div>{pair.resultingDefinition}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: DEAL THIS SPOT 20 TIMES + GAMBLER'S FALLACY VS DECK DEPLETION */}
      {/* ==================================================================== */}
      {tab === 'variance' && (
        <div className="stack-md" data-testid="wyc-variance-panel">
          <div className="panel stack-md">
            <div className="row-between">
              <div>
                <strong style={{ fontSize: 17 }}>Deal This Spot 20 Times (80/20 @ 25%)</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Each call averages +5 chips EV (+100 over 20 hands) — watch real short-term luck bounce!
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm touch-target"
                onClick={() => {
                  setSimSeedNum((n) => n + 1);
                  setSelectedPointIdx(null);
                }}
                data-testid="deal-20-fresh-btn"
              >
                <RefreshCw size={14} /> Deal Fresh 20
              </button>
            </div>

            {/* Compact iPhone SVG Chip-Balance Chart (Two Clearly Labeled Series) */}
            <div className="panel-subtle stack-sm">
              <div className="row-between" style={{ fontSize: 12 }}>
                <span style={{ color: '#6ee7b7' }}>━ Actual run ({run20.endingActual >= 0 ? '+' : ''}{run20.endingActual})</span>
                <span style={{ color: 'var(--accent-gold)' }}>┄ Expected gain (+{run20.endingExpected})</span>
                <span className="mono">{run20.totalWins}/20 wins</span>
              </div>

              <svg
                viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                style={{ width: '100%', height: 'auto', display: 'block' }}
                role="img"
                aria-label={`20-hand chip balance chart: actual ${run20.endingActual} chips vs expected +${run20.endingExpected} chips`}
              >
                <line
                  x1={34}
                  x2={chartGeom.W - 12}
                  y1={chartGeom.zeroY}
                  y2={chartGeom.zeroY}
                  stroke="rgba(255,255,255,0.22)"
                  strokeDasharray="3 3"
                />
                <text x={4} y={chartGeom.zeroY + 4} fill="#8496a5" fontSize="10" fontFamily="monospace">
                  0
                </text>
                <polyline
                  fill="none"
                  stroke="#ebb244"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  points={chartGeom.expPts}
                />
                <polyline
                  fill="none"
                  stroke="#2cc58b"
                  strokeWidth="2.5"
                  points={chartGeom.actualPts}
                />
                {run20.points.map((pt, idx) => (
                  <circle
                    key={pt.handIndex}
                    cx={chartGeom.xOf(pt.handIndex)}
                    cy={chartGeom.yOf(pt.cumulativeActual)}
                    r={selectedPointIdx === idx ? 6 : 4}
                    fill={pt.won ? '#2cc58b' : '#e56353'}
                    stroke="#0f161c"
                    strokeWidth="1.5"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedPointIdx(idx)}
                  />
                ))}
              </svg>

              {selectedPointIdx !== null && run20.points[selectedPointIdx] && (
                <div className="callout callout-blue" style={{ fontSize: 13 }} data-testid="sim-point-detail">
                  <strong>Hand #{run20.points[selectedPointIdx].handIndex}:</strong>{' '}
                  {run20.points[selectedPointIdx].won ? 'Won +80 chips' : 'Lost −20 chips'} · Running total:{' '}
                  <strong className="mono">{run20.points[selectedPointIdx].cumulativeActual}</strong> (Expected:{' '}
                  <strong className="mono">+{run20.points[selectedPointIdx].cumulativeExpected}</strong>)
                </div>
              )}

              {run20.hasNotableLosingStreak && (
                <div className="callout callout-gold" style={{ fontSize: 13 }}>
                  <strong>Losing streak alert:</strong> You hit {run20.longestLosingStreak} losses in a row — completely normal for a +5 EV bet that wins 1 time in 4!
                </div>
              )}
            </div>
          </div>

          {/* Independent Deals (Gambler's Fallacy) vs. Single-Deck Card Removal */}
          <div className="panel stack-md">
            <strong style={{ fontSize: 16 }}>
              <HelpCircle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              When Do Earlier Cards Change the Odds?
            </strong>
            {INDEPENDENT_VS_DECK_EXERCISES.map((q) => {
              const picked = indepChoice[q.id];
              return (
                <div key={q.id} className="panel-subtle stack-sm">
                  <span className="badge badge-blue" style={{ width: 'fit-content' }}>{q.title}</span>
                  <div style={{ fontSize: 14 }}>{q.prompt}</div>
                  <div className="stack-sm">
                    {q.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`btn touch-target ${
                          picked === opt.id
                            ? opt.id === q.correctOptionId
                              ? 'btn-emerald'
                              : 'btn-danger'
                            : ''
                        }`}
                        style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                        onClick={() => setIndepChoice((p) => ({ ...p, [q.id]: opt.id }))}
                        data-testid={`indep-${q.id}-${opt.id}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {picked && (
                    <div
                      className={`callout ${picked === q.correctOptionId ? 'callout-emerald' : 'callout-gold'}`}
                      style={{ fontSize: 13 }}
                    >
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
