import React from 'react';
import { parseCard } from '@poker-zero/poker-engine';
import { ArrowRight, Compass, PlayCircle, RotateCcw } from 'lucide-react';
import { ResumeState } from '../api';
import { PlayingCard } from './PlayingCard';

interface WelcomeScreenProps {
  resumeState: ResumeState;
  fourColor: boolean;
  onStartFromZero: () => void;
  onResume: () => void;
  onStartDecisionPractice: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  resumeState,
  fourColor,
  onStartFromZero,
  onResume,
  onStartDecisionPractice,
}) => {
  const isReturning = resumeState.hasStarted && resumeState.routeKey !== 'welcome';

  return (
    <div style={{ maxWidth: 820, margin: '36px auto 0' }}>
      <div
        className="panel stack-lg"
        style={{
          padding: '40px 36px',
          background:
            'radial-gradient(circle at top right, rgba(25, 93, 68, 0.28), transparent 55%), var(--bg-surface)',
        }}
      >
        <div className="row-between" style={{ alignItems: 'center', gap: 28 }}>
          <div className="stack-md" style={{ flex: '1 1 380px' }}>
            <span className="badge badge-gold" style={{ width: 'fit-content' }}>
              No-Limit Texas Hold’em · Local-First Studio
            </span>
            <h1 style={{ fontSize: 38, lineHeight: 1.15 }}>
              Learn poker from absolute zero — one card at a time.
            </h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 16 }}>
              No prior rules knowledge, no charts to memorize upfront, and no account needed.
              Start with a single playing card and build up to sitting confidently at a real table.
            </p>

            <div className="row-wrap" style={{ marginTop: 8, gap: 12 }}>
              {isReturning ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={onResume}
                    data-testid="resume-btn"
                  >
                    <PlayCircle size={20} />
                    Resume: {resumeState.label}
                  </button>
                  <button
                    type="button"
                    className="btn btn-lg"
                    onClick={onStartFromZero}
                    data-testid="start-never-played"
                  >
                    <RotateCcw size={18} />
                    Revisit “I’ve never played”
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={onStartFromZero}
                  data-testid="start-never-played"
                >
                  I’ve never played
                  <ArrowRight size={20} />
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              padding: '12px 6px',
            }}
          >
            <div style={{ transform: 'rotate(-7deg)' }}>
              <PlayingCard card={parseCard('8h')} size="lg" fourColor={fourColor} highlighted />
            </div>
            <div style={{ transform: 'rotate(6deg) translateY(10px)' }}>
              <PlayingCard card={parseCard('8c')} size="lg" fourColor={fourColor} />
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Optional Mode Card below the beginner starting point */}
      <div className="panel-subtle row-between" style={{ marginTop: 14 }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>Optional Mode: Decision Practice (5 min)</strong>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Practice card probability, pricing river bets, updating from a bet, and honest decision
            review — plus an optional trading debrief.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onStartDecisionPractice}
          data-testid="welcome-decision-practice-btn"
        >
          <Compass size={15} color="var(--accent-gold)" /> Open Decision Practice
        </button>
      </div>
    </div>
  );
};
