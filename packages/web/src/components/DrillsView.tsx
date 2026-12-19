import React, { useEffect, useMemo, useState } from 'react';
import {
  DRILL_CATEGORIES,
  DecisionExerciseType,
  DrillCategory,
  DrillQuestion,
  checkBestFiveSelection,
  generateDrillQuestion,
} from '@poker-zero/poker-engine';
import { ArrowRight, CheckCircle2, Lightbulb, RefreshCw, Target } from 'lucide-react';
import { api } from '../api';
import { DecisionPracticeView } from './DecisionPracticeView';
import { PlayingCard } from './PlayingCard';
import { WouldYouCallView, WouldYouCallTab } from './WouldYouCallView';

export interface DrillCheckpoint {
  sessionSeed: string;
  questionIndex: number;
  fixedSet: boolean;
  usedHint: boolean;
  pickedOptionId: string | null;
  selectedBestFiveIds: string[];
  bestFiveChecked: ReturnType<typeof checkBestFiveSelection> | null;
  sessionStats: { answered: number; independentCorrect: number; hintedCorrect: number; missed: number };
}

interface DrillsViewProps {
  checkpoint?: DrillCheckpoint;
  initialCallTab?: WouldYouCallTab;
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
  checkpoint,
  initialCallTab,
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
  const [practiceTab, setPracticeTab] = useState<'drills' | 'would_you_call' | 'decision_practice'>(
    initialMode,
  );
  const [selectedCategory, setSelectedCategory] = useState<DrillCategory | null>(initialCategory ?? null);

  useEffect(() => {
    setPracticeTab(initialMode);
  }, [initialMode, initialDecisionExercise, initialDecisionSessionId]);
  const [focusTag, setFocusTag] = useState<string | undefined>(initialFocusTag);
  const [fixedSet, setFixedSet] = useState(checkpoint?.fixedSet ?? false);
  const [questionIndex, setQuestionIndex] = useState(checkpoint?.questionIndex ?? 0);
  const [sessionSeed, setSessionSeed] = useState(() => checkpoint?.sessionSeed ?? Date.now().toString(36));
  const [usedHint, setUsedHint] = useState(checkpoint?.usedHint ?? false);
  const [pickedOptionId, setPickedOptionId] = useState<string | null>(checkpoint?.pickedOptionId ?? null);
  const [selectedBestFiveIds, setSelectedBestFiveIds] = useState<string[]>(
    checkpoint?.selectedBestFiveIds ?? [],
  );
  const [bestFiveChecked, setBestFiveChecked] = useState<DrillCheckpoint['bestFiveChecked']>(
    checkpoint?.bestFiveChecked ?? null,
  );
  const [sessionStats, setSessionStats] = useState(
    checkpoint?.sessionStats ?? {
      answered: 0,
      independentCorrect: 0,
      hintedCorrect: 0,
      missed: 0,
    },
  );

  useEffect(() => {
    if (practiceTab !== 'drills' || !selectedCategory) return;
    const saved: DrillCheckpoint = {
      sessionSeed,
      questionIndex,
      fixedSet,
      usedHint,
      pickedOptionId,
      selectedBestFiveIds,
      bestFiveChecked,
      sessionStats,
    };
    api
      .updateResume({
        hasStarted: true,
        section: 'drills',
        routeKey: `drill_${selectedCategory}`,
        label: `Drill · ${DRILL_CATEGORIES.find((d) => d.id === selectedCategory)?.title ?? selectedCategory}`,
        stateJson: { category: selectedCategory, focusTag, checkpoint: saved },
      })
      .catch(() => {});
  }, [
    practiceTab,
    selectedCategory,
    focusTag,
    sessionSeed,
    questionIndex,
    fixedSet,
    usedHint,
    pickedOptionId,
    selectedBestFiveIds,
    bestFiveChecked,
    sessionStats,
  ]);

  const startDrill = (cat: DrillCategory, useFixedSet = false, targetFocus?: string) => {
    setSelectedCategory(cat);
    setFixedSet(useFixedSet);
    setFocusTag(targetFocus);
    setQuestionIndex(0);
    setSessionSeed(`${cat}-${Date.now().toString(36)}`);
    setUsedHint(false);
    setPickedOptionId(null);
    setSelectedBestFiveIds([]);
    setBestFiveChecked(null);
    setSessionStats({ answered: 0, independentCorrect: 0, hintedCorrect: 0, missed: 0 });
  };

  const question: DrillQuestion | null = useMemo(() => {
    if (!selectedCategory) return null;
    return generateDrillQuestion(selectedCategory, `${sessionSeed}-${questionIndex}`, focusTag);
  }, [selectedCategory, sessionSeed, questionIndex, focusTag]);

