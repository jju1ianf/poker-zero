import React from 'react';
import { DrillCategory, MistakePatternSummary, parseCard } from '@poker-zero/poker-engine';
import { ArrowRight, Compass, Dumbbell, PlayCircle, RotateCcw, Target } from 'lucide-react';
import { ResumeState } from '../api';
import { PlayingCard } from './PlayingCard';

interface WelcomeScreenProps {
  resumeState: ResumeState;
  fourColor: boolean;
  mistakePatterns: MistakePatternSummary[];
  handsPlayed: number;
  lessonsCompleted: number;
  onStartFromZero: () => void;
  onResume: () => void;
  onLaunchMistakeDrill: (category: DrillCategory, focusTag?: string) => void;
  onStartWouldYouCall: () => void;
  onStartQuickTable: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  resumeState,
  fourColor,
  mistakePatterns,
  handsPlayed,
  lessonsCompleted,
  onStartFromZero,
  onResume,
  onLaunchMistakeDrill,
  onStartWouldYouCall,
  onStartQuickTable,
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
      <div
        className="panel welcome-hero stack-md"
        style={{
          background:
            'radial-gradient(circle at top right, rgba(25, 93, 68, 0.34), transparent 62%), var(--bg-surface)',
        }}
      >
        <div className="welcome-hero-grid">
          <div className="stack-sm" style={{ flex: '1 1 320px' }}>
            <span className="badge badge-gold" style={{ width: 'fit-content' }}>
              No-Limit Texas Hold’em · Beginner First
            </span>

            {!isReturning ? (
              <>
                <h1 className="welcome-title">Learn poker on the felt, one card at a time.</h1>
                <p className="welcome-sub">
                  No rules to memorize upfront. Start with two cards on the table and play your
                  first guided hand in under five minutes.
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
                <h1 className="welcome-title">Welcome back to the table.</h1>
                <p className="welcome-sub" data-testid="welcome-resume-location">
                  Picked up where you left off: <strong>{resumeState.label}</strong>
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
                    {primaryResumeVerb}: {resumeState.label}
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
            <div style={{ transform: 'rotate(-7deg)' }}>
              <PlayingCard card={parseCard('8h')} size="md" fourColor={fourColor} highlighted />
            </div>
            <div style={{ transform: 'rotate(6deg) translateY(8px)' }}>
              <PlayingCard card={parseCard('8c')} size="md" fourColor={fourColor} />
            </div>
          </div>
        </div>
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

      {/* Discoverable "Would you call?" Decision-Making Card — shown only for returning/graduated players so first-hand stays pure! */}
      {isReturning && (handsPlayed > 0 || lessonsCompleted > 0 || resumeState.hasStarted) && (
        <div
          className="panel-subtle row-between"
          style={{ borderColor: 'rgba(235, 178, 68, 0.35)' }}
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
