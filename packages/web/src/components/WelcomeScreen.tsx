import React from 'react';
import { DrillCategory, MistakePatternSummary, parseCard } from '@poker-zero/poker-engine';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Compass,
  Dumbbell,
  PlayCircle,
  RotateCcw,
  Target,
} from 'lucide-react';
import { ResumeState, getActiveStorageMode } from '../api';
import { PlayingCard } from './PlayingCard';

interface WelcomeScreenProps {
  resumeState: ResumeState;
  fourColor: boolean;
  mistakePatterns: MistakePatternSummary[];
  handsPlayed: number;
  lessonsCompleted: number;
  onLive: () => void;
  onStartFromZero: () => void;
  onResume: () => void;
  onLaunchMistakeDrill: (category: DrillCategory, focusTag?: string) => void;
  onStartWouldYouCall: () => void;
  onStartQuickTable: () => void;
  onOpenStudyGuide: () => void;
  onOpenOddsLab: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  resumeState,
  fourColor,
  mistakePatterns,
  handsPlayed,
  lessonsCompleted,
  onLive,
  onStartFromZero,
  onResume,
  onLaunchMistakeDrill,
  onStartWouldYouCall,
  onStartQuickTable,
  onOpenStudyGuide,
  onOpenOddsLab,
}) => {
  const isReturning = resumeState.hasStarted && resumeState.routeKey !== 'welcome';
  const topPattern = mistakePatterns[0] ?? null;
  const primaryResumeVerb =
    resumeState.section === 'play'
      ? 'Resume hand'
      : resumeState.section === 'drills'
        ? 'Continue practice'
        : 'Continue lesson';

  return (
    <div className="welcome-wrap">
      <div className="panel welcome-hero stack-md">
        <div className="welcome-hero-grid">
          <div className="stack-sm" style={{ flex: '1 1 320px' }}>
            <span className="section-eyebrow">No-Limit Texas Hold’em</span>

            {!isReturning ? (
              <>
                <h1 className="welcome-title">Your first hand</h1>
                <p className="welcome-sub">
                  Start with two cards. Find a pair, then decide whether to call a bet.
                </p>
                <div className="welcome-cta-stack">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg touch-target-lg"
                    onClick={onStartFromZero}
                    data-testid="start-never-played"
                    style={{ width: '100%' }}
                  >
                    Play my first hand
                    <ArrowRight size={20} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <h1 className="welcome-title">Back at the table.</h1>
                <p className="welcome-sub" data-testid="welcome-resume-location">
                  {getActiveStorageMode()==='offline'?'Saved on this device':'Saved on the local server'}
                </p>
                <div className="welcome-cta-stack">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg touch-target-lg"
                    onClick={onResume}
                    data-testid="resume-btn"
                    style={{ width: '100%' }}
                  >
                    <PlayCircle size={20} />
                    {primaryResumeVerb} · {resumeState.label}
                  </button>

                  <div className="welcome-secondary-row">
                    <button
                      type="button"
                      className="btn touch-target"
                      onClick={onStartQuickTable}
                      data-testid="welcome-play-table-btn"
                      style={{ flex: 1 }}
                    >
                      Play a hand
                    </button>
                    <button
                      type="button"
                      className="btn touch-target"
                      onClick={onStartFromZero}
                      data-testid="start-never-played"
                      style={{ flex: 1 }}
                    >
                      <RotateCcw size={16} />
                      First lesson
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="welcome-cards-preview" aria-hidden="true">
            <PlayingCard card={parseCard('8h')} size="md" fourColor={fourColor} highlighted />
            <PlayingCard card={parseCard('8c')} size="md" fourColor={fourColor} />
          </div>
        </div>
      </div>

      <button className="live-link" data-testid="welcome-live" onClick={onLive}>
        <span className="live-chip">$1/$2</span>
        <span><strong>Live table simulator</strong><small>Nine seats · Optional instructor</small></span>
        <ArrowRight size={18} />
      </button>

      {/* Commute Study & Math Quick Strip (Position, Fold/Call/Raise, Odds & EV Lab) */}
      <div className="welcome-quick-grid">
        <button
          type="button"
          className="welcome-quick-tile"
          onClick={onOpenStudyGuide}
          data-testid="welcome-study-guide-btn"
        >
          <div className="row-between">
            <span className="section-eyebrow">
              <BookOpen size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Playbook
            </span>
            <ArrowRight size={15} color="var(--text-muted)" />
          </div>
          <strong>Position &amp; Fold / Call / Raise</strong>
          <span>Learn where you sit, turn order, and the 4-step decision checklist.</span>
        </button>

        <button
          type="button"
          className="welcome-quick-tile"
          onClick={onOpenOddsLab}
          data-testid="welcome-odds-lab-btn"
        >
          <div className="row-between">
            <span className="section-eyebrow">
              <Calculator size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Odds Lab
            </span>
            <ArrowRight size={15} color="var(--text-muted)" />
          </div>
          <strong>Draw Hit %, Call EV &amp; Bet Sizing</strong>
          <span>Practice outs, Rule of 4 &amp; 2, call pricing, and bluff fold equity.</span>
        </button>
      </div>

      {/* Returning-player Mistake-Driven 3-Minute Drill Card (grounded in saved attempts) */}
      {isReturning && topPattern && (
        <div
          className="panel-subtle stack-sm"
          style={{ borderColor: 'rgba(229, 99, 83, 0.42)' }}
          data-testid="welcome-mistake-action"
        >
          <div className="row-between">
            <span className="badge badge-coral">
              <Target size={13} /> 3-Min Focus From Your History
            </span>
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 600 }}>{topPattern.message}</div>
          <button
            type="button"
            className="btn btn-emerald touch-target"
            onClick={() => onLaunchMistakeDrill(topPattern.recommendedDrillCategory, topPattern.focusTag)}
            data-testid="welcome-mistake-drill-btn"
            style={{ width: '100%' }}
          >
            <Dumbbell size={16} /> Try 3 fresh spots like this →
          </button>
        </div>
      )}

      {/* Discoverable "Would you call?" Decision-Making Card — shown for returning players */}
      {isReturning && (handsPlayed > 0 || lessonsCompleted > 0 || resumeState.hasStarted) && (
        <div
          className="panel-subtle row-between"
          style={{ borderColor: 'rgba(217, 164, 65, 0.35)' }}
          data-testid="welcome-would-you-call-card"
        >
          <div className="stack-sm" style={{ gap: 2, flex: '1 1 220px' }}>
            <strong style={{ fontSize: 15 }}>Would you call? (3 min)</strong>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Practice pricing a river call, reading an opponent’s bet, and reviewing decisions
              before knowing how they ended.
            </div>
          </div>
          <button
            type="button"
            className="btn touch-target"
            onClick={onStartWouldYouCall}
            data-testid="welcome-decision-practice-btn"
          >
            <Compass size={16} color="var(--accent-gold)" /> Start 3-min drill
          </button>
        </div>
      )}
    </div>
  );
};
