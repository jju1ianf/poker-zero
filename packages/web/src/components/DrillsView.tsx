import React, { useEffect, useMemo, useState } from 'react';
import {
  DRILL_CATEGORIES,
  DecisionExerciseType,
  DrillCategory,
  DrillQuestion,
  checkBestFiveSelection,
  generateDrillQuestion,
} from '@poker-zero/poker-engine';
import { ArrowRight, CheckCircle2, Clock, Compass, Dumbbell, Lightbulb, RefreshCw, Target } from 'lucide-react';
import { api } from '../api';
import { DecisionPracticeView } from './DecisionPracticeView';
import { PlayingCard } from './PlayingCard';
import { WouldYouCallView } from './WouldYouCallView';

interface DrillsViewProps {
  initialMode?: 'drills' | 'decision_practice' | 'would_you_call';
  initialDecisionExercise?: DecisionExerciseType;
  initialDecisionSessionId?: string;
  initialCategory?: DrillCategory;
  initialFocusTag?: string;
  fourColor: boolean;
  speakCards: boolean;
  onAttemptRecorded: () => void;
  onGoToReviewDecisions: () => void;
  onGoToTable?: () => void;
}

const SESSION_LENGTH = 8;

export const DrillsView: React.FC<DrillsViewProps> = ({
  initialMode = 'drills',
  initialDecisionExercise,
  initialDecisionSessionId,
  initialCategory,
  initialFocusTag,
  fourColor,
  speakCards,
  onAttemptRecorded,
  onGoToReviewDecisions,
  onGoToTable,
}) => {
  const [practiceTab, setPracticeTab] = useState<'drills' | 'would_you_call' | 'decision_practice'>(initialMode);
  const [selectedCategory, setSelectedCategory] = useState<DrillCategory | null>(
    initialCategory ?? null,
  );

  useEffect(() => {
    setPracticeTab(initialMode);
  }, [initialMode, initialDecisionExercise, initialDecisionSessionId]);
  const [focusTag, setFocusTag] = useState<string | undefined>(initialFocusTag);
  const [quickFiveMinMode, setQuickFiveMinMode] = useState(false);

  const [questionIndex, setQuestionIndex] = useState(0);
  const [sessionSeed, setSessionSeed] = useState(() => `${Date.now().toString(36)}`);
  const [usedHint, setUsedHint] = useState(false);
  const [pickedOptionId, setPickedOptionId] = useState<string | null>(null);
  const [selectedBestFiveIds, setSelectedBestFiveIds] = useState<string[]>([]);
  const [bestFiveChecked, setBestFiveChecked] = useState<ReturnType<typeof checkBestFiveSelection> | null>(null);

  const [sessionStats, setSessionStats] = useState({
    answered: 0,
    independentCorrect: 0,
    hintedCorrect: 0,
    missed: 0,
  });

  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(initialCategory);
      setFocusTag(initialFocusTag);
      setQuestionIndex(0);
      setSessionSeed(`targeted-${Date.now().toString(36)}`);
      setUsedHint(false);
      setPickedOptionId(null);
      setSelectedBestFiveIds([]);
      setBestFiveChecked(null);
      setSessionStats({ answered: 0, independentCorrect: 0, hintedCorrect: 0, missed: 0 });
    }
  }, [initialCategory, initialFocusTag]);

  const startDrill = (cat: DrillCategory, fiveMin = false, targetFocus?: string) => {
    setSelectedCategory(cat);
    setQuickFiveMinMode(fiveMin);
    setFocusTag(targetFocus);
    setQuestionIndex(0);
    setSessionSeed(`${cat}-${Date.now().toString(36)}`);
    setUsedHint(false);
    setPickedOptionId(null);
    setSelectedBestFiveIds([]);
    setBestFiveChecked(null);
    setSessionStats({ answered: 0, independentCorrect: 0, hintedCorrect: 0, missed: 0 });
    api
      .updateResume({
        hasStarted: true,
        section: 'drills',
        routeKey: `drill_${cat}`,
        label: `Drill · ${DRILL_CATEGORIES.find((d) => d.id === cat)?.title ?? cat}`,
        stateJson: { category: cat, focusTag: targetFocus },
      })
      .catch(() => {});
  };

  const question: DrillQuestion | null = useMemo(() => {
    if (!selectedCategory) return null;
    return generateDrillQuestion(selectedCategory, `${sessionSeed}-${questionIndex}`, focusTag);
  }, [selectedCategory, sessionSeed, questionIndex, focusTag]);

  const isSessionFinished = quickFiveMinMode && sessionStats.answered >= SESSION_LENGTH;

  const handlePickOption = (optId: string) => {
    if (!question || pickedOptionId !== null) return;
    setPickedOptionId(optId);
    const acceptable = question.acceptableOptionIds ?? [question.correctOptionId!];
    const isCorrect = acceptable.includes(optId);

    setSessionStats((prev) => ({
      answered: prev.answered + 1,
      independentCorrect: prev.independentCorrect + (isCorrect && !usedHint ? 1 : 0),
      hintedCorrect: prev.hintedCorrect + (isCorrect && usedHint ? 1 : 0),
      missed: prev.missed + (!isCorrect ? 1 : 0),
    }));

    api
      .recordAttempt({
        skillKey: question.skillKey,
        source: 'drill',
        category: question.category,
        isCorrect,
        usedHint,
        mistakeTag: question.mistakeTag,
        detail: { questionId: question.id, picked: optId },
      })
      .then(onAttemptRecorded)
      .catch(() => {});
  };

  const handleSubmitBestFive = () => {
    if (!question || !question.holeCards || !question.boardCards || selectedBestFiveIds.length !== 5) {
      return;
    }
    const all = [...question.holeCards, ...question.boardCards];
    const chosen = all.filter((c) => selectedBestFiveIds.includes(c.id));
    const check = checkBestFiveSelection(question.holeCards, question.boardCards, chosen);
    setBestFiveChecked(check);

    setSessionStats((prev) => ({
      answered: prev.answered + 1,
      independentCorrect: prev.independentCorrect + (check.isBest && !usedHint ? 1 : 0),
      hintedCorrect: prev.hintedCorrect + (check.isBest && usedHint ? 1 : 0),
      missed: prev.missed + (!check.isBest ? 1 : 0),
    }));

    api
      .recordAttempt({
        skillKey: question.skillKey,
        source: 'drill',
        category: question.category,
        isCorrect: check.isBest,
        usedHint,
        mistakeTag: question.mistakeTag,
      })
      .then(onAttemptRecorded)
      .catch(() => {});
  };

  const nextQuestion = () => {
    setQuestionIndex((i) => i + 1);
    setUsedHint(false);
    setPickedOptionId(null);
    setSelectedBestFiveIds([]);
    setBestFiveChecked(null);
  };

  if (practiceTab === 'would_you_call') {
    return (
      <div className="stack-md">
        <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('drills')}
            data-testid="practice-tab-drills"
          >
            <Dumbbell size={14} /> 3-Min Drills
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setPracticeTab('would_you_call')}
            data-testid="practice-tab-wyc"
          >
            <Target size={14} /> Would You Call?
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('decision_practice')}
            data-testid="practice-tab-decision"
          >
            <Compass size={14} /> Full Decision Lab
          </button>
        </div>
        <WouldYouCallView
          fourColor={fourColor}
          speakCards={speakCards}
          onBackToPoker={onGoToTable}
          onDataUpdated={onAttemptRecorded}
        />
      </div>
    );
  }

  if (practiceTab === 'decision_practice') {
    return (
      <div className="stack-md">
        <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('drills')}
            data-testid="practice-tab-drills"
          >
            <Dumbbell size={14} /> 3-Min Drills
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('would_you_call')}
            data-testid="practice-tab-wyc"
          >
            <Target size={14} /> Would You Call?
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setPracticeTab('decision_practice')}
            data-testid="practice-tab-decision"
          >
            <Compass size={14} /> Full Decision Lab
          </button>
        </div>
        <DecisionPracticeView
          initialExercise={initialDecisionExercise}
          initialSessionId={initialDecisionSessionId}
          fourColor={fourColor}
          speakCards={speakCards}
          onGoToReviewDecisions={onGoToReviewDecisions}
          onDataUpdated={onAttemptRecorded}
        />
      </div>
    );
  }

  if (!selectedCategory) {
    return (
      <div className="stack-lg" style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setPracticeTab('drills')}
            data-testid="practice-tab-drills"
          >
            <Dumbbell size={14} /> 3-Min Drills
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('would_you_call')}
            data-testid="practice-tab-wyc"
          >
            <Target size={14} /> Would You Call?
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPracticeTab('decision_practice')}
            data-testid="practice-tab-decision"
          >
            <Compass size={14} /> Full Decision Lab
          </button>
        </div>

        {/* 3-Minute Mobile Quick Drills */}
        <div className="panel stack-sm">
          <div className="row-between">
            <strong style={{ fontSize: 17 }}>Got 3 Minutes? Pick One Skill</strong>
            <span className="badge badge-emerald">Phone Friendly</span>
          </div>
          <div className="grid-2" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary touch-target"
              onClick={() => startDrill('which_wins', true)}
              data-testid="quick-drill-winning-hand"
            >
              Spot the winning hand
            </button>
            <button
              type="button"
              className="btn touch-target"
              onClick={() => startDrill('legal_actions', true)}
              data-testid="quick-drill-legal-actions"
            >
              What can I do here?
            </button>
            <button
              type="button"
              className="btn touch-target"
              onClick={() => startDrill('bet_sizes', true)}
              data-testid="quick-drill-call-cost"
            >
              How much does calling cost?
            </button>
            <button
              type="button"
              className="btn btn-emerald touch-target"
              onClick={() => setPracticeTab('would_you_call')}
              data-testid="quick-drill-would-you-call"
            >
              Would you call? (Pricing & Bets)
            </button>
          </div>
        </div>

        {/* Featured Optional Mode: Decision Practice */}
        <div
          className="panel row-between"
          style={{
            borderColor: 'rgba(235, 178, 68, 0.42)',
            background:
              'radial-gradient(circle at top right, rgba(25, 93, 68, 0.25), transparent 60%), var(--bg-surface)',
          }}
        >
          <div className="stack-sm" style={{ flex: '1 1 420px' }}>
            <span className="badge badge-gold" style={{ width: 'fit-content' }}>
              Optional Mode · 5-Min Session
            </span>
            <h2 style={{ fontSize: 22 }}>Decision Practice: Probability, Pricing & Updating</h2>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
              Practice counting unseen cards, pricing river bets, updating from an opponent’s bet,
              and reviewing decisions honestly — with an optional market debrief at the end.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setPracticeTab('decision_practice')}
            data-testid="launch-decision-practice-btn"
          >
            <Compass size={17} /> Start Decision Practice
          </button>
        </div>

        <div className="panel-subtle row-between">
          <div>
            <h2 style={{ fontSize: 22 }}>Focused Poker Drills</h2>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              Practice one skill repeatedly with fresh rules-engine-validated examples. Independent
              answers and hinted answers are tracked separately.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startDrill('hand_recognition', true)}
            data-testid="quick-5min-drill-btn"
          >
            <Clock size={16} /> Start 5-Minute Quick Session
          </button>
        </div>

        <div className="grid-2">
          {DRILL_CATEGORIES.map((cat) => (
            <div key={cat.id} className="panel stack-sm">
              <div className="row-between">
                <h3 style={{ fontSize: 19 }}>{cat.title}</h3>
                <span className="badge mono">~{cat.estimatedMinutes} min</span>
              </div>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                {cat.description}
              </p>
              <div className="row-wrap" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => startDrill(cat.id, true)}
                  data-testid={`drill-start-${cat.id}`}
                >
                  5-Min Session ({SESSION_LENGTH} reps)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => startDrill(cat.id, false)}
                >
                  Endless Practice
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const catMeta = DRILL_CATEGORIES.find((c) => c.id === selectedCategory)!;

  if (isSessionFinished) {
    return (
      <div className="panel stack-lg" style={{ maxWidth: 680, margin: '20px auto' }}>
        <div className="row-wrap">
          <CheckCircle2 size={26} color="var(--accent-emerald)" />
          <h2 style={{ fontSize: 24 }}>5-Minute Session Complete!</h2>
        </div>
        <div className="grid-2">
          <div className="callout callout-emerald">
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Independent Correct</div>
            <strong className="mono" style={{ fontSize: 28 }}>
              {sessionStats.independentCorrect}
            </strong>
          </div>
          <div className="callout callout-gold">
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Completed With Hint</div>
            <strong className="mono" style={{ fontSize: 28 }}>
              {sessionStats.hintedCorrect}
            </strong>
          </div>
        </div>
        <div style={{ fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Total reps: {sessionStats.answered} · Missed: {sessionStats.missed}. Every attempt is
          saved to your Review analytics so you can spot recurring patterns.
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startDrill(selectedCategory, true, focusTag)}
          >
            <RefreshCw size={16} /> Run another 5-minute set
          </button>
          <button type="button" className="btn" onClick={() => setSelectedCategory(null)}>
            All Drills
          </button>
        </div>
      </div>
    );
  }

  const isAnswered = pickedOptionId !== null || bestFiveChecked !== null;
  const acceptableIds = question?.acceptableOptionIds ?? (question?.correctOptionId ? [question.correctOptionId] : []);
  const wasMcCorrect = pickedOptionId !== null && acceptableIds.includes(pickedOptionId);

  return (
    <div className="stack-md" style={{ maxWidth: 960, margin: '0 auto' }}>
      <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => {
            setPracticeTab('drills');
            setSelectedCategory(null);
          }}
          data-testid="practice-tab-drills"
        >
          <Dumbbell size={14} /> 3-Min Drills
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setPracticeTab('would_you_call')}
          data-testid="practice-tab-wyc"
        >
          <Target size={14} /> Would You Call?
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setPracticeTab('decision_practice')}
          data-testid="practice-tab-decision"
        >
          <Compass size={14} /> Full Decision Lab
        </button>
      </div>
      <div className="panel-subtle row-between">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => setSelectedCategory(null)}>
            ← All Drills
          </button>
          <strong>{catMeta.title}</strong>
          {focusTag && (
            <span className="badge badge-gold">
              <Target size={12} /> Targeted Practice: {focusTag.replace(/_/g, ' ')}
            </span>
          )}
        </div>
        <div className="row-wrap mono" style={{ fontSize: 13 }}>
          {quickFiveMinMode && (
            <span className="badge badge-blue">
              Rep {Math.min(questionIndex + 1, SESSION_LENGTH)} / {SESSION_LENGTH}
            </span>
          )}
          <span className="badge badge-emerald">Independent: {sessionStats.independentCorrect}</span>
          <span className="badge badge-gold">Hinted: {sessionStats.hintedCorrect}</span>
        </div>
      </div>

      {question && (
        <div className="panel stack-lg" data-testid="drill-question-card">
          <div className="row-between">
            <span className={`badge ${question.isObjectiveRule ? 'badge-blue' : 'badge-gold'}`}>
              {question.isObjectiveRule ? 'Objective Rule' : 'Strategic Judgment (Assumptions Explained)'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setUsedHint(true)}
              disabled={usedHint || isAnswered}
              data-testid="drill-hint-btn"
            >
              <Lightbulb size={14} /> {usedHint ? 'Hint shown' : 'Show hint'}
            </button>
          </div>

          <h3 style={{ fontSize: 20, lineHeight: 1.35 }}>{question.prompt}</h3>

          {question.contextBadges && (
            <div className="row-wrap" style={{ gap: 8 }}>
              {question.contextBadges.map((b) => (
                <span key={b.label} className="badge mono">
                  {b.label}: <strong style={{ color: 'var(--text-primary)' }}>{b.value}</strong>
                </span>
              ))}
            </div>
          )}

          {/* Display Cards for MC drills */}
          {question.cards && !question.cardsB && (
            <div className="card-row" style={{ gap: 10 }}>
              {question.cards.map((c) => (
                <PlayingCard
                  key={c.id}
                  card={c}
                  size="md"
                  fourColor={fourColor}
                  speakOnTap={speakCards}
                />
              ))}
            </div>
          )}

          {/* Two hands side-by-side for Which Wins */}
          {question.cards && question.cardsB && (
            <div className="grid-2">
              <div className="panel-subtle stack-sm">
                <strong>Hand A</strong>
                <div className="card-row" style={{ gap: 6 }}>
                  {question.cards.map((c) => (
                    <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                  ))}
                </div>
              </div>
              <div className="panel-subtle stack-sm">
                <strong>Hand B</strong>
                <div className="card-row" style={{ gap: 6 }}>
                  {question.cardsB.map((c) => (
                    <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Board cards on Common Decisions */}
          {question.boardCards && question.questionType === 'multiple_choice' && (
            <div className="panel-subtle stack-sm">
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Shared Board</span>
              <div className="card-row" style={{ gap: 8 }}>
                {question.boardCards.map((c) => (
                  <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                ))}
              </div>
            </div>
          )}

          {usedHint && (
            <div className="callout callout-gold" style={{ fontSize: 14 }}>
              <strong>Hint:</strong> {question.hint}
            </div>
          )}

          {/* Multiple Choice Options */}
          {question.questionType === 'multiple_choice' && question.options && (
            <div className="stack-sm">
              {question.options.map((opt) => {
                const isPicked = pickedOptionId === opt.id;
                const isGood = acceptableIds.includes(opt.id);
                let btnClass = 'btn';
                if (isAnswered) {
                  if (isGood) btnClass = 'btn btn-emerald';
                  else if (isPicked) btnClass = 'btn btn-danger';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={btnClass}
                    style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '12px 15px' }}
                    onClick={() => handlePickOption(opt.id)}
                    data-testid={`drill-opt-${opt.id}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Best-Five 7-card Picker */}
          {question.questionType === 'best_five_picker' &&
            question.holeCards &&
            question.boardCards && (
              <div className="stack-md">
                <div className="panel-subtle stack-sm">
                  <div className="row-between">
                    <strong>Shared Community Cards</strong>
                    <span className="badge badge-emerald mono">
                      {selectedBestFiveIds.length} / 5 chosen
                    </span>
                  </div>
                  <div className="card-row" style={{ gap: 8 }}>
                    {question.boardCards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="md"
                        fourColor={fourColor}
                        selected={selectedBestFiveIds.includes(c.id)}
                        onClick={() => {
                          if (bestFiveChecked) return;
                          setSelectedBestFiveIds((prev) =>
                            prev.includes(c.id)
                              ? prev.filter((x) => x !== c.id)
                              : prev.length < 5
                                ? [...prev, c.id]
                                : prev,
                          );
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div className="panel-subtle stack-sm">
                  <strong>Your 2 Private Cards</strong>
                  <div className="card-row" style={{ gap: 10 }}>
                    {question.holeCards.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="md"
                        fourColor={fourColor}
                        selected={selectedBestFiveIds.includes(c.id)}
                        onClick={() => {
                          if (bestFiveChecked) return;
                          setSelectedBestFiveIds((prev) =>
                            prev.includes(c.id)
                              ? prev.filter((x) => x !== c.id)
                              : prev.length < 5
                                ? [...prev, c.id]
                                : prev,
                          );
                        }}
                      />
                    ))}
                  </div>
                </div>
                {!bestFiveChecked && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={selectedBestFiveIds.length !== 5}
                    onClick={handleSubmitBestFive}
                  >
                    Submit Best 5 Cards
                  </button>
                )}
              </div>
            )}

          {isAnswered && (
            <div
              className={`callout ${
                wasMcCorrect || bestFiveChecked?.isBest ? 'callout-emerald' : 'callout-coral'
              } stack-sm`}
              data-testid="drill-feedback"
            >
              <strong>
                {wasMcCorrect || bestFiveChecked?.isBest
                  ? usedHint
                    ? 'Correct (with hint)'
                    : 'Correct (independent)!'
                  : 'Not quite — here is why:'}
              </strong>
              <p style={{ margin: 0, fontSize: 14.5 }}>
                {bestFiveChecked ? bestFiveChecked.feedback : question.explanation}
              </p>
              <div className="row-wrap" style={{ marginTop: 6, gap: 8 }}>
                {!(wasMcCorrect || bestFiveChecked?.isBest) && (
                  <button
                    type="button"
                    className="btn btn-sm touch-target"
                    onClick={() => {
                      setPickedOptionId(null);
                      setBestFiveChecked(null);
                      setSelectedBestFiveIds([]);
                    }}
                    data-testid="drill-replay-exact-btn"
                  >
                    <RefreshCw size={14} /> Replay exact spot
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm touch-target"
                  onClick={nextQuestion}
                  data-testid="drill-next-btn"
                >
                  {wasMcCorrect || bestFiveChecked?.isBest ? 'Next fresh example' : 'Try a similar spot'}{' '}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
