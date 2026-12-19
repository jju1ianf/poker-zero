import React, { useMemo, useState } from 'react';
import {
  POKER_STUDY_MODULES,
  PokerStudyLesson,
  PokerStudyModule,
} from '@poker-zero/poker-engine';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Play,
} from 'lucide-react';
import { LessonProgressRow, api } from '../api';

export type OddsLabTab = 'draws' | 'call_ev' | 'bet_ev' | 'position_fcr';

interface PokerStudyGuideViewProps {
  initialLessonId?: string;
  initialModuleId?: string;
  lessonProgress: LessonProgressRow[];
  onProgressSaved: (row: LessonProgressRow) => void;
  onOpenOddsLab: (tab: OddsLabTab) => void;
  onGoToTable: () => void;
}

interface SeatInfo {
  id: 'UTG' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
  name: string;
  preflopOrder: string;
  postflopOrder: string;
  tier: 'hard' | 'medium' | 'best';
  openRange: string;
  tip: string;
}

const SIX_MAX_SEATS: SeatInfo[] = [
  {
    id: 'UTG',
    name: 'Under the Gun',
    preflopOrder: '1st to act preflop',
    postflopOrder: '3rd after the flop',
    tier: 'hard',
    openRange: 'Tight (~15%): big pairs (77+), AK, AQ, AJs, KQs',
    tip: 'Five players still act behind you. Fold borderline hands like K-J offsuit or Q-T offsuit here.',
  },
  {
    id: 'HJ',
    name: 'Hijack',
    preflopOrder: '2nd to act preflop',
    postflopOrder: '4th after the flop',
    tier: 'medium',
    openRange: 'Solid (~20%): 66+, AT+, KQ, suited broadways',
    tip: 'One fewer player left than UTG, so you can add medium pocket pairs and strong suited connectors.',
  },
  {
    id: 'CO',
    name: 'Cutoff',
    preflopOrder: '3rd to act preflop',
    postflopOrder: '5th (2nd-to-last postflop)',
    tier: 'best',
    openRange: 'Wide (~28%): 55+, A8s+, KTo+, QJs, 87s+',
    tip: 'Only the Button sits behind you. Great seat to raise when UTG and HJ fold.',
  },
  {
    id: 'BTN',
    name: 'Dealer Button',
    preflopOrder: '4th to act preflop',
    postflopOrder: 'LAST on Flop, Turn & River',
    tier: 'best',
    openRange: 'Widest (~42%): most pairs, suited aces, broadways, suited connectors',
    tip: 'Best seat at the table. You see everyone else check or bet before every postflop decision.',
  },
  {
    id: 'SB',
    name: 'Small Blind',
    preflopOrder: '5th preflop (forced ½ BB)',
    postflopOrder: '1st on Flop, Turn & River (hardest!)',
    tier: 'hard',
    openRange: 'Selective — raise or fold; avoid calling with weak hands out of position',
    tip: 'Even though you already paid half a blind, acting FIRST on every postflop street is tough.',
  },
  {
    id: 'BB',
    name: 'Big Blind',
    preflopOrder: 'LAST preflop (forced 1 BB)',
    postflopOrder: '2nd after the flop',
    tier: 'medium',
    openRange: 'Defend wide vs. small late-position raises (already have 1 BB invested)',
    tip: 'You close preflop action with a discount, but remember you will usually act BEFORE the raiser postflop.',
  },
];

