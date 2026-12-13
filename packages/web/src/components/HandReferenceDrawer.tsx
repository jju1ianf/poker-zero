import React, { useState } from 'react';
import { HAND_WORKSHOP_ITEMS, evaluateFiveCardHand, parseCards } from '@poker-zero/poker-engine';
import { CheckCircle2, HelpCircle, X } from 'lucide-react';
import { PlayingCard } from './PlayingCard';

interface HandReferenceDrawerProps {
  open: boolean;
  onClose: () => void;
  fourColor?: boolean;
}

const RANKED_STRONGEST_FIRST = [...HAND_WORKSHOP_ITEMS].reverse();

interface QuickComparisonQuiz {
  id: string;
  tag: string;
  question: string;
  handALabel: string;
  handACards: string[];
  handBLabel: string;
  handBCards: string[];
  winner: 'A' | 'B';
  explanation: string;
}

const BEGINNER_COMPARISONS: QuickComparisonQuiz[] = [
  {
    id: 'rank_vs_suit',
    tag: 'Rank vs. Suit',
    question: 'Which hand actually has a Pair?',
    handALabel: 'Hand A',
    handACards: ['8h', '8c', 'Kd', '4s', '2h'],
    handBLabel: 'Hand B',
    handBCards: ['Ah', 'Qh', '8h', '5h', '3c'],
    winner: 'A',
    explanation: 'Hand A has two 8s (matching ranks = One Pair). Hand B has four hearts, which is neither a pair nor a 5-card flush!',
  },
  {
    id: 'pair_vs_two_pair',
    tag: 'Pair vs. Two Pair',
    question: 'Which wins: Pair of Aces or Two Pair (4s & 2s)?',
    handALabel: 'Hand A (Pair of Aces)',
    handACards: ['As', 'Ad', 'Kc', 'Qh', '9s'],
    handBLabel: 'Hand B (Two Pair)',
    handBCards: ['4h', '4d', '2s', '2c', '7h'],
    winner: 'B',
    explanation: 'Any Two Pair beats any One Pair — even a low Two Pair beats a Pair of Aces!',
  },
  {
    id: 'straight_vs_flush',
    tag: 'Straight vs. Flush',
    question: 'Which beats which: 5 in a row or 5 of the same suit?',
    handALabel: 'Hand A (Straight)',
    handACards: ['9c', '8d', '7h', '6s', '5c'],
    handBLabel: 'Hand B (Flush)',
    handBCards: ['Jh', '9h', '6h', '4h', '2h'],
    winner: 'B',
    explanation: 'A Flush (5 matching suits, gaps allowed) always ranks above a Straight (5 consecutive ranks, mixed suits allowed).',
  },
  {
    id: 'shared_board_pair',
    tag: 'Shared Board Pair',
    question: 'Both players share the pair of Kings on the board. Who wins?',
    handALabel: 'Player A',
    handACards: ['Kd', 'Kc', 'As', '9h', '4c'],
    handBLabel: 'Player B',
    handBCards: ['Kd', 'Kc', 'Qh', '9h', '4c'],
    winner: 'A',
    explanation: 'When both players share the same pair on the board, the highest remaining card (the kicker) breaks the tie: Ace beats Queen!',
  },
];

