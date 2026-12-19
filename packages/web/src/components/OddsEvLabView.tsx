import React, { useMemo, useState } from 'react';
import {
  buildBetSizingEvScenarios,
  buildDrawProbabilityScenarios,
  buildPositionDecisionScenarios,
  calculateBluffBreakEvenFoldPct,
  calculateCallBreakEvenPct,
} from '@poker-zero/poker-engine';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Play,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api';
import { PlayingCard } from './PlayingCard';
import { OddsLabTab } from './PokerStudyGuideView';

interface OddsEvLabViewProps {
  initialTab?: OddsLabTab;
  fourColor: boolean;
  speakCards: boolean;
  onAttemptRecorded: () => void;
  onOpenStudyGuide: () => void;
  onGoToTable: () => void;
}

interface CallQuizSpot {
  id: string;
  potBeforeCall: number;
  callCost: number;
  winPct: number;
  label: string;
}

const CALL_EV_QUIZ_SPOTS: CallQuizSpot[] = [
  { id: 'cq1', potBeforeCall: 80, callCost: 20, winPct: 25, label: 'River call: 80 in pot (incl. opp bet), 20 to call, 25% win chance' },
  { id: 'cq2', potBeforeCall: 70, callCost: 30, winPct: 25, label: 'River call: 70 in pot (incl. opp bet), 30 to call, 25% win chance' },
  { id: 'cq3', potBeforeCall: 90, callCost: 30, winPct: 30, label: 'Half-pot bet: 90 in pot, 30 to call, 30% win chance' },
  { id: 'cq4', potBeforeCall: 60, callCost: 30, winPct: 28, label: 'Pot-sized bet: 60 in pot, 30 to call, 28% win chance' },
  { id: 'cq5', potBeforeCall: 100, callCost: 25, winPct: 22, label: 'Small river bet: 100 in pot, 25 to call, 22% win chance' },
];