const PositionWheelDiagram: React.FC = () => {
  const [selectedSeat, setSelectedSeat] = useState<SeatInfo['id']>('BTN');
  const active = SIX_MAX_SEATS.find((s) => s.id === selectedSeat) ?? SIX_MAX_SEATS[3];

  return (
    <div className="study-visual-box stack-sm" data-testid="position-wheel-diagram">
      <div className="row-between">
        <span className="section-eyebrow">Interactive 6-Seat Table · Tap Any Seat</span>
        <span className="study-seat-pill">{active.id} · {active.name}</span>
      </div>

      <div className="position-oval-grid" role="group" aria-label="6-player poker seat positions">
        <div className="position-row-top">
          {(['UTG', 'HJ', 'CO'] as const).map((sid) => {
            const seat = SIX_MAX_SEATS.find((s) => s.id === sid)!;
            return (
              <button
                key={sid}
                type="button"
                className={`pos-node tier-${seat.tier} ${selectedSeat === sid ? 'selected' : ''}`}
                onClick={() => setSelectedSeat(sid)}
                data-testid={`pos-seat-${sid}`}
              >
                <span className="pos-node-code">{sid}</span>
                <span className="pos-node-sub">{seat.id === 'UTG' ? '1st Pre' : seat.id === 'HJ' ? '2nd Pre' : '3rd Pre'}</span>
              </button>
            );
          })}
        </div>

        <div className="position-felt-strip">
          <span>Clockwise Action →</span>
          <span className="position-felt-note">After the flop, start left of the button. Skip folds and all-ins.</span>
        </div>

        <div className="position-row-bottom">
          {(['BB', 'SB', 'BTN'] as const).map((sid) => {
            const seat = SIX_MAX_SEATS.find((s) => s.id === sid)!;
            return (
              <button
                key={sid}
                type="button"
                className={`pos-node tier-${seat.tier} ${selectedSeat === sid ? 'selected' : ''}`}
                onClick={() => setSelectedSeat(sid)}
                data-testid={`pos-seat-${sid}`}
              >
                <span className="pos-node-code">
                  {sid} {sid === 'BTN' ? '●D' : ''}
                </span>
                <span className="pos-node-sub">
                  {sid === 'BTN' ? 'Last Postflop' : sid === 'SB' ? '1st Postflop' : 'Last Preflop'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pos-detail-card stack-xs" data-testid="pos-seat-detail">
        <div className="row-wrap" style={{ gap: 8 }}>
          <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>
            {active.id} — {active.name}
          </strong>
          <span className="chip-pill">{active.preflopOrder}</span>
          <span className="chip-pill">{active.postflopOrder}</span>
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--accent-gold)' }}>Typical starting hands:</strong> {active.openRange}
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.5 }}>{active.tip}</div>
      </div>
    </div>
  );
};

const FourStepDecisionVisual: React.FC = () => (
  <div className="study-visual-box stack-sm" data-testid="decision-framework-visual">
    <span className="section-eyebrow">Your Repeatable 4-Step Turn Checklist</span>
    <div className="decision-ladder">
      <div className="decision-rung">
        <span className="decision-rung-num">1</span>
        <div>
          <strong>Hand &amp; Outs</strong>
          <p>Strong made hand, medium pair, draw (count outs × 2 or × 4), or air?</p>
        </div>
      </div>
      <div className="decision-rung">
        <span className="decision-rung-num">2</span>
        <div>
          <strong>Position &amp; Story</strong>
          <p>Do I act LAST (BTN/CO) or FIRST (SB/BB/UTG)? What hands match their bet?</p>
        </div>
      </div>
      <div className="decision-rung">
        <span className="decision-rung-num">3</span>
        <div>
          <strong>Check the Price (Pot Odds)</strong>
          <p>Break-even win % = Call ÷ (Pot Before Call + Call). Beat that price to call.</p>
        </div>
      </div>
      <div className="decision-rung">
        <span className="decision-rung-num">4</span>
        <div>
          <strong>Choose Fold · Call · Raise</strong>
          <p>Raise for VALUE or SEMI-BLUFF · Call with medium hands &amp; +EV draws · Fold the rest.</p>
        </div>
      </div>
    </div>
  </div>
);

interface StreetRoadmapSpec {
  id: 'preflop' | 'flop' | 'turn' | 'river';
  label: string;
  cardsSeen: string;
  coreQuestion: string;
  gameTheory: string;
  probabilities: string;
  fcrRule: string;
}

const STREET_ROADMAP: StreetRoadmapSpec[] = [
  {
    id: 'preflop',
    label: '1. Preflop',
    cardsSeen: '2 private cards · 0 board',
    coreQuestion: 'Is my 2-card starting tier strong enough for my seat position?',
    gameTheory: 'Position & Initiative — raising playable hands beats limping because you win blinds immediately OR take the betting lead into the flop.',
    probabilities: 'Skip draw math! Think starting-hand equity & domination (avoid playing weak offsuit hands like K-9o when 5 players still act behind you).',
    fcrRule: 'Raise strong hands & late-position opens · Call selectively in position or Big Blind · Fold weak hands early.',
  },
  {
    id: 'flop',
    label: '2. Flop',
    cardsSeen: '3 shared cards · 47 unseen',
    coreQuestion: 'Which bucket am I in (Strong Made / Medium / Draw / Miss) and is the board Dry or Wet?',
    gameTheory: 'Range Advantage, Value & Protection — bet strong hands on wet boards to deny free cards; check medium pairs for pot control.',
    probabilities: 'Count outs ONLY if drawing! Use Rule of 2 (Outs × 2) for next-card odds, or Rule of 4 (Outs × 4) ONLY when facing an all-in.',
    fcrRule: 'Bet/Raise Strong Made & strong Combo Draws · Check/Call Medium Pairs & +EV Draws · Fold misses facing bets.',
  },
  {
    id: 'turn',
    label: '3. Turn',
    cardsSeen: '4th shared card · 46 unseen',
    coreQuestion: 'Is my hand strong enough to play a big pot, or is it a bluff-catcher / draw?',
    gameTheory: 'Polarization · A big bet can mean a strong hand or a bluff. Think about which draws might bet here.',
    probabilities: 'Exact 1-card math peaks here! Hit % = Outs ÷ 46 (≈ Outs × 2). Compare directly against Pot Odds = Call ÷ (Pot + Call).',
    fcrRule: 'Bet big value & semi-bluffs · Call when draw % or bluff-catch equity beats pot odds · Fold weak draws paying too much.',
  },
  {
    id: 'river',
    label: '4. River',
    cardsSeen: '5th & final card · 0 cards to come',
    coreQuestion: 'Can worse hands call my bet (Value), or do I beat enough bluffs to call theirs?',
    gameTheory: 'No cards to come. Before raising, ask which worse hands would call or which better hands might fold.',
    probabilities: '0 outs left! Switch completely from draw odds to Range Equity: beat at least Call ÷ (Pot + Call) of their betting range to call, or get Bet ÷ (Pot + Bet) folds to bluff.',
    fcrRule: 'Value Bet strong hands (~50–75% pot) · Call medium bluff-catchers if price is right · Fold missed air facing bets.',
  },
];

const StreetRoadmapVisual: React.FC = () => {
  const [activeId, setActiveId] = useState<StreetRoadmapSpec['id']>('preflop');
  const active = STREET_ROADMAP.find((s) => s.id === activeId) ?? STREET_ROADMAP[0];

  return (
    <div className="study-visual-box stack-sm" data-testid="street-roadmap-visual">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span className="section-eyebrow">Interactive 4-Street Thinking Roadmap · Tap Any Street</span>
        <span className="study-seat-pill">{active.cardsSeen}</span>
      </div>

      <div className="street-roadmap-tabs" role="tablist" aria-label="Poker streets">
        {STREET_ROADMAP.map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={st.id === activeId}
            className={`pos-node ${st.id === activeId ? 'selected' : ''}`}
            onClick={() => setActiveId(st.id)}
            data-testid={`roadmap-street-${st.id}`}
          >
            <span className="pos-node-code">{st.label}</span>
          </button>
        ))}
      </div>

      <div className="pos-detail-card stack-xs" data-testid="roadmap-street-detail">
        <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>
          <strong style={{ color: 'var(--accent-gold)' }}>1. Core Question:</strong> {active.coreQuestion}
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--text-primary)' }}>2. Game Theory:</strong> {active.gameTheory}
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--accent-gold)' }}>3. Probabilities Here:</strong> {active.probabilities}
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--accent-emerald)', lineHeight: 1.5 }}>
          <strong>4. Fold / Call / Raise Plan:</strong> {active.fcrRule}
        </div>
      </div>
    </div>
  );
};