  const isSessionFinished = fixedSet && questionIndex >= SESSION_LENGTH;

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
    if (
      bestFiveChecked ||
      !question ||
      !question.holeCards ||
      !question.boardCards ||
      selectedBestFiveIds.length !== 5
    ) {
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

  const feedbackRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
    feedbackRef.current?.scrollIntoView({ block: 'nearest' });
  }, [practiceTab, selectedCategory, questionIndex, pickedOptionId, bestFiveChecked]);

  const practiceNav = (
    <nav className="practice-nav" aria-label="Practice mode">
      <button
        aria-pressed={practiceTab === 'drills'}
        onClick={() => setPracticeTab('drills')}
        data-testid="practice-tab-drills"
      >
        Basics
      </button>
      <button
        aria-pressed={practiceTab === 'would_you_call'}
        onClick={() => setPracticeTab('would_you_call')}
        data-testid="practice-tab-wyc"
      >
        Would you call?
      </button>
      <button
        aria-pressed={practiceTab === 'decision_practice'}
        onClick={() => setPracticeTab('decision_practice')}
        data-testid="practice-tab-decision"
      >
        <span data-testid="launch-decision-practice-btn">Decision lab</span>
      </button>
    </nav>
  );

  if (practiceTab === 'would_you_call') {
    return (
      <div className="stack-md">
        {practiceNav}
        <WouldYouCallView
          initialTab={initialCallTab}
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
        {practiceNav}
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
        {practiceNav}

        <div className="practice-list">
          <h2>Pick a skill</h2>
          <p>Eight questions per set. Hints count separately.</p>
          {(
            [
              ['hand_recognition', 'Name your hand', 'quick-5min-drill-btn'],
              ['which_wins', 'Spot the winner', 'quick-drill-winning-hand'],
              ['legal_actions', 'Which actions are open?', 'quick-drill-legal-actions'],
              ['bet_sizes', 'What does it cost to call?', 'quick-drill-call-cost'],
            ] as const
          ).map(([category, title, testId], index) => (
            <button key={category} onClick={() => startDrill(category, true)} data-testid={testId}>
              <span>0{index + 1}</span>
              {title}
              <ArrowRight size={17} />
            </button>
          ))}
        </div>
        <details className="practice-more">
          <summary>All skills &amp; endless practice</summary>
          <div className="grid-2">
            {DRILL_CATEGORIES.map((cat) => (
              <div key={cat.id} className="panel stack-sm">
                <div className="row-between">
                  <h3 style={{ fontSize: 19 }}>{cat.title}</h3>
                  <span className="badge mono">~{cat.estimatedMinutes} min</span>
                </div>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>{cat.description}</p>
                <div className="row-wrap" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => startDrill(cat.id, true)}
                    data-testid={`drill-start-${cat.id}`}
                  >
                    {SESSION_LENGTH} reps
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => startDrill(cat.id, false)}>
                    Endless Practice
                  </button>
                </div>
              </div>
            ))}
          </div>
        </details>
      </div>
    );
  }

  const catMeta = DRILL_CATEGORIES.find((c) => c.id === selectedCategory)!;

  if (isSessionFinished) {
    return (
      <div className="panel stack-lg" style={{ maxWidth: 680, margin: '20px auto' }}>
        <div className="row-wrap">
          <CheckCircle2 size={26} color="var(--accent-emerald)" />
          <h2 style={{ fontSize: 24 }}>Set complete</h2>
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
          Total reps: {sessionStats.answered} · Missed: {sessionStats.missed}. Every attempt is saved to your
          Review analytics so you can spot recurring patterns.
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startDrill(selectedCategory, true, focusTag)}
          >
            <RefreshCw size={16} /> Run another set
          </button>
          <button type="button" className="btn" onClick={() => setSelectedCategory(null)}>
            All Drills
          </button>
        </div>
      </div>
    );
  }

  const isAnswered = pickedOptionId !== null || bestFiveChecked !== null;
  const acceptableIds =
    question?.acceptableOptionIds ?? (question?.correctOptionId ? [question.correctOptionId] : []);
  const wasMcCorrect = pickedOptionId !== null && acceptableIds.includes(pickedOptionId);

  return (
    <div className="stack-md" style={{ maxWidth: 960, margin: '0 auto' }}>
      {practiceNav}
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
          {fixedSet && (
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
            <div className="card-row" style={{ gap: 6 }}>
              {question.cards.map((c) => (
                <PlayingCard
                  key={c.id}
                  card={c}
                  size={question.cards!.length >= 5 ? 'sm' : 'md'}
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
          {question.questionType === 'best_five_picker' && question.holeCards && question.boardCards && (
            <div className="stack-md">
              <div className="panel-subtle stack-sm">
                <div className="row-between">
                  <strong>Shared Community Cards</strong>
                  <span className="badge badge-emerald mono">{selectedBestFiveIds.length} / 5 chosen</span>
                </div>
                <div className="card-row" style={{ gap: 8 }}>
                  {question.boardCards.map((c) => (
                    <PlayingCard
                      key={c.id}
                      card={c}
                      size="sm"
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
                      size="sm"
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
              ref={feedbackRef}
              role="status"
              data-testid="drill-feedback"
            >
              <strong>
                {wasMcCorrect || bestFiveChecked?.isBest
                  ? usedHint
                    ? 'Correct (with hint)'
                    : 'Correct (independent)!'
                  : 'Try again'}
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
                      setUsedHint(true);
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
                  {fixedSet && questionIndex + 1 === SESSION_LENGTH ? 'See results' : 'Next question'}{' '}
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