export const HandReferenceDrawer: React.FC<HandReferenceDrawerProps> = ({
  open,
  onClose,
  fourColor = false,
}) => {
  const [activeTab, setActiveTab] = useState<'chart' | 'compare'>('chart');
  const [quizIdx, setQuizIdx] = useState(0);
  const [picked, setPicked] = useState<'A' | 'B' | null>(null);

  if (!open) return null;

  const quiz = BEGINNER_COMPARISONS[quizIdx % BEGINNER_COMPARISONS.length];

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Poker Hand Rankings Reference"
      onClick={onClose}
    >
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-handle" aria-hidden="true" />
        <div className="drawer-header">
          <div>
            <h2 style={{ fontSize: 19 }}>Hand Rankings</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Strongest (#1) to Weakest (#10) · Your hand stays safe
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost touch-target"
            onClick={onClose}
            aria-label="Close Hand Reference"
            data-testid="close-hand-ref-btn"
          >
            <X size={20} />
          </button>
        </div>

        {/* One-thumb mode toggle: Chart vs. Interactive Comparisons */}
        <div className="drawer-tabs">
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'chart' ? 'btn-primary' : ''}`}
            style={{ flex: 1, minHeight: 40 }}
            onClick={() => setActiveTab('chart')}
            data-testid="hand-ref-tab-chart"
          >
            All 10 Hands
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'compare' ? 'btn-primary' : ''}`}
            style={{ flex: 1, minHeight: 40 }}
            onClick={() => setActiveTab('compare')}
            data-testid="hand-ref-tab-compare"
          >
            <HelpCircle size={14} /> Try a Comparison
          </button>
        </div>

        <div className="drawer-body">
          {activeTab === 'chart' ? (
            <>
              <div className="callout callout-gold" style={{ fontSize: 12.5, padding: '9px 11px' }}>
                <strong>Rule:</strong> Higher on this list wins. All four suits are equal. Tap{' '}
                <strong>Try a Comparison</strong> above to test tricky spots.
              </div>

              {RANKED_STRONGEST_FIRST.map((item, idx) => {
                const cards = parseCards(item.exampleCardIds);
                const ev = evaluateFiveCardHand(cards);
                const makingSet = new Set(ev.makingCardIds);
                return (
                  <div key={item.id} className="ref-hand-row">
                    <div className="row-between">
                      <div className="row-wrap" style={{ gap: 7 }}>
                        <span className="badge badge-gold mono">#{idx + 1}</span>
                        <strong style={{ fontSize: 14.5 }}>{item.name}</strong>
                        {item.isRoyalFlush && (
                          <span className="badge badge-emerald" style={{ fontSize: 10.5 }}>
                            Ace-high SF
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      {item.oneSentenceDefinition}
                    </div>
                    <div className="board-five-row" style={{ gap: 4, justifyContent: 'flex-start' }}>
                      {ev.cards.map((c) => (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="xs"
                          fourColor={fourColor}
                          highlighted={makingSet.has(c.id)}
                          dimmed={!makingSet.has(c.id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="stack-md" data-testid="hand-ref-comparison-quiz">
              <div className="row-wrap" style={{ gap: 6 }}>
                {BEGINNER_COMPARISONS.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`btn btn-sm ${quizIdx === i ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setQuizIdx(i);
                      setPicked(null);
                    }}
                  >
                    {q.tag}
                  </button>
                ))}
              </div>

              <strong style={{ fontSize: 15.5 }}>{quiz.question}</strong>

              {(['A', 'B'] as const).map((side) => {
                const cards = parseCards(side === 'A' ? quiz.handACards : quiz.handBCards);
                const label = side === 'A' ? quiz.handALabel : quiz.handBLabel;
                return (
                  <button
                    key={side}
                    type="button"
                    className={`ref-hand-row ${picked === side ? (quiz.winner === side ? 'callout-emerald' : 'callout-coral') : ''}`}
                    style={{ textAlign: 'left', color: 'var(--text-primary)', width: '100%' }}
                    onClick={() => setPicked(side)}
                    data-testid={`hand-ref-pick-${side}`}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: 14 }}>{label}</strong>
                      {picked && quiz.winner === side && (
                        <span className="badge badge-emerald">
                          <CheckCircle2 size={12} /> Winner
                        </span>
                      )}
                    </div>
                    <div className="board-five-row" style={{ gap: 4, justifyContent: 'flex-start' }}>
                      {cards.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                      ))}
                    </div>
                  </button>
                );
              })}

              {picked && (
                <div
                  className={`callout ${picked === quiz.winner ? 'callout-emerald' : 'callout-gold'} stack-sm`}
                  style={{ fontSize: 13.5 }}
                  data-testid="hand-ref-quiz-feedback"
                >
                  <strong>{picked === quiz.winner ? 'Spot on!' : 'Good one to see!'}</strong>
                  <div>{quiz.explanation}</div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: 'fit-content' }}
                    onClick={() => {
                      setQuizIdx((i) => (i + 1) % BEGINNER_COMPARISONS.length);
                      setPicked(null);
                    }}
                  >
                    Try next comparison →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
