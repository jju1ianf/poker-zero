import React, { useCallback, useEffect, useState } from 'react';
import { LIVE_ID, DecisionExerciseType, DrillCategory } from '@poker-zero/poker-engine';
import {
  BookOpen,
  Calculator,
  Dumbbell,
  GraduationCap,
  HelpCircle,
  History,
  Play,
  Settings,
  X,
} from 'lucide-react';
import { BootstrapData, ClientTableView, LessonProgressRow, api } from './api';
import { BeyondRulesView } from './components/BeyondRulesView';
import { DrillsView, DrillCheckpoint } from './components/DrillsView';
import { FirstSessionLesson } from './components/FirstSessionLesson';
import { GlossaryProvider } from './components/GlossaryTerm';
import { HandReferenceDrawer } from './components/HandReferenceDrawer';
import { HandWorkshop } from './components/HandWorkshop';
import { OddsEvLabView } from './components/OddsEvLabView';
import { OddsLabTab, PokerStudyGuideView } from './components/PokerStudyGuideView';
import { PokerTableView } from './components/PokerTableView';
import { ReviewView } from './components/ReviewView';
import type { WouldYouCallTab } from './components/WouldYouCallView';
import { LiveTable } from './components/LiveTable';
import { WelcomeScreen } from './components/WelcomeScreen';

type MainSection = 'welcome' | 'learn' | 'play' | 'odds' | 'drills' | 'review';
type LearnSubSection = 'first_session' | 'hand_workshop' | 'study_guide' | 'beyond_rules';

