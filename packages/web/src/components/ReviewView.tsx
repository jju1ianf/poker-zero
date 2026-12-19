import React, { useCallback, useEffect, useState } from 'react';
import { Card, DecisionEvaluationResult, DecisionExerciseType, DrillCategory } from '@poker-zero/poker-engine';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  History,
  RefreshCw,
  Save,
  Target,
  Upload,
} from 'lucide-react';
import {
  AnalyticsResponse,
  ClientTableView,
  DecisionAttemptClient,
  DecisionPracticeSummaryResponse,
  PreOutcomeDecisionRecord,
  ReplayResponse,
  SavedHandListItem,
  api,
  preOutcomeStore,
  getActiveStorageMode,
} from '../api';
import { PlayingCard } from './PlayingCard';

interface ReviewViewProps {
  initialHandId?: string | null;
  initialSubTab?: 'hands' | 'decisions' | 'skills' | 'backup';
  fourColor: boolean;
  dbPath: string;
  onBranchCreated: (branchedTable: ClientTableView) => void;
  onLaunchTargetedDrill: (category: DrillCategory, focusTag: string) => void;
  onLaunchDecisionPractice: (exercise?: DecisionExerciseType) => void;
  onDataImported: () => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  initialHandId,
  initialSubTab,
  fourColor,
  dbPath,
  onBranchCreated,
  onLaunchTargetedDrill,
  onLaunchDecisionPractice,
  onDataImported,
}) => {
  const [subTab, setSubTab] = useState<'hands' | 'decisions' | 'skills' | 'backup'>(
    initialSubTab ?? 'hands',
  );
  const [dpSummary, setDpSummary] = useState<DecisionPracticeSummaryResponse | null>(null);
  const [selectedDpAttemptId, setSelectedDpAttemptId] = useState<string | null>(null);
  const [reRevealOutcome, setReRevealOutcome] = useState(false);
  const [selfVerdict, setSelfVerdict] = useState<string>('');
  const [selfNote, setSelfNote] = useState<string>('');
  const [selfSavedMsg, setSelfSavedMsg] = useState<string | null>(null);
  const [hands, setHands] = useState<SavedHandListItem[]>([]);
  const [markedOnly, setMarkedOnly] = useState(false);
  const [selectedHandId, setSelectedHandId] = useState<string | null>(initialHandId ?? null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [step, setStep] = useState(0);
  const [revealHidden, setRevealHidden] = useState(false);
  const [handNoteDraft, setHandNoteDraft] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [preOutcomeList, setPreOutcomeList] = useState<PreOutcomeDecisionRecord[]>(() => preOutcomeStore.list());
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [importText, setImportText] = useState('');

  const loadHands = useCallback(async () => {
    const list = await api.listHands({ markedOnly });
    setHands(list);
    if (!selectedHandId && list.length > 0) {
      setSelectedHandId(list[0].handId);
    }
  }, [markedOnly, selectedHandId]);

  const loadAnalytics = useCallback(async () => {
    const [a, dp] = await Promise.all([api.getAnalytics(), api.getDecisionPracticeSummary()]);
    setAnalytics(a);
    setDpSummary(dp);
    if (!selectedDpAttemptId && dp.attempts.length > 0) {
      setSelectedDpAttemptId(dp.attempts[0].attemptId);
    }
  }, [selectedDpAttemptId]);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    loadHands().catch(() => {});
    loadAnalytics().catch(() => {});
    setPreOutcomeList(preOutcomeStore.list());
  }, [loadHands, loadAnalytics]);

  useEffect(() => {
    if (initialHandId) {
      setSubTab('hands');
      setSelectedHandId(initialHandId);
      setStep(0);
    }
  }, [initialHandId]);

  useEffect(() => {
    if (!selectedHandId) {
      setReplay(null);
      return;
    }
    api
      .getReplay(selectedHandId, step, revealHidden)
      .then((r) => {
        setReplay(r);
        setHandNoteDraft(r.notes || '');
      })
      .catch(() => {});
  }, [selectedHandId, step, revealHidden]);

  // Arrow keys step through replay
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        subTab !== 'hands' ||
        !replay ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setStep((s) => Math.min(replay.view.totalSteps, s + 1));
      } else if (e.key === 'ArrowLeft') {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [subTab, replay]);

  const handleBranch = async () => {
    if (!selectedHandId) return;
    const branchedTable = await api.branchHand(selectedHandId, step);
    onBranchCreated(branchedTable);
  };

  const handleSaveNotes = async () => {
    if (!selectedHandId) return;
    await api.saveHandNotes(selectedHandId, { notes: handNoteDraft });
    setNoteSavedMsg('Note saved.');
    setTimeout(() => setNoteSavedMsg(null), 2000);
    loadHands().catch(() => {});
  };

  const handleDownloadExport = async () => {
    const bundle = await api.exportBackup();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `poker-zero-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupStatus('Prepared your version 2 backup.');
  };

  const handleImportSubmit = async () => {
    try {
      setBackupStatus(null);
      const parsed = JSON.parse(importText);
      if (!window.confirm('Replace progress in this store with the backup? Export your current data first if you want to keep it.')) return;
      const res = await api.importBackup(parsed);
      setBackupStatus(
        `Restored backup: ${res.importedHands} hands, ${res.importedLessons} lessons, ${res.importedAttempts} skill attempts.`,
      );
      setImportText('');
      onDataImported();
      loadHands().catch(() => {});
      loadAnalytics().catch(() => {});
    } catch (err) {
      setBackupStatus(`Import rejected: ${(err as Error).message}`);
    }
  };

  return (
    <div className="stack-md">
      {/* Sub-navigation */}
      <div className="panel-subtle row-between">
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'hands' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('hands')}
            data-testid="review-tab-hands"
          >
            <History size={15} /> Hands ({hands.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'decisions' ? 'btn-primary' : ''}`}
            onClick={() => {
              setSubTab('decisions');
              loadAnalytics().catch(() => {});
            }}
            data-testid="review-tab-decisions"
          >
            <Compass size={15} /> Decisions ({dpSummary?.attempts.length ?? 0})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'skills' ? 'btn-primary' : ''}`}
            onClick={() => {
              setSubTab('skills');
              loadAnalytics().catch(() => {});
            }}
            data-testid="review-tab-skills"
          >
            <BarChart3 size={15} /> Skills
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'backup' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('backup')}
            data-testid="review-tab-backup"
          >
            <Database size={15} /> Backup
          </button>
        </div>

        {subTab === 'hands' && (
          <label className="row-wrap" style={{ fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={markedOnly}
              onChange={(e) => setMarkedOnly(e.target.checked)}
              data-testid="filter-marked-only"
            />
            Marked decisions only
          </label>
        )}
      </div>

      {/* TAB 1: SAVED HANDS & STEP-BY-STEP REPLAYER */}
      {subTab === 'hands' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(260px, 0.72fr) minmax(0, 1.6fr)',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* Saved Hands Sidebar */}
          <div className="panel stack-sm" style={{ maxHeight: 720, overflowY: 'auto' }}>
            <strong style={{ fontSize: 15 }}>Saved Hands</strong>
            {hands.length === 0 ? (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                No saved hands match this filter yet. Play a Guided or Independent hand to inspect it
                here!
              </div>
            ) : (
              hands.map((h) => (
                <button
                  key={h.handId}
                  type="button"
                  className="panel-subtle stack-sm"
                  style={{
                    textAlign: 'left',
                    borderColor:
                      selectedHandId === h.handId ? 'var(--accent-gold)' : 'var(--border-subtle)',
                    background:
                      selectedHandId === h.handId ? 'rgba(235, 178, 68, 0.1)' : undefined,
                  }}
                  onClick={() => {
                    setSelectedHandId(h.handId);
                    setStep(0);
                    setRevealHidden(false);
                  }}
                  data-testid={`saved-hand-${h.handId}`}
                >
                  <div className="row-between">
                    <span className="badge mono" style={{ fontSize: 11 }}>
                      {h.handId.startsWith('live-') ? 'Live' : h.mode} · {h.seatCount}p · {h.blinds}
                    </span>
                    {h.hasMarkedDecisions && (
                      <span className="badge badge-gold">
                        <Bookmark size={11} /> {h.markedCount}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{h.summary}</div>
                  {h.parentHandId && (
                    <span className="badge badge-blue" style={{ fontSize: 10.5, width: 'fit-content' }}>
                      Branched from step {h.branchFromActionIndex}
                    </span>
                  )}
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Pot {h.pot} · {h.actionCount} actions
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Replayer Workspace */}
          {replay ? (
            <div className="stack-md" data-testid="replayer-panel">
              <div className="panel stack-md">
                <div className="row-between">
                  <div>
                    <h3 style={{ fontSize: 20 }}>
                      Step-by-Step Replayer ({replay.view.stepIndex} / {replay.view.totalSteps})
                    </h3>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Future community cards & unseen opponent cards stay concealed as you step
                      through earlier decisions.
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setRevealHidden((v) => !v)}
                    >
                      {revealHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                      {revealHidden ? 'Hide unseen cards' : 'Study mode: reveal all'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleBranch}
                      data-testid="branch-hand-btn"
                    >
                      <GitBranch size={14} /> Try different action from here
                    </button>
                  </div>
                </div>

                {/* Felt Replay Table */}
                <div className="felt-table-outer">
                  <div className="felt-table-inner" style={{ minHeight: 330 }}>
                    <div className="opponents-grid">
                      {replay.view.players
                        .filter((p) => p.seat !== replay.heroSeat)
                        .map((opp) => (
                          <div
                            key={opp.seat}
                            className={`seat-pod ${replay.view.actingSeat === opp.seat ? 'acting' : ''} ${
                              opp.folded ? 'folded' : ''
                            }`}
                          >
                            <div className="row-between">
                              <strong>{opp.name}</strong>
                              <span className="badge mono" style={{ fontSize: 11 }}>
                                {opp.positionLabel}
                              </span>
                            </div>
                            <div className="mono" style={{ fontSize: 12.5 }}>
                              Stack: {opp.stack} {opp.streetBet > 0 ? `· Bet ${opp.streetBet}` : ''}
                            </div>
                            <div className="card-row" style={{ gap: 6 }}>
                              {opp.visibleHoleCards ? (
                                opp.visibleHoleCards.map((c) => (
                                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                                ))
                              ) : (
                                <>
                                  <PlayingCard faceDown size="xs" dimmed={opp.folded} />
                                  <PlayingCard faceDown size="xs" dimmed={opp.folded} />
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>

                    <div className="board-center-zone">
                      <div className="pot-pill">
                        <span className="pot-chip-dot" />
                        <span>
                          Street: <strong>{replay.view.street.toUpperCase()}</strong> · Pot:{' '}
                          <strong className="mono">{replay.view.pot}</strong>
                        </span>
                      </div>
                      <div className="card-row" style={{ justifyContent: 'center', minHeight: 86 }}>
                        {replay.view.board.length === 0 ? (
                          <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>
                            Preflop (future board cards concealed)
                          </span>
                        ) : (
                          replay.view.board.map((c) => (
                            <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                          ))
                        )}
                      </div>
                    </div>

                    {(() => {
                      const hero = replay.view.players[replay.heroSeat];
                      return (
                        <div className="row-wrap" style={{ justifyContent: 'center' }}>
                          <div
                            className={`seat-pod hero-pod ${
                              replay.view.actingSeat === hero.seat ? 'acting' : ''
                            }`}
                          >
                            <div className="row-between">
                              <strong>You ({hero.positionLabel})</strong>
                              <span className="mono" style={{ fontSize: 13 }}>
                                Stack: {hero.stack}{' '}
                                {hero.streetBet > 0 ? `· Bet ${hero.streetBet}` : ''}
                              </span>
                            </div>
                            <div className="card-row" style={{ gap: 8 }}>
                              {hero.visibleHoleCards?.map((c) => (
                                <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Stepper Controls */}
                <div className="row-between">
                  <div className="row-wrap">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={step <= 0}
                      onClick={() => setStep((s) => Math.max(0, s - 1))}
                      data-testid="replay-prev-btn"
                    >
                      <ChevronLeft size={16} /> Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={step >= replay.view.totalSteps}
                      onClick={() => setStep((s) => Math.min(replay.view.totalSteps, s + 1))}
                      data-testid="replay-next-btn"
                    >
                      Next Action <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="row-wrap" style={{ gap: 5 }}>
                    {replay.actions.map((a, idx) => (
                      <button
                        key={a.index}
                        type="button"
                        className={`btn btn-sm mono ${
                          step === idx + 1 ? 'btn-primary' : a.markedForReview ? 'btn-emerald' : ''
                        }`}
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => setStep(idx + 1)}
                        title={`${a.playerName}: ${a.type}${a.markedForReview ? ' (Marked)' : ''}`}
                      >
                        {idx + 1}
                        {a.markedForReview ? '★' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Showdown Best-Five Inspector */}
                {replay.view.isComplete && replay.view.resolution && (
                  <div className="callout callout-emerald stack-sm">
                    <strong>{replay.view.resolution.summary}</strong>
                    {replay.view.resolution.showdownHands.length > 0 && (
                      <div className="grid-2" style={{ marginTop: 6 }}>
                        {replay.view.resolution.showdownHands.map((sh) => (
                          <div key={sh.seat} className="panel-subtle stack-sm">
                            <strong>
                              {sh.playerName}: {sh.bestFive.shortDescription}
                            </strong>
                            <div className="card-row" style={{ gap: 5 }}>
                              {sh.bestFive.cards.map((c) => (
                                <PlayingCard
                                  key={c.id}
                                  card={c}
                                  size="xs"
                                  fourColor={fourColor}
                                  highlighted={sh.bestFive.makingCardIds.includes(c.id)}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Objective Facts vs Strategic Judgment */}
              {replay.decisionAnalysis && (
                <div className="panel stack-md">
                  <div className="row-between">
                    <h3 style={{ fontSize: 18 }}>
                      Decision Breakdown: {replay.decisionAnalysis.actionTaken}
                    </h3>
                    <span className="badge badge-blue">{replay.decisionAnalysis.street}</span>
                  </div>

                  <div className="grid-2">
                    <div className="callout callout-blue stack-sm">
                      <strong>Objective Facts (Definite & Verifiable)</strong>
                      {replay.decisionAnalysis.objectiveFacts.map((f, i) => (
                        <div key={i} style={{ fontSize: 13.5 }}>
                          • {f}
                        </div>
                      ))}
                    </div>
                    <div className="callout callout-gold stack-sm">
                      <strong>Strategic Judgment (Depends on Assumptions)</strong>
                      <div style={{ fontSize: 13.5 }}>{replay.decisionAnalysis.strategicJudgment}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                        {replay.decisionAnalysis.resultIndependenceNote}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Personal Hand Notes */}
              <div className="panel stack-sm">
                <div className="row-between">
                  <strong>Your Notes for This Hand</strong>
                  {noteSavedMsg && <span className="badge badge-emerald">{noteSavedMsg}</span>}
                </div>
                <textarea
                  rows={2}
                  value={handNoteDraft}
                  onChange={(e) => setHandNoteDraft(e.target.value)}
                  placeholder="Write what you noticed, why you marked a decision, or a question to test by branching..."
                />
                <div>
                  <button type="button" className="btn btn-sm" onClick={handleSaveNotes}>
                    <Save size={14} /> Save note
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="panel">Select a saved hand on the left to step through it.</div>
          )}
        </div>
      )}

      {/* TAB: DECISION PRACTICE REVIEW, 3 METRICS & CALIBRATION */}
      {subTab === 'decisions' && dpSummary && (
        <div className="stack-lg" data-testid="review-decisions-panel">
          {/* Saved Pre-Outcome Decisions (Hidden Result Until Tapped; Preserves Original + Revised!) */}
          {preOutcomeList.length > 0 && (
            <div className="panel stack-md" data-testid="review-preoutcome-list">
              <div className="row-between">
                <strong style={{ fontSize: 17 }}>Saved Decisions (Review Before Outcome)</strong>
                <span className="badge badge-gold mono">{preOutcomeList.length} saved</span>
              </div>
              {preOutcomeList.map((rec) => (
                <div key={rec.id} className="panel-subtle stack-sm">
                  <div className="row-between">
                    <div className="card-row" style={{ gap: 4 }}>
                      {rec.heroHoleCards.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
                      ))}
                      {rec.board.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                      ))}
                    </div>
                    <span className="badge badge-gold mono">
                      Pot {rec.potBeforeCall} · Call {rec.callCost}
                    </span>
                  </div>
                  <div style={{ fontSize: 13 }}>{rec.opponentSummary}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    Original: <strong>{rec.originalAction.toUpperCase()}</strong> ({rec.originalEstimateOutOf10}/10 · {rec.originalReason})
                    {rec.revisedAssessment && (
                      <>
                        {' · '}Revised: <strong>{rec.revisedAssessment.revisedAction.toUpperCase()}</strong> (
                        {rec.revisedAssessment.revisedEstimateOutOf10}/10)
                      </>
                    )}
                  </div>
                  {!rec.revealed ? (
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const flipped = rec.originalAction === 'call' ? 'fold' : 'call';
                          setPreOutcomeList(
                            preOutcomeStore.update(rec.id, {
                              revisedAssessment: {
                                revisedAction: flipped,
                                revisedEstimateOutOf10: rec.originalEstimateOutOf10,
                                revisedAt: new Date().toISOString(),
                              },
                            }),
                          );
                        }}
                      >
                        Change view to {rec.originalAction === 'call' ? 'Fold' : 'Call'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          setPreOutcomeList(preOutcomeStore.update(rec.id, { revealed: true }))
                        }
                        data-testid={`review-reveal-${rec.id}`}
                      >
                        <Eye size={14} /> Reveal result
                      </button>
                    </div>
                  ) : (
                    <div className="callout callout-emerald" style={{ fontSize: 13 }}>
                      <strong>Revealed:</strong> {rec.outcomeSummary ?? 'See full hand in Hand Replayer.'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Three Separate Improvement Metrics */}
          <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            <div className="panel-subtle stack-sm">
              <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                1. Probability Estimation Closeness
              </div>
              <strong className="mono" style={{ fontSize: 24, color: 'var(--accent-blue)' }}>
                {dpSummary.metrics.meanAbsoluteEstimateErrorPct !== null
                  ? `±${dpSummary.metrics.meanAbsoluteEstimateErrorPct} pts`
                  : 'No data yet'}
              </strong>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Across {dpSummary.metrics.calculableCount} first unhinted calculable spot
                {dpSummary.metrics.calculableCount === 1 ? '' : 's'} ({dpSummary.metrics.withinThreePctCount} within ±3 pts).
              </div>
            </div>

            <div className="panel-subtle stack-sm">
              <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                2. Action Consistency With Own Estimate
              </div>
              <strong className="mono" style={{ fontSize: 24, color: 'var(--accent-emerald)' }}>
                {dpSummary.metrics.actionConsistencyPct !== null
                  ? `${dpSummary.metrics.actionConsistencyPct}%`
                  : 'No data yet'}
              </strong>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {dpSummary.metrics.actionConsistencyMatched} of {dpSummary.metrics.actionConsistencyTotal}{' '}
                non-retry decisions followed your own stated odds & price.
              </div>
            </div>

            <div className="panel-subtle stack-sm">
              <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                3. Fresh Forecast Calibration
              </div>
              <strong className="mono" style={{ fontSize: 24, color: 'var(--accent-gold)' }}>
                {dpSummary.metrics.calibrationTotalForecasts} fresh forecast
                {dpSummary.metrics.calibrationTotalForecasts === 1 ? '' : 's'}
              </strong>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Strictly excludes retries, hinted answers, and scripted outcomes.
              </div>
            </div>
          </div>

          {/* Data-Backed Observation + One-Click Drill */}
          <div className="callout callout-gold row-between">
            <div style={{ flex: 1, minWidth: 240 }}>
              <strong style={{ fontSize: 14 }}>Coaching Observation</strong>
              <div style={{ fontSize: 14.5, marginTop: 3 }}>{dpSummary.metrics.observation.message}</div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onLaunchDecisionPractice(dpSummary.metrics.observation.recommendedExercise)}
            >
              <Target size={14} /> {dpSummary.metrics.observation.recommendedLabel}
            </button>
          </div>

          {/* Calibration Bucket Table */}
          <div className="panel stack-sm">
            <div className="row-between">
              <h3 style={{ fontSize: 18 }}>Forecast Calibration by Group</h3>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Fresh, unhinted, unscripted, non-retry events only
              </span>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
              }}
              data-testid="calibration-buckets-grid"
            >
              {dpSummary.metrics.calibrationBuckets.map((b) => (
                <div key={b.label} className="panel-subtle stack-sm">
                  <div className="row-between">
                    <strong className="mono">{b.label}</strong>
                    <span className="badge mono">n = {b.count}</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                    Observed:{' '}
                    <strong className="mono" style={{ color: 'var(--accent-gold)' }}>
                      {b.observedPct !== null ? `${b.observedPct}%` : '—'}
                    </strong>
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${b.observedPct ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Saved Decisions List + Hide-Result-First Honest Re-Review */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(260px, 0.72fr) minmax(0, 1.5fr)',
              gap: 16,
              alignItems: 'start',
            }}
          >
            <div className="panel stack-sm" style={{ maxHeight: 540, overflowY: 'auto' }}>
              <strong style={{ fontSize: 15 }}>Saved Decisions ({dpSummary.attempts.length})</strong>
              {dpSummary.attempts.length === 0 ? (
                <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  No saved Decision Practice spots yet. Complete a 5-minute session to review your
                  forecasts and reasoning here.
                </div>
              ) : (
                dpSummary.attempts.map((a) => (
                  <button
                    key={a.attemptId}
                    type="button"
                    className="panel-subtle stack-sm"
                    style={{
                      textAlign: 'left',
                      borderColor:
                        selectedDpAttemptId === a.attemptId ? 'var(--accent-gold)' : 'var(--border-subtle)',
                      background:
                        selectedDpAttemptId === a.attemptId ? 'rgba(235, 178, 68, 0.1)' : undefined,
                    }}
                    onClick={() => {
                      setSelectedDpAttemptId(a.attemptId);
                      setReRevealOutcome(false);
                      setSelfVerdict(a.selfAssessment?.verdict ?? '');
                      setSelfNote(a.selfAssessment?.note ?? '');
                      setSelfSavedMsg(null);
                    }}
                    data-testid={`saved-dp-${a.attemptId}`}
                  >
                    <div className="row-between">
                      <span className="badge mono" style={{ fontSize: 10.5 }}>
                        {a.exerciseType.replace(/_/g, ' ')}
                      </span>
                      <div className="row-wrap" style={{ gap: 4 }}>
                        {a.isRetry && <span className="badge badge-coral">Retry</span>}
                        {a.usedHint && <span className="badge badge-gold">Hint</span>}
                        {!a.isScripted && !a.isRetry && !a.usedHint && (
                          <span className="badge badge-emerald">Fresh</span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 13 }}>
                      Est: <strong className="mono">{a.userEstimatePct ?? '—'}%</strong>
                      {a.userAction ? ` · Action: ${a.userAction.toUpperCase()}` : ''}
                    </div>
                    {a.userReason && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        “{a.userReason}”
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>

            {(() => {
              const sel: DecisionAttemptClient | undefined = dpSummary.attempts.find(
                (a) => a.attemptId === selectedDpAttemptId,
              );
              if (!sel) {
                return <div className="panel">Select a saved decision on the left to review it honestly.</div>;
              }
              const snap = sel.promptSnapshot as {
                title?: string;
                prompt?: string;
                potClarityLine?: string;
                heroHoleCards?: Card[];
                holeCards?: Card[];
                boardFive?: Card[];
                turnBoard?: Card[];
                modelAssumptionNote?: string;
              };
              const heroCards = snap.heroHoleCards ?? snap.holeCards;
              const boardCards = snap.boardFive ?? snap.turnBoard;
              const evalDetail = (sel.outcomeDetail?.evaluation as DecisionEvaluationResult | undefined) ?? null;

              return (
                <div className="panel stack-md" data-testid="dp-review-detail">
                  <div className="row-between">
                    <div>
                      <span className="badge badge-blue">Honest Re-Review · Outcome Hidden First</span>
                      <h3 style={{ fontSize: 20, marginTop: 4 }}>
                        {snap.title ?? sel.exerciseType.replace(/_/g, ' ')}
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onLaunchDecisionPractice(sel.exerciseType)}
                      data-testid="dp-try-fresh-variation-btn"
                    >
                      <RefreshCw size={14} /> Try a fresh variation
                    </button>
                  </div>

                  {(heroCards || boardCards) && (
                    <div className="row-wrap" style={{ gap: 18 }}>
                      {heroCards && (
                        <div className="stack-sm">
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Your Cards</span>
                          <div className="card-row" style={{ gap: 6 }}>
                            {heroCards.map((c) => (
                              <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                            ))}
                          </div>
                        </div>
                      )}
                      {boardCards && (
                        <div className="stack-sm">
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Board</span>
                          <div className="card-row" style={{ gap: 6 }}>
                            {boardCards.map((c) => (
                              <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Original Reasoning Shown FIRST */}
                  <div className="callout callout-gold stack-sm">
                    <strong>Your Original Decision (Saved Before Reveal)</strong>
                    {snap.potClarityLine && (
                      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{snap.potClarityLine}</div>
                    )}
                    <div className="row-wrap" style={{ gap: 16, fontSize: 14 }}>
                      <span>
                        Your estimate: <strong className="mono">{sel.userEstimatePct ?? '—'}%</strong>
                      </span>
                      {sel.userAction && (
                        <span>
                          Your action: <strong>{sel.userAction.toUpperCase()}</strong>
                        </span>
                      )}
                      {sel.offeredCallCost !== null && sel.offeredPotAfterBet !== null && (
                        <span>
                          Offered price: <strong className="mono">{sel.offeredCallCost} into {sel.offeredPotAfterBet}</strong>
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13.5 }}>
                      Your reason: <em>{sel.userReason ? `“${sel.userReason}”` : '(no sentence entered)'}</em>
                    </div>
                  </div>

                  {/* Self-Assessment BEFORE re-revealing outcome */}
                  <div className="panel-subtle stack-sm">
                    <div className="row-between">
                      <strong>Assess your reasoning before revealing the outcome again:</strong>
                      {selfSavedMsg && <span className="badge badge-emerald">{selfSavedMsg}</span>}
                    </div>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      {[
                        { id: 'sound', label: 'Good decision with what I knew' },
                        { id: 'math_error', label: 'Arithmetic or action mismatch' },
                        { id: 'bad_assumption', label: 'My opponent assumption was off' },
                      ].map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          className={`btn btn-sm ${selfVerdict === v.id ? 'btn-primary' : ''}`}
                          onClick={async () => {
                            setSelfVerdict(v.id);
                            await api.assessDecisionAttempt(sel.attemptId, {
                              verdict: v.id,
                              note: selfNote,
                            });
                            setSelfSavedMsg('Assessment saved');
                          }}
                          data-testid={`dp-self-assess-${v.id}`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={selfNote}
                      onChange={(e) => setSelfNote(e.target.value)}
                      placeholder="Optional reflection note..."
                    />
                  </div>

                  <div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setReRevealOutcome((v) => !v)}
                      data-testid="dp-rereveal-outcome-btn"
                    >
                      {reRevealOutcome ? <EyeOff size={15} /> : <Eye size={15} />}
                      {reRevealOutcome ? 'Hide outcome again' : 'Reveal outcome & model comparison'}
                    </button>
                  </div>

                  {reRevealOutcome && (
                    <div className="stack-sm" data-testid="dp-rereveal-box">
                      {sel.outcomeDetail && (
                        <div className={`callout ${sel.outcomeHappened ? 'callout-emerald' : 'callout-coral'}`} style={{ fontSize: 14 }}>
                          <strong>
                            Outcome:{' '}
                            {sel.outcomeHappened === null
                              ? 'Completed'
                              : sel.outcomeHappened
                                ? 'Event happened / You won'
                                : 'Event missed / You lost'}
                          </strong>
                          {typeof sel.outcomeDetail.outcomeSummary === 'string' && (
                            <div style={{ marginTop: 4 }}>{sel.outcomeDetail.outcomeSummary}</div>
                          )}
                        </div>
                      )}

                      {evalDetail ? (
                        <div className="callout callout-blue stack-sm" style={{ fontSize: 13.5 }}>
                          <div><strong>Arithmetic check:</strong> {evalDetail.arithmeticSummary}</div>
                          <div><strong>Your estimate vs. model:</strong> {evalDetail.disagreementSummary}</div>
                          {snap.modelAssumptionNote && (
                            <div><strong>Key assumption:</strong> {snap.modelAssumptionNote}</div>
                          )}
                        </div>
                      ) : (
                        <div className="callout callout-blue" style={{ fontSize: 13.5 }}>
                          {sel.trueProbabilityPct !== null && (
                            <div>
                              Exact calculable probability: <strong className="mono">{sel.trueProbabilityPct}%</strong> (your estimate:{' '}
                              <strong className="mono">{sel.userEstimatePct}%</strong>)
                            </div>
                          )}
                          {sel.evAtUserEstimate !== null && (
                            <div>
                              EV at your estimate: <strong className="mono">{sel.evAtUserEstimate >= 0 ? `+${sel.evAtUserEstimate}` : sel.evAtUserEstimate} chips</strong>
                              {sel.evAtModelEstimate !== null && (
                                <> · EV at exercise model: <strong className="mono">{sel.evAtModelEstimate >= 0 ? `+${sel.evAtModelEstimate}` : sel.evAtModelEstimate} chips</strong></>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 2: SKILL PROGRESS & CONCRETE MISTAKE PATTERNS */}
      {subTab === 'skills' && analytics && (
        <div className="stack-lg">
          <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <div className="panel-subtle">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Independent Answers</div>
              <strong className="mono" style={{ fontSize: 26, color: 'var(--accent-emerald)' }}>
                {analytics.totals.independentCorrect} / {analytics.totals.independentAttempts}
              </strong>
            </div>
            <div className="panel-subtle">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Completed With Hints</div>
              <strong className="mono" style={{ fontSize: 26, color: 'var(--accent-gold)' }}>
                {analytics.totals.hintedCorrect} / {analytics.totals.hintedAttempts}
              </strong>
            </div>
            <div className="panel-subtle">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Hands Played</div>
              <strong className="mono" style={{ fontSize: 26 }}>
                {analytics.totals.handsPlayed}
              </strong>
            </div>
            <div className="panel-subtle">
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Marked Hands</div>
              <strong className="mono" style={{ fontSize: 26 }}>
                {analytics.totals.markedHands}
              </strong>
            </div>
          </div>

          {/* Concrete Mistake Patterns */}
          <div className="panel stack-md">
            <div className="row-wrap">
              <AlertTriangle size={18} color="var(--accent-gold)" />
              <h3 style={{ fontSize: 20 }}>Concrete Patterns to Practice Next</h3>
            </div>
            {analytics.mistakePatterns.length === 0 ? (
              <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                No recurring mistake patterns recorded yet. As you work through lessons and drills,
                specific misses (such as confusing red cards for a flush or Ace wrap-arounds) will
                appear here with a direct link to drill them.
              </div>
            ) : (
              <div className="stack-sm">
                {analytics.mistakePatterns.map((p) => (
                  <div key={p.tag} className="callout callout-gold row-between">
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div style={{ fontSize: 14.5 }}>{p.message}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onLaunchTargetedDrill(p.recommendedDrillCategory, p.focusTag)}
                      data-testid={`practice-pattern-${p.tag}`}
                    >
                      <Target size={14} /> Practice this now
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-Skill Breakdown */}
          <div className="panel stack-md">
            <h3 style={{ fontSize: 20 }}>Progress by Skill (Independent vs. Hinted)</h3>
            <div className="grid-2">
              {analytics.skills.map((s) => (
                <div key={s.skillKey} className="panel-subtle stack-sm">
                  <div className="row-between">
                    <strong>{s.label}</strong>
                    <span className="mono" style={{ fontSize: 13, color: 'var(--accent-emerald)' }}>
                      {s.independentAttempts > 0 ? `${s.independentAccuracyPct}% independent` : 'Not practiced yet'}
                    </span>
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${s.independentAccuracyPct}%` }}
                    />
                  </div>
                  <div className="row-between" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    <span>
                      Independent: {s.independentCorrect}/{s.independentAttempts}
                    </span>
                    <span>
                      With hints: {s.hintedCorrect}/{s.hintedAttempts}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BACKUP & LOCAL DATA */}
      {subTab === 'backup' && (
        <div className="panel stack-lg" style={{ maxWidth: 820 }}>
          <div>
            <h3 style={{ fontSize: 22 }}>Your saved progress</h3>
            <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
              {getActiveStorageMode() === 'offline'
                ? 'This browser saves lessons, hands, notes, settings and decision practice on this device. Clearing site data removes them.'
                : 'The local server saves lessons, hands, notes, settings and decision practice in SQLite.'}
              {' '}Phone and computer saves are separate. Use a backup to move progress. Personal estimates recorded before a reveal stay in this browser.
            </p>
          </div>

          {getActiveStorageMode() === 'server' && (
            <div className="callout callout-blue mono" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{dbPath}</div>
          )}

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleDownloadExport}
              data-testid="export-backup-btn"
            >
              <Download size={16} /> Export backup (v2)
            </button>
          </div>

          <div className="panel-subtle stack-sm">
            <strong>Restore / Import from Backup JSON</strong>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Paste a version 1 or 2 backup or select a JSON file. Restoring replaces the current saved progress.
            </div>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                file.text().then(setImportText).catch(() => {});
              }}
            />
            <textarea
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste your Poker Zero backup here"
            />
            <div>
              <button
                type="button"
                className="btn btn-emerald"
                disabled={!importText.trim()}
                onClick={handleImportSubmit}
                data-testid="import-backup-btn"
              >
                <Upload size={16} /> Validate & Restore Backup
              </button>
            </div>
          </div>

          {backupStatus && (
            <div
              className={`callout ${
                backupStatus.startsWith('Import rejected') ? 'callout-coral' : 'callout-emerald'
              }`}
              style={{ fontSize: 14 }}
            >
              {backupStatus}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