export const PokerStudyGuideView: React.FC<PokerStudyGuideViewProps> = ({
  initialLessonId,
  initialModuleId,
  lessonProgress,
  onProgressSaved,
  onOpenOddsLab,
  onGoToTable,
}) => {
  const initialIdx = initialModuleId
    ? Math.max(0, POKER_STUDY_MODULES.findIndex((m) => m.id === initialModuleId))
    : 0;
  const [moduleIndex, setModuleIndex] = useState(initialIdx);
  const [lessonIndex, setLessonIndex] = useState(() =>
    Math.max(0, POKER_STUDY_MODULES[initialIdx].lessons.findIndex(l => l.id === initialLessonId)));
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checkSubmitted, setCheckSubmitted] = useState(false);

  const completedIds = useMemo(
    () => new Set(lessonProgress.filter((l) => l.status === 'completed').map((l) => l.lessonId)),
    [lessonProgress],
  );

  const activeModule: PokerStudyModule = POKER_STUDY_MODULES[moduleIndex] ?? POKER_STUDY_MODULES[0];
  const activeLesson: PokerStudyLesson = activeModule.lessons[lessonIndex] ?? activeModule.lessons[0];

  React.useEffect(() => {
    api.updateResume({hasStarted:true, section:'learn', routeKey:'study_guide',
      label:activeLesson.title, stateJson:{moduleId:activeModule.id, lessonId:activeLesson.id}
    }).catch(() => {});
  }, [activeModule, activeLesson]);

  const selectLesson = (mIdx: number, lIdx: number) => {
    setModuleIndex(mIdx);
    setLessonIndex(lIdx);
    setSelectedOption(null);
    setCheckSubmitted(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitQuickCheck = async () => {
    if (!selectedOption) return;
    setCheckSubmitted(true);
    const isCorrect = selectedOption === activeLesson.quickCheck.correctOptionId;
    try {
      await api.recordAttempt({
        skillKey: `study_${activeModule.id}`,
        source: 'lesson',
        category: activeModule.id,
        isCorrect,
        usedHint: false,
        mistakeTag: isCorrect ? null : activeLesson.quickCheck.mistakeTag,
        detail: { lessonId: activeLesson.id, selectedOption },
      });
      const saved = await api.saveLessonProgress(activeLesson.id, {
        status: isCorrect ? 'completed' : 'in_progress',
        stepIndex: 1,
        checkpoint: { selectedOption, isCorrect },
        completedIndependently: isCorrect,
      });
      onProgressSaved(saved);
    } catch {
      // Offline/transient error should not block reading
    }
  };

  const handleNextLesson = () => {
    if (lessonIndex + 1 < activeModule.lessons.length) {
      selectLesson(moduleIndex, lessonIndex + 1);
    } else if (moduleIndex + 1 < POKER_STUDY_MODULES.length) {
      selectLesson(moduleIndex + 1, 0);
    }
  };

  const handlePrevLesson = () => {
    if (lessonIndex > 0) {
      selectLesson(moduleIndex, lessonIndex - 1);
    } else if (moduleIndex > 0) {
      const prevMod = POKER_STUDY_MODULES[moduleIndex - 1];
      selectLesson(moduleIndex - 1, prevMod.lessons.length - 1);
    }
  };

  const hasPrev = moduleIndex > 0 || lessonIndex > 0;
  const hasNext =
    lessonIndex + 1 < activeModule.lessons.length || moduleIndex + 1 < POKER_STUDY_MODULES.length;

  const isCheckCorrect =
    checkSubmitted && selectedOption === activeLesson.quickCheck.correctOptionId;

  return (
    <div className="study-guide-shell stack-md" data-testid="poker-study-guide">
      {/* Module Strip */}
      <div className="panel stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="section-eyebrow">Subway Poker Playbook · Learn &amp; Practice</span>
            <h2 style={{ fontSize: 22, marginTop: 2 }}>Position, Decision Process &amp; Poker Math</h2>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenOddsLab(activeModule.recommendedLabTab)}
            data-testid="study-open-odds-lab"
          >
            <Calculator size={15} /> Open Odds &amp; EV Lab
          </button>
        </div>

        <div className="study-module-grid">
          {POKER_STUDY_MODULES.map((mod, idx) => {
            const doneCount = mod.lessons.filter((l) => completedIds.has(l.id)).length;
            const isActive = idx === moduleIndex;
            return (
              <button
                key={mod.id}
                type="button"
                className={`study-mod-card ${isActive ? 'active' : ''}`}
                onClick={() => selectLesson(idx, 0)}
                data-testid={`study-mod-${mod.id}`}
              >
                <div className="row-between">
                  <span className="study-mod-num">Module {mod.number}</span>
                  <span className="study-mod-progress">
                    {doneCount}/{mod.lessons.length}
                  </span>
                </div>
                <strong className="study-mod-title">{mod.title}</strong>
              </button>
            );
          })}
        </div>

        {activeModule.lessons.length > 1 && (
          <div className="row-wrap" style={{ gap: 8 }}>
            {activeModule.lessons.map((l, idx) => (
              <button
                key={l.id}
                type="button"
                className={`btn btn-sm ${idx === lessonIndex ? 'btn-primary' : ''}`}
                onClick={() => selectLesson(moduleIndex, idx)}
                data-testid={`study-lesson-tab-${l.id}`}
              >
                {completedIds.has(l.id) && <CheckCircle2 size={14} />}
                {idx + 1}. {l.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Lesson Reader */}
      <article className="panel stack-md study-reader-article">
        <header className="stack-xs" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: 14 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span className="section-eyebrow">
              <BookOpen size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Module {activeModule.number} · {activeLesson.readMinutes} min read
            </span>
            {completedIds.has(activeLesson.id) && (
              <span className="badge-done">
                <CheckCircle2 size={13} /> Completed
              </span>
            )}
          </div>
          <h3 style={{ fontSize: 24, lineHeight: 1.2 }}>{activeLesson.title}</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 15, lineHeight: 1.55 }}>
            {activeLesson.summary}
          </p>
        </header>

        {/* Key Takeaways */}
        <div className="study-takeaways stack-xs">
          <span className="section-eyebrow">Key Takeaways</span>
          <ul className="study-takeaway-list">
            {activeLesson.keyTakeaways.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>

        {/* Interactive Visuals */}
        {activeLesson.visualType === 'position_wheel' && <PositionWheelDiagram />}
        {activeLesson.visualType === 'decision_tree' && <FourStepDecisionVisual />}
        {activeLesson.visualType === 'street_roadmap' && <StreetRoadmapVisual />}

        {/* Prose Sections */}
        <div className="stack-md">
          {activeLesson.sections.map((sec, i) => (
            <section key={i} className="stack-xs">
              <h4 style={{ fontSize: 17, color: 'var(--text-primary)' }}>{sec.heading}</h4>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 15, lineHeight: 1.65 }}>
                {sec.body}
              </p>
              {sec.formula && <div className="study-formula-box">{sec.formula}</div>}
            </section>
          ))}
        </div>

        {/* Worked Reference Table */}
        {activeLesson.table && (
          <div className="stack-xs">
            <span className="section-eyebrow">{activeLesson.table.caption}</span>
            <div className="study-table-wrap">
              <table className="study-table">
                <thead>
                  <tr>
                    {activeLesson.table.headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeLesson.table.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* At the Table Callout */}
        <div className="study-insight-callout">
          <Compass size={16} color="var(--accent-gold)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>{activeLesson.tableInsight}</div>
        </div>

        {/* Inline Quick Check */}
        <div className="study-check-box stack-sm" data-testid="study-quick-check">
          <span className="section-eyebrow">Quick Check · Lock It In</span>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 15, lineHeight: 1.5 }}>
            {activeLesson.quickCheck.prompt}
          </p>
          <div className="stack-xs">
            {activeLesson.quickCheck.options.map((opt) => {
              const isSelected = selectedOption === opt.id;
              const isRight = checkSubmitted && opt.id === activeLesson.quickCheck.correctOptionId;
              const isWrong = checkSubmitted && isSelected && !isRight;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`study-option-btn ${isSelected ? 'selected' : ''} ${
                    isRight ? 'correct' : ''
                  } ${isWrong ? 'wrong' : ''}`}
                  onClick={() => {
                    if (!checkSubmitted) setSelectedOption(opt.id);
                  }}
                  data-testid={`study-check-opt-${opt.id}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {!checkSubmitted ? (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedOption}
                onClick={handleSubmitQuickCheck}
                data-testid="study-check-submit"
              >
                Check Answer
              </button>
            </div>
          ) : (
            <div
              className={`study-check-feedback ${isCheckCorrect ? 'ok' : 'warn'}`}
              data-testid="study-check-feedback"
            >
              <strong>{isCheckCorrect ? 'Spot on!' : 'Close — here is why:'}</strong>{' '}
              {activeLesson.quickCheck.explanation}
              {!isCheckCorrect && (
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSelectedOption(null);
                      setCheckSubmitted(false);
                    }}
                  >
                    Try Again
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Bridges */}
        <footer className="row-between" style={{ flexWrap: 'wrap', gap: 10, paddingTop: 6 }}>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!hasPrev}
              onClick={handlePrevLesson}
            >
              <ChevronLeft size={15} /> Previous
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!hasNext}
              onClick={handleNextLesson}
            >
              Next Lesson <ChevronRight size={15} />
            </button>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onOpenOddsLab(activeModule.recommendedLabTab)}
            >
              Practice in Odds &amp; EV Lab <ArrowRight size={15} />
            </button>
            <button type="button" className="btn btn-sm" onClick={onGoToTable}>
              <Play size={14} /> Live Table
            </button>
          </div>
        </footer>
      </article>
    </div>
  );
};