export const App: React.FC = () => {
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [section, setSection] = useState<MainSection>('welcome');
  const [learnSub, setLearnSub] = useState<LearnSubSection>('first_session');
  const [studyLesson, setStudyLesson] = useState<string>();
  const [studyInitialModId, setStudyInitialModId] = useState<string | undefined>(undefined);
  const [oddsLabTab, setOddsLabTab] = useState<OddsLabTab>('draws');
  const liveOpened = React.useRef(false);
  const lastTable = React.useRef<Pick<ClientTableView,'tableId'|'mode'> | null>(null);
  const [activeTableId, setActiveTableId] = useState<string>('guided-main');
  const [activeTableMode, setActiveTableMode] = useState<'guided' | 'independent' | 'branched'>('guided');
  const [reviewHandId, setReviewHandId] = useState<string | null>(null);
  const [reviewSubTab, setReviewSubTab] = useState<'hands' | 'decisions' | 'skills' | 'backup'>('hands');
  const [drillLaunch, setDrillLaunch] = useState<{
    mode?: 'drills' | 'decision_practice' | 'would_you_call';
    checkpoint?: DrillCheckpoint;
    callTab?: WouldYouCallTab;
    decisionExercise?: DecisionExerciseType;
    decisionSessionId?: string;
    category?: DrillCategory;
    focusTag?: string;
  }>({});

  const [handRefOpen, setHandRefOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    const showError = (e: Event) => setSaveError((e as CustomEvent<string>).detail);
    window.addEventListener('poker-storage-error', showError);
    return () => window.removeEventListener('poker-storage-error', showError);
  }, []);
  React.useLayoutEffect(() => {
    // Drills can restore a graded answer and scroll its feedback above the bottom tabs.
    if (section !== 'drills') window.scrollTo(0, 0);
  }, [section, learnSub]);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      setBoot(data);
      setLoadError(null);
      return data;
    } catch (err) {
      setLoadError((err as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    loadBootstrap().then((data) => {
      if (!data) return;
      setSection('welcome');
    });
  }, [loadBootstrap]);

  // Global `?` shortcut for Hand Reference Drawer (preserves exact place & unfinished decisions!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setHandRefOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setHandRefOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateSetting = async (patch: Record<string, unknown>) => {
    const updated = await api.updateSettings(patch);
    setBoot((prev) => (prev ? { ...prev, settings: updated } : prev));
  };

  const handleLessonProgressSaved = (row: LessonProgressRow) => {
    setBoot((prev) => {
      if (!prev) return prev;
      const others = prev.lessonProgress.filter((l) => l.lessonId !== row.lessonId);
      return { ...prev, lessonProgress: [...others, row] };
    });
  };

  const handleStartNeverPlayed = () => {
    setSection('learn');
    setLearnSub('first_session');
  };

  const openLive = () => {
    setActiveTableId(LIVE_ID);
    setActiveTableMode('independent');
    setSection('play');
    window.scrollTo(0,0);
  };

  const handleResume = () => {
    if (!boot) return;
    const rs = boot.resumeState;
    if (rs.section === 'play') {
      const tid = String(rs.stateJson?.tableId ?? rs.routeKey ?? 'guided-main');
      const m = (rs.stateJson?.mode as 'guided' | 'independent' | 'branched') ?? 'guided';
      setActiveTableId(tid);
      setActiveTableMode(m);
      setSection('play');
      return;
    }
    if (rs.routeKey === 'odds') {
      setOddsLabTab((rs.stateJson?.tab as OddsLabTab) ?? 'draws');
      setSection('odds');
      return;
    }
    if (rs.section === 'drills') {
      if (rs.routeKey === 'would_you_call') {
        setDrillLaunch({mode:'would_you_call', callTab:rs.stateJson?.tab as WouldYouCallTab});
        setSection('drills');
        return;
      }
      if (rs.routeKey === 'decision_practice' || rs.stateJson?.mode === 'decision_practice') {
        setDrillLaunch({
          mode: 'decision_practice',
          decisionSessionId: rs.stateJson?.sessionId ? String(rs.stateJson.sessionId) : undefined,
        });
        setSection('drills');
        return;
      }
      const cat = rs.stateJson?.category as DrillCategory | undefined;
      const ft = rs.stateJson?.focusTag as string | undefined;
      setDrillLaunch({ mode:'drills', category:cat, focusTag:ft, checkpoint:rs.stateJson?.checkpoint as DrillCheckpoint | undefined });
      setSection('drills');
      return;
    }
    if (rs.section === 'review') {
      setSection('review');
      return;
    }
    setSection('learn');
    if (rs.routeKey === 'hand_workshop') setLearnSub('hand_workshop');
    else if (rs.routeKey === 'study_guide') {
      setStudyInitialModId(String(rs.stateJson?.moduleId ?? ''));
      setStudyLesson(String(rs.stateJson?.lessonId ?? ''));
      setLearnSub('study_guide');
    }
    else if (rs.routeKey.startsWith('beyond_')) setLearnSub('beyond_rules');
    else setLearnSub('first_session');
  };

  const handleStartGuidedRoundWithRef = async () => {
    await api.startTable({
      mode: 'guided',
      tableId: 'guided-main',
      scenarioId: 'guided_hu_showdown',
      openHandRefInitially: true,
    });
    setActiveTableId('guided-main');
    setActiveTableMode('guided');
    setSection('play');
    setHandRefOpen(true);
  };

  const handleBranchCreated = (branched: ClientTableView) => {
    setActiveTableId(branched.tableId);
    setActiveTableMode('branched');
    setSection('play');
  };

  if (loadError) {
    return (
      <div style={{ maxWidth: 620, margin: '60px auto', padding: 24 }} className="panel stack-md">
        <h2>Could not open your progress</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{loadError}</p>
        <button type="button" className="btn btn-primary" onClick={() => loadBootstrap()}>
          Retry
        </button>
      </div>
    );
  }

  if (!boot) {
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', textAlign: 'center' }} className="panel">
        Loading Poker Zero…
      </div>
    );
  }

  const { settings } = boot;
  const firstSessionProgress = boot.lessonProgress.find((l) => l.lessonId === 'first_session');

  return (
    <GlossaryProvider>
      <div className={`app-shell ${settings.reducedMotion ? 'reduced-motion' : ''}`}>
        {saveError && <div role="alert" className="save-alert">
          {saveError}<button className="btn" onClick={() => setSaveError('')}>Dismiss</button>
        </div>}
        {/* Top Bar (Nav stays inline on desktop, docks cleanly at bottom on iPhone!) */}
        <header className="topbar">
          <button
            type="button"
            className="brand"
            onClick={() => {
              loadBootstrap().catch(() => {});
              setSection('welcome');
            }}
          >
            <span className="brand-mark">♠</span>
            <span className="brand-title">Poker Zero</span>
          </button>

          <nav className="nav-tabs" aria-label="Main sections">
            <button
              type="button"
              className={`nav-tab ${section === 'learn' ? 'active' : ''}`}
              onClick={() => setSection('learn')}
              data-testid="nav-learn"
            >
              <GraduationCap size={17} /> <span>Learn</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${section === 'play' ? 'active' : ''}`}
              onClick={() => {
                if (lastTable.current) {
                  setActiveTableId(lastTable.current.tableId);
                  setActiveTableMode(lastTable.current.mode);
                }
                setSection('play');
              }}
              data-testid="nav-play"
            >
              <Play size={17} /> <span>Play</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${section === 'odds' ? 'active' : ''}`}
              onClick={() => setSection('odds')}
              data-testid="nav-odds"
            >
              <Calculator size={17} /> <span>Odds</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${section === 'drills' ? 'active' : ''}`}
              onClick={() => setSection('drills')}
              data-testid="nav-drills"
            >
              <Dumbbell size={17} /> <span>Drills</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${section === 'review' ? 'active' : ''}`}
              onClick={() => {
                setSection('review');
                loadBootstrap().catch(() => {});
              }}
              data-testid="nav-review"
            >
              <History size={17} /> <span>Review</span>
            </button>
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setHandRefOpen(true)}
              data-testid="open-hand-ref-btn"
              title="Open Hand Ranking Reference (?)"
            >
              <BookOpen size={15} color="var(--accent-gold)" />
              <span className="hand-ref-label">Hands</span>
              <span className="kbd">?</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-label="Settings"
              data-testid="open-settings-btn"
            >
              <Settings size={17} />
            </button>
          </div>
        </header>

        {/* Settings Dropdown Panel */}
        {settingsOpen && (
          <div
            className="glossary-popover-backdrop"
            onClick={() => setSettingsOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Preferences"
          >
            <div className="glossary-popover-card stack-md" onClick={(e) => e.stopPropagation()}>
              <div className="row-between">
                <h3 style={{ fontSize: 20 }}>Display &amp; Table Preferences</h3>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSettingsOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <label className="row-between" style={{ cursor: 'pointer', fontSize: 14.5 }}>
                <span>Reduce / disable animations</span>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={(e) => updateSetting({ reducedMotion: e.target.checked })}
                  data-testid="setting-reduced-motion"
                />
              </label>
              <label className="row-between" style={{ cursor: 'pointer', fontSize: 14.5 }}>
                <span>4-color deck (blue ♦, green ♣)</span>
                <input
                  type="checkbox"
                  checked={settings.fourColorDeck}
                  onChange={(e) => updateSetting({ fourColorDeck: e.target.checked })}
                  data-testid="setting-four-color"
                />
              </label>
              <label className="row-between" style={{ cursor: 'pointer', fontSize: 14.5 }}>
                <span>Speak card names aloud when tapped</span>
                <input
                  type="checkbox"
                  checked={settings.speakCards}
                  onChange={(e) => updateSetting({ speakCards: e.target.checked })}
                />
              </label>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                <HelpCircle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Preferences are saved locally ({boot.dbPath}).
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="main-content">
          {section === 'welcome' && (
            <WelcomeScreen
              onLive={openLive}
              resumeState={boot.resumeState}
              fourColor={settings.fourColorDeck}
              mistakePatterns={boot.analytics.mistakePatterns}
              handsPlayed={boot.analytics.totals.handsPlayed}
              lessonsCompleted={boot.analytics.totals.lessonsCompleted}
              onStartFromZero={handleStartNeverPlayed}
              onResume={handleResume}
              onLaunchMistakeDrill={(category, focusTag) => {
                setDrillLaunch({ mode: 'drills', category, focusTag });
                setSection('drills');
              }}
              onStartWouldYouCall={() => {
                setDrillLaunch({ mode: 'would_you_call' });
                setSection('drills');
              }}
              onStartQuickTable={() => {
                setActiveTableId('guided-main');
                setActiveTableMode('guided');
                setSection('play');
              }}
              onOpenStudyGuide={() => {
                setLearnSub('study_guide');
                setSection('learn');
              }}
              onOpenOddsLab={() => {
                setOddsLabTab('draws');
                setSection('odds');
              }}
            />
          )}

          {section === 'learn' && (
            <div className="stack-md">
              <div className="learn-sub-strip">
                <button
                  type="button"
                  className={`btn btn-sm ${learnSub === 'first_session' ? 'btn-primary' : ''}`}
                  onClick={() => setLearnSub('first_session')}
                  data-testid="learn-sub-first-session"
                >
                  First hand
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${learnSub === 'hand_workshop' ? 'btn-primary' : ''}`}
                  onClick={() => setLearnSub('hand_workshop')}
                  data-testid="learn-sub-workshop"
                >
                  Hands
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${learnSub === 'study_guide' ? 'btn-primary' : ''}`}
                  onClick={() => setLearnSub('study_guide')}
                  data-testid="learn-sub-study-guide"
                >
                  Playbook
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${learnSub === 'beyond_rules' ? 'btn-primary' : ''}`}
                  onClick={() => setLearnSub('beyond_rules')}
                  data-testid="learn-sub-beyond"
                >
                  Live $1/$2
                </button>
              </div>

              {learnSub === 'first_session' && (
                <FirstSessionLesson
                  initialProgress={firstSessionProgress}
                  fourColor={settings.fourColorDeck}
                  speakCards={settings.speakCards}
                  onProgressSaved={handleLessonProgressSaved}
                  onGoToWorkshop={() => setLearnSub('hand_workshop')}
                  onStartGuidedRoundWithRef={handleStartGuidedRoundWithRef}
                  onOpenHandReference={() => setHandRefOpen(true)}
                />
              )}

              {learnSub === 'hand_workshop' && (
                <HandWorkshop
                  initialSelection={boot.resumeState.routeKey === 'hand_workshop' ? boot.resumeState.stateJson : undefined}
                  lessonProgress={boot.lessonProgress}
                  fourColor={settings.fourColorDeck}
                  speakCards={settings.speakCards}
                  onProgressSaved={handleLessonProgressSaved}
                  onStartGuidedRound={() => {
                    setActiveTableId('guided-main');
                    setActiveTableMode('guided');
                    setSection('play');
                  }}
                />
              )}

              {learnSub === 'study_guide' && (
                <PokerStudyGuideView
                  key={studyInitialModId ?? 'default'}
                  initialLessonId={studyLesson}
                  initialModuleId={studyInitialModId}
                  lessonProgress={boot.lessonProgress}
                  onProgressSaved={handleLessonProgressSaved}
                  onOpenOddsLab={(tab) => {
                    setOddsLabTab(tab);
                    setSection('odds');
                  }}
                  onGoToTable={() => {
                    setActiveTableId('guided-main');
                    setActiveTableMode('guided');
                    setSection('play');
                  }}
                />
              )}

              {learnSub === 'beyond_rules' && (
                <><button type="button" className="btn btn-emerald touch-target" data-testid="learn-live" onClick={openLive}>Play the $1/$2 simulator</button>
                <BeyondRulesView
                  initialModule={boot.resumeState.routeKey.startsWith('beyond_') ? boot.resumeState.stateJson?.moduleId as string : undefined}
                  lessonProgress={boot.lessonProgress}
                  fourColor={settings.fourColorDeck}
                  onProgressSaved={handleLessonProgressSaved}
                />
                </>
              )}
            </div>
          )}

          {section==='play' && activeTableId===LIVE_ID && (
            <LiveTable
              returning={boot.activeTables.some(t=>t.tableId===LIVE_ID)||liveOpened.current}
              settings={settings}
              onOpen={()=>{liveOpened.current=true;lastTable.current={tableId:LIVE_ID,mode:'independent'};}}
              onExit={()=>{setActiveTableId('guided-main'); setActiveTableMode('guided');window.scrollTo(0,0);}}
              onReview={(id)=>{setReviewSubTab('hands');setReviewHandId(id);setSection('review');}}
            />
          )}

          {section === 'play' && activeTableId!==LIVE_ID && (
            <PokerTableView
              onLive={openLive}
              onTableChange={({tableId,mode}) => { lastTable.current = {tableId,mode}; }}
              initialTableId={activeTableId}
              initialMode={activeTableMode}
              fourColor={settings.fourColorDeck}
              speakCards={settings.speakCards}
              defaultSmallBlind={settings.defaultSmallBlind}
              defaultBigBlind={settings.defaultBigBlind}
              defaultSeatCount={settings.defaultSeatCount}
              onInspectInReplayer={(hid) => {
                setReviewHandId(hid);
                setSection('review');
              }}
              onOpenHandReference={() => setHandRefOpen(true)}
              onOpenStreetPlaybook={() => {
                setStudyLesson(undefined);
                setStudyInitialModId('pmod_street_flow');
                setLearnSub('study_guide');
                setSection('learn');
              }}
            />
          )}

          {section === 'odds' && (
            <OddsEvLabView
              key={oddsLabTab}
              initialTab={oddsLabTab}
              fourColor={settings.fourColorDeck}
              speakCards={settings.speakCards}
              onAttemptRecorded={() => {
                loadBootstrap().catch(() => {});
              }}
              onOpenStudyGuide={() => {
                setLearnSub('study_guide');
                setSection('learn');
              }}
              onGoToTable={() => {
                setActiveTableId('guided-main');
                setActiveTableMode('guided');
                setSection('play');
              }}
            />
          )}

          {section === 'drills' && (
            <DrillsView
              initialMode={drillLaunch.mode ?? 'drills'}
              checkpoint={drillLaunch.checkpoint}
              initialCallTab={drillLaunch.callTab}
              initialDecisionExercise={drillLaunch.decisionExercise}
              initialDecisionSessionId={drillLaunch.decisionSessionId}
              initialCategory={drillLaunch.category}
              initialFocusTag={drillLaunch.focusTag}
              fourColor={settings.fourColorDeck}
              speakCards={settings.speakCards}
              onAttemptRecorded={() => {
                loadBootstrap().catch(() => {});
              }}
              onGoToReviewDecisions={() => {
                setReviewSubTab('decisions');
                setSection('review');
              }}
              onGoToTable={() => {
                setActiveTableId('guided-main');
                setActiveTableMode('guided');
                setSection('play');
              }}
            />
          )}

          {section === 'review' && (
            <ReviewView
              initialHandId={reviewHandId}
              initialSubTab={reviewSubTab}
              fourColor={settings.fourColorDeck}
              dbPath={boot.dbPath}
              onBranchCreated={handleBranchCreated}
              onLaunchTargetedDrill={(category, focusTag) => {
                setDrillLaunch({ mode: 'drills', category, focusTag });
                setSection('drills');
              }}
              onLaunchDecisionPractice={(exercise) => {
                setDrillLaunch({ mode: 'decision_practice', decisionExercise: exercise });
                setSection('drills');
              }}
              onDataImported={() => {
                loadBootstrap().catch(() => {});
              }}
            />
          )}
        </main>

        {/* Persistent Non-Destructive Hand Reference Drawer */}
        <HandReferenceDrawer
          open={handRefOpen}
          onClose={() => setHandRefOpen(false)}
          fourColor={settings.fourColorDeck}
        />
      </div>
    </GlossaryProvider>
  );
};