export const OddsEvLabView: React.FC<OddsEvLabViewProps> = ({
  initialTab = 'draws',
  fourColor,
  speakCards,
  onAttemptRecorded,
  onOpenStudyGuide,
  onGoToTable,
}) => {
  const [tab, setTab] = useState<OddsLabTab>(initialTab);
  React.useEffect(() => {
    api.updateResume({hasStarted:true, section:'learn', routeKey:'odds',
      label: `Odds lab · ${tab.replaceAll('_', ' ')}`, stateJson:{tab}}).catch(() => {});
  }, [tab]);

  // Tab 1: Draw Hit Probabilities
  const drawScenarios = useMemo(() => buildDrawProbabilityScenarios(), []);
  const [drawIdx, setDrawIdx] = useState(0);
  const [outsGuess, setOutsGuess] = useState<number>(9);
  const [drawActionGuess, setDrawActionGuess] = useState<'call' | 'fold' | null>(null);
  const [drawRevealed, setDrawRevealed] = useState(false);
  const [sandboxOuts, setSandboxOuts] = useState(9);

  // Tab 2: Call EV Trainer + Interactive Calculator
  const [callQuizIdx, setCallQuizIdx] = useState(0);
  const [callQuizPick, setCallQuizPick] = useState<'call' | 'fold' | null>(null);
  const [calcPot, setCalcPot] = useState(80);
  const [calcCall, setCalcCall] = useState(20);
  const [calcWinPct, setCalcWinPct] = useState(25);

  // Tab 3: Bet-Sizing & Bluff Fold-Equity EV
  const betScenarios = useMemo(() => buildBetSizingEvScenarios(), []);
  const [betIdx, setBetIdx] = useState(0);
  const [betPickId, setBetPickId] = useState<string | null>(null);
  const [bluffPot, setBluffPot] = useState(100);
  const [bluffBet, setBluffBet] = useState(50);
  const [bluffFoldPct, setBluffFoldPct] = useState(40);

  // Tab 4: Position & Fold/Call/Raise
  const posScenarios = useMemo(() => buildPositionDecisionScenarios(), []);
  const [posIdx, setPosIdx] = useState(0);
  const [posPick, setPosPick] = useState<'fold' | 'call' | 'raise' | null>(null);

  const activeDraw = drawScenarios[drawIdx] ?? drawScenarios[0];
  const activeCallSpot = CALL_EV_QUIZ_SPOTS[callQuizIdx] ?? CALL_EV_QUIZ_SPOTS[0];
  const activeBet = betScenarios[betIdx] ?? betScenarios[0];
  const activePos = posScenarios[posIdx] ?? posScenarios[0];

  // Derived Call EV Quiz math
  const quizBe = calculateCallBreakEvenPct(activeCallSpot.callCost, activeCallSpot.potBeforeCall);
  const quizEv =
    Math.round(
      ((activeCallSpot.winPct / 100) * activeCallSpot.potBeforeCall -
        (1 - activeCallSpot.winPct / 100) * activeCallSpot.callCost) *
        10,
    ) / 10;
  const quizBest: 'call' | 'fold' = quizEv >= 0 ? 'call' : 'fold';

  // Derived Sandbox Call EV math
  const calcBe = calculateCallBreakEvenPct(calcCall, calcPot);
  const calcEv =
    Math.round(((calcWinPct / 100) * calcPot - (1 - calcWinPct / 100) * calcCall) * 10) / 10;

  // Derived Sandbox Bluff EV math
  const bluffBe = calculateBluffBreakEvenFoldPct(bluffBet, bluffPot);
  const bluffEv =
    Math.round(((bluffFoldPct / 100) * bluffPot - (1 - bluffFoldPct / 100) * bluffBet) * 10) / 10;

  // Sandbox Draw Hit %
  const sbFlopNext = Math.round((sandboxOuts / 47) * 1000) / 10;
  const sbTurnNext = Math.round((sandboxOuts / 46) * 1000) / 10;
  const sbFlopRiver =
    Math.round((1 - ((47 - sandboxOuts) / 47) * ((46 - sandboxOuts) / 46)) * 1000) / 10;

  const recordLabAttempt = (skillKey: string, category: string, isCorrect: boolean, mistakeTag?: string) => {
    api
      .recordAttempt({
        skillKey,
        source: 'drill',
        category,
        isCorrect,
        usedHint: false,
        mistakeTag: isCorrect ? null : mistakeTag ?? `${category}_error`,
      })
      .then(() => onAttemptRecorded())
      .catch(() => {});
  };

  const handleSubmitDraw = (action: 'call' | 'fold') => {
    setDrawActionGuess(action);
    setDrawRevealed(true);
    const outsExact = outsGuess === activeDraw.exactOuts;
    const actionCorrect = (action === 'call') === activeDraw.shouldCallDirectOdds;
    recordLabAttempt(
      'draw_hit_probability',
      'pot_odds',
      outsExact && actionCorrect,
      !outsExact ? 'draw_outs_counting_error' : 'pot_odds_price_error',
    );
  };

  const handlePickCallQuiz = (choice: 'call' | 'fold') => {
    setCallQuizPick(choice);
    recordLabAttempt(
      'call_ev_pricing',
      'pot_odds',
      choice === quizBest,
      'call_ev_mispricing',
    );
  };

  const handlePickBetOption = (optId: string) => {
    setBetPickId(optId);
    recordLabAttempt(
      'bet_sizing_ev',
      'common_decisions',
      optId === activeBet.bestOptionId,
      activeBet.mode === 'bluff_fold_equity' ? 'bluff_fold_equity_error' : 'value_sizing_error',
    );
  };

  const handlePickPositionAction = (choice: 'fold' | 'call' | 'raise') => {
    setPosPick(choice);
    recordLabAttempt(
      'position_fold_call_raise',
      'common_decisions',
      choice === activePos.recommendedAction,
      'position_decision_error',
    );
  };

  return (
    <div className="odds-lab-shell stack-md" data-testid="odds-ev-lab">
      {/* Header & 4-Tab Bar */}
      <div className="panel stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="section-eyebrow">Interactive Probability &amp; EV Lab</span>
            <h2 style={{ fontSize: 22, marginTop: 2 }}>Odds, Call EV, Bet Sizing &amp; Position</h2>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={onOpenStudyGuide}>
              <BookOpen size={14} /> Study Guide
            </button>
            <button type="button" className="btn btn-sm" onClick={onGoToTable}>
              <Play size={14} /> Live Table
            </button>
          </div>
        </div>

        <div className="lab-tab-strip" role="tablist" aria-label="Odds and EV practice modes">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'draws'}
            className={`lab-tab-btn ${tab === 'draws' ? 'active' : ''}`}
            onClick={() => setTab('draws')}
            data-testid="lab-tab-draws"
          >
            1. Draw Hit %
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'call_ev'}
            className={`lab-tab-btn ${tab === 'call_ev' ? 'active' : ''}`}
            onClick={() => setTab('call_ev')}
            data-testid="lab-tab-call-ev"
          >
            2. Call EV
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bet_ev'}
            className={`lab-tab-btn ${tab === 'bet_ev' ? 'active' : ''}`}
            onClick={() => setTab('bet_ev')}
            data-testid="lab-tab-bet-ev"
          >
            3. Bet &amp; Bluff EV
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'position_fcr'}
            className={`lab-tab-btn ${tab === 'position_fcr' ? 'active' : ''}`}
            onClick={() => setTab('position_fcr')}
            data-testid="lab-tab-position"
          >
            4. Position &amp; F/C/R
          </button>
        </div>
      </div>

      {/* TAB 1: DRAW HIT PROBABILITIES */}
      {tab === 'draws' && (
        <div className="stack-md" data-testid="lab-panel-draws">
          <div className="panel stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span className="section-eyebrow">
                  Spot {drawIdx + 1} of {drawScenarios.length} · {activeDraw.street.toUpperCase()}
                </span>
                <h3 style={{ fontSize: 19, marginTop: 2 }}>{activeDraw.title}</h3>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                {drawScenarios.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${idx === drawIdx ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setDrawIdx(idx);
                      setOutsGuess(8);
                      setDrawActionGuess(null);
                      setDrawRevealed(false);
                    }}
                  >
                    #{idx + 1}
                  </button>
                ))}
              </div>
            </div>

            {/* Cards on Felt Strip */}
            <div className="lab-felt-stage">
              <div className="lab-card-group">
                <span className="lab-card-caption">Board ({activeDraw.boardCards.length} cards)</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {activeDraw.boardCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                  ))}
                </div>
              </div>
              <div className="lab-card-group">
                <span className="lab-card-caption">Your Cards</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {activeDraw.holeCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                  ))}
                </div>
              </div>
            </div>

            {/* Pot Offer Banner */}
            <div className="lab-offer-strip">
              <div>
                <span className="lab-offer-label">Draw</span>
                <strong>{activeDraw.drawLabel}</strong>
              </div>
              <div>
                <span className="lab-offer-label">Pot (incl. opp bet)</span>
                <strong className="num">{activeDraw.potBeforeCall} chips</strong>
              </div>
              <div>
                <span className="lab-offer-label">Cost to Call</span>
                <strong className="num">{activeDraw.callCost} chips</strong>
              </div>
            </div>

            {/* Interactive Outs Estimate + Decision */}
            <div className="stack-sm">
              <div className="row-between">
                <label htmlFor="outs-slider" style={{ fontWeight: 600, fontSize: 14.5 }}>
                  Step 1 · How many clean outs improve your hand?
                </label>
                <strong className="num" style={{ fontSize: 18, color: 'var(--accent-gold)' }}>
                  {outsGuess} outs
                </strong>
              </div>
              <input
                id="outs-slider"
                type="range"
                min={2}
                max={18}
                step={1}
                value={outsGuess}
                disabled={drawRevealed}
                onChange={(e) => setOutsGuess(Number(e.target.value))}
                className="lab-slider"
                data-testid="draw-outs-slider"
              />
              <div className="row-wrap" style={{ gap: 6 }}>
                {[4, 6, 8, 9, 12, 15].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={drawRevealed}
                    className={`btn btn-sm ${outsGuess === n ? 'btn-primary' : ''}`}
                    onClick={() => setOutsGuess(n)}
                  >
                    {n} outs
                  </button>
                ))}
              </div>

              <div className="stack-xs" style={{ marginTop: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 14.5 }}>
                  Step 2 · On direct pot odds alone ({activeDraw.callCost} to win {activeDraw.potBeforeCall}), should you Call or Fold?
                </span>
                <div className="row-wrap" style={{ gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={drawRevealed}
                    onClick={() => handleSubmitDraw('call')}
                    data-testid="draw-submit-call"
                  >
                    Call {activeDraw.callCost}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={drawRevealed}
                    onClick={() => handleSubmitDraw('fold')}
                    data-testid="draw-submit-fold"
                  >
                    Fold
                  </button>
                </div>
              </div>
            </div>

            {drawRevealed && (
              <div
                className={`study-check-feedback ${
                  outsGuess === activeDraw.exactOuts &&
                  (drawActionGuess === 'call') === activeDraw.shouldCallDirectOdds
                    ? 'ok'
                    : 'warn'
                }`}
                data-testid="draw-reveal-box"
              >
                <div className="stack-xs">
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <strong>
                      Exact Outs: {activeDraw.exactOuts} (you guessed {outsGuess})
                    </strong>
                    <span>·</span>
                    <strong>
                      Direct Odds Verdict: {activeDraw.shouldCallDirectOdds ? 'CALL (+EV)' : 'FOLD (−EV)'}
                    </strong>
                  </div>
                  <div>{activeDraw.outDescription}</div>
                  <div className="lab-math-grid">
                    <div>
                      <span>Exact Next Card</span>
                      <strong className="num">
                        {activeDraw.exactOuts}/{activeDraw.unseenCards} = {activeDraw.exactNextCardPct}%
                      </strong>
                    </div>
                    <div>
                      <span>{activeDraw.street === 'flop' ? 'By River (2 cards)' : 'Rule of 2 Shortcut'}</span>
                      <strong className="num">
                        {activeDraw.street === 'flop'
                          ? `${activeDraw.exactByRiverPct}% (Rule of 4: ~${activeDraw.ruleOf2Or4Pct}%)`
                          : `~${activeDraw.ruleOf2Or4Pct}%`}
                      </strong>
                    </div>
                    <div>
                      <span>Pot Odds Needed</span>
                      <strong className="num">
                        {activeDraw.callCost} ÷ {activeDraw.potBeforeCall + activeDraw.callCost} ={' '}
                        {activeDraw.breakEvenCallPct}%
                      </strong>
                    </div>
                  </div>
                  <div style={{ marginTop: 4 }}>{activeDraw.coachingNote}</div>
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setDrawIdx((i) => (i + 1) % drawScenarios.length);
                        setOutsGuess(8);
                        setDrawActionGuess(null);
                        setDrawRevealed(false);
                      }}
                      data-testid="draw-next-spot"
                    >
                      Next Draw Spot <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Rule of 4 & 2 Sandbox */}
          <div className="panel stack-sm">
            <div className="row-between">
              <div>
                <span className="section-eyebrow">Quick Table Reference · Interactive</span>
                <h3 style={{ fontSize: 17 }}>Outs → Exact Hit Probability Explorer</h3>
              </div>
              <strong className="num" style={{ fontSize: 20, color: 'var(--accent-gold)' }}>
                {sandboxOuts} outs
              </strong>
            </div>
            <input
              type="range"
              min={1}
              max={18}
              value={sandboxOuts}
              onChange={(e) => setSandboxOuts(Number(e.target.value))}
              className="lab-slider"
              aria-label="Number of outs explorer"
            />
            <div className="lab-math-grid">
              <div>
                <span>Flop → Turn (1 card)</span>
                <strong className="num">{sbFlopNext}%</strong>
              </div>
              <div>
                <span>Turn → River (1 card)</span>
                <strong className="num">{sbTurnNext}% (Rule of 2: {sandboxOuts * 2}%)</strong>
              </div>
              <div>
                <span>Flop → River (All-in, 2 cards)</span>
                <strong className="num">{sbFlopRiver}% (Rule of 4: {Math.min(99, sandboxOuts * 4)}%)</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CALL EV TRAINER */}
      {tab === 'call_ev' && (
        <div className="stack-md" data-testid="lab-panel-call-ev">
          {/* Quick Decision Drill */}
          <div className="panel stack-sm">
            <div className="row-between">
              <div>
                <span className="section-eyebrow">
                  Spot {callQuizIdx + 1} of {CALL_EV_QUIZ_SPOTS.length} · Price Check
                </span>
                <h3 style={{ fontSize: 18 }}>Should You Pay This Price?</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setCallQuizIdx((i) => (i + 1) % CALL_EV_QUIZ_SPOTS.length);
                  setCallQuizPick(null);
                }}
              >
                <RefreshCw size={14} /> Next Spot
              </button>
            </div>

            <div className="lab-offer-strip">
              <div>
                <span className="lab-offer-label">Pot (incl. opp bet)</span>
                <strong className="num">{activeCallSpot.potBeforeCall} chips</strong>
              </div>
              <div>
                <span className="lab-offer-label">Cost to Call</span>
                <strong className="num">{activeCallSpot.callCost} chips</strong>
              </div>
              <div>
                <span className="lab-offer-label">Your Win Chance</span>
                <strong className="num">{activeCallSpot.winPct}%</strong>
              </div>
            </div>

            <div className="row-wrap" style={{ gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={callQuizPick !== null}
                onClick={() => handlePickCallQuiz('call')}
                data-testid="call-quiz-call"
              >
                Call {activeCallSpot.callCost} (+EV)
              </button>
              <button
                type="button"
                className="btn"
                disabled={callQuizPick !== null}
                onClick={() => handlePickCallQuiz('fold')}
                data-testid="call-quiz-fold"
              >
                Fold (0 EV)
              </button>
            </div>

            {callQuizPick && (
              <div
                className={`study-check-feedback ${callQuizPick === quizBest ? 'ok' : 'warn'}`}
                data-testid="call-quiz-feedback"
              >
                <strong>{callQuizPick === quizBest ? 'Correct!' : 'Check the price:'}</strong> Break-even equity ={' '}
                {activeCallSpot.callCost} ÷ ({activeCallSpot.potBeforeCall} + {activeCallSpot.callCost}) ={' '}
                <strong>{quizBe}%</strong>. Your Call EV = ({activeCallSpot.winPct}% × {activeCallSpot.potBeforeCall}) − (
                {100 - activeCallSpot.winPct}% × {activeCallSpot.callCost}) ={' '}
                <strong>{quizEv >= 0 ? `+${quizEv}` : quizEv} chips</strong> per call.
              </div>
            )}
          </div>

          {/* Interactive Call EV Sandbox */}
          <div className="panel stack-md">
            <div>
              <span className="section-eyebrow">Interactive Calculator · Slide Any Input</span>
              <h3 style={{ fontSize: 18 }}>Live Call EV &amp; Break-Even Simulator</h3>
            </div>

            <div className="stack-sm">
              <div className="row-between">
                <span style={{ fontSize: 14 }}>Pot Before Your Call (includes opponent’s bet)</span>
                <strong className="num">{calcPot} chips</strong>
              </div>
              <input
                type="range"
                min={20}
                max={300}
                step={10}
                value={calcPot}
                onChange={(e) => setCalcPot(Number(e.target.value))}
                className="lab-slider"
              />

              <div className="row-between">
                <span style={{ fontSize: 14 }}>Cost for You to Call</span>
                <strong className="num">{calcCall} chips</strong>
              </div>
              <input
                type="range"
                min={5}
                max={200}
                step={5}
                value={calcCall}
                onChange={(e) => setCalcCall(Number(e.target.value))}
                className="lab-slider"
              />

              <div className="row-between">
                <span style={{ fontSize: 14 }}>Your Estimated Win % (Equity)</span>
                <strong className="num">{calcWinPct}%</strong>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                step={1}
                value={calcWinPct}
                onChange={(e) => setCalcWinPct(Number(e.target.value))}
                className="lab-slider"
              />
            </div>

            <div className="lab-math-grid">
              <div>
                <span>Final Pot If You Call</span>
                <strong className="num">{calcPot + calcCall} chips</strong>
              </div>
              <div>
                <span>Break-Even Win %</span>
                <strong className="num">{calcBe}%</strong>
              </div>
              <div>
                <span>Call Expected Value</span>
                <strong className="num" style={{ color: calcEv >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {calcEv >= 0 ? `+${calcEv}` : calcEv} chips · {calcEv >= 0 ? 'CALL' : 'FOLD'}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BET-SIZING & BLUFF FOLD-EQUITY EV */}
      {tab === 'bet_ev' && (
        <div className="stack-md" data-testid="lab-panel-bet-ev">
          <div className="panel stack-md">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span className="section-eyebrow">
                  {activeBet.mode === 'value_sizing' ? 'Value Bet Sizing' : 'Bluff Fold Equity'} · Scenario{' '}
                  {betIdx + 1} of {betScenarios.length}
                </span>
                <h3 style={{ fontSize: 19, marginTop: 2 }}>{activeBet.title}</h3>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                {betScenarios.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${idx === betIdx ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setBetIdx(idx);
                      setBetPickId(null);
                    }}
                    data-testid={`bet-scenario-btn-${idx}`}
                  >
                    {s.mode === 'value_sizing' ? 'Value Sizing' : 'Bluff Fold %'}
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-felt-stage">
              <div className="lab-card-group">
                <span className="lab-card-caption">River Board · Pot {activeBet.potBeforeBet}</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {activeBet.boardCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                  ))}
                </div>
              </div>
              <div className="lab-card-group">
                <span className="lab-card-caption">Your Cards</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {activeBet.holeCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                  ))}
                </div>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{activeBet.prompt}</p>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              <strong>Model assumptions:</strong> {activeBet.assumptions}
            </div>

            <div className="stack-xs">
              {activeBet.options.map((opt) => {
                const isSelected = betPickId === opt.id;
                const isBest = betPickId !== null && opt.id === activeBet.bestOptionId;
                const isWrong = betPickId !== null && isSelected && !isBest;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`study-option-btn ${isSelected ? 'selected' : ''} ${
                      isBest ? 'correct' : ''
                    } ${isWrong ? 'wrong' : ''}`}
                    onClick={() => {
                      if (!betPickId) handlePickBetOption(opt.id);
                    }}
                    data-testid={`bet-opt-${opt.id}`}
                  >
                    <div className="row-between">
                      <strong>{opt.label}</strong>
                      {betPickId && (
                        <span className="num" style={{ fontWeight: 700 }}>
                          EV: {opt.ev >= 0 ? `+${opt.ev}` : opt.ev}
                        </span>
                      )}
                    </div>
                    {betPickId && (
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {opt.explanation}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Bluff Break-Even Calculator */}
          <div className="panel stack-sm">
            <div>
              <span className="section-eyebrow">Interactive Formula · B ÷ (P + B)</span>
              <h3 style={{ fontSize: 17 }}>Bluff Sizing &amp; Break-Even Fold % Simulator</h3>
            </div>
            <div className="stack-xs">
              <div className="row-between">
                <span style={{ fontSize: 14 }}>Pot Before Your Bet (P)</span>
                <strong className="num">{bluffPot} chips</strong>
              </div>
              <input
                type="range"
                min={20}
                max={300}
                step={10}
                value={bluffPot}
                onChange={(e) => setBluffPot(Number(e.target.value))}
                className="lab-slider"
              />
              <div className="row-between">
                <span style={{ fontSize: 14 }}>Your Bluff Bet Size (B)</span>
                <strong className="num">{bluffBet} chips ({Math.round((bluffBet / bluffPot) * 100)}% pot)</strong>
              </div>
              <input
                type="range"
                min={10}
                max={200}
                step={10}
                value={bluffBet}
                onChange={(e) => setBluffBet(Number(e.target.value))}
                className="lab-slider"
              />
              <div className="row-between">
                <span style={{ fontSize: 14 }}>How Often Opponent Folds</span>
                <strong className="num">{bluffFoldPct}%</strong>
              </div>
              <input
                type="range"
                min={5}
                max={90}
                step={5}
                value={bluffFoldPct}
                onChange={(e) => setBluffFoldPct(Number(e.target.value))}
                className="lab-slider"
              />
            </div>
            <div className="lab-math-grid">
              <div>
                <span>Break-Even Fold %</span>
                <strong className="num">{bluffBe}%</strong>
              </div>
              <div>
                <span>Bluff Expected Value</span>
                <strong className="num" style={{ color: bluffEv >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {bluffEv >= 0 ? `+${bluffEv}` : bluffEv} chips
                </strong>
              </div>
              <div>
                <span>Verdict</span>
                <strong>{bluffEv > 0 ? 'Profitable Bluff' : 'Check / Give Up'}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: POSITION & FOLD / CALL / RAISE */}
      {tab === 'position_fcr' && (
        <div className="panel stack-md" data-testid="lab-panel-position">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <span className="section-eyebrow">
                <Compass size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Spot {posIdx + 1} of {posScenarios.length} · {activePos.heroSeatLabel}
              </span>
              <h3 style={{ fontSize: 19, marginTop: 2 }}>{activePos.title}</h3>
            </div>
            <div className="row-wrap" style={{ gap: 6 }}>
              {posScenarios.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`btn btn-sm ${idx === posIdx ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setPosIdx(idx);
                    setPosPick(null);
                  }}
                  data-testid={`pos-scenario-btn-${idx}`}
                >
                  Spot #{idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className={`pos-role-banner role-${activePos.positionRole}`}>
            <strong>{activePos.heroSeatLabel}</strong> — {activePos.actingOrderSummary}
          </div>

          <div className="lab-felt-stage">
            {activePos.boardCards.length > 0 && (
              <div className="lab-card-group">
                <span className="lab-card-caption">Board</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {activePos.boardCards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                  ))}
                </div>
              </div>
            )}
            <div className="lab-card-group">
              <span className="lab-card-caption">Your Cards</span>
              <div className="row-wrap" style={{ gap: 6 }}>
                {activePos.holeCards.map((c) => (
                  <PlayingCard key={c.id} card={c} size="md" fourColor={fourColor} speakOnTap={speakCards} />
                ))}
              </div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{activePos.scenarioPrompt}</p>

          <div className="row-wrap" style={{ gap: 10 }}>
            {(['fold', 'call', 'raise'] as const).map((act) => (
              <button
                key={act}
                type="button"
                className={`btn ${act === 'raise' ? 'btn-primary' : ''}`}
                disabled={posPick !== null}
                onClick={() => handlePickPositionAction(act)}
                data-testid={`pos-act-${act}`}
              >
                {act === 'fold' ? 'Fold' : act === 'call' ? `Call ${activePos.callCost}` : 'Raise'}
              </button>
            ))}
          </div>

          {posPick && (
            <div
              className={`study-check-feedback ${posPick === activePos.recommendedAction ? 'ok' : 'warn'}`}
              data-testid="pos-feedback"
            >
              <div className="stack-xs">
                <div className="row-wrap" style={{ gap: 6 }}>
                  <CheckCircle2 size={16} />
                  <strong>
                    {posPick === activePos.recommendedAction
                      ? `Exactly right — ${activePos.recommendedAction.toUpperCase()}!`
                      : `Recommended: ${activePos.recommendedAction.toUpperCase()} (you chose ${posPick.toUpperCase()})`}
                  </strong>
                </div>
                <div className="four-step-coach-list">
                  <div>
                    <strong>1. Hand:</strong> {activePos.fourStepCoaching.step1Hand}
                  </div>
                  <div>
                    <strong>2. Position:</strong> {activePos.fourStepCoaching.step2Position}
                  </div>
                  <div>
                    <strong>3. Price:</strong> {activePos.fourStepCoaching.step3Price}
                  </div>
                  <div>
                    <strong>4. Verdict:</strong> {activePos.fourStepCoaching.step4Verdict}
                  </div>
                </div>
                <div style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setPosIdx((i) => (i + 1) % posScenarios.length);
                      setPosPick(null);
                    }}
                    data-testid="pos-next-spot"
                  >
                    Next Position Spot <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
