import React from 'react';
import { HAND_WORKSHOP_ITEMS, evaluateFiveCardHand, parseCards } from '@poker-zero/poker-engine';
import { X } from 'lucide-react';
import { PlayingCard } from './PlayingCard';

interface HandReferenceDrawerProps {
  open: boolean;
  onClose: () => void;
  fourColor?: boolean;
}

const RANKED_STRONGEST_FIRST = [...HAND_WORKSHOP_ITEMS].reverse();

export const HandReferenceDrawer: React.FC<HandReferenceDrawerProps> = ({
  open,
  onClose,
  fourColor = false,
}) => {
  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Poker Hand Rankings Reference"
      onClick={onClose}
    >
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2 style={{ fontSize: 20 }}>Hand Ranking Chart</h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Strongest (#1) to Weakest (#10) · Your place is safely preserved
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close Hand Reference"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="callout callout-gold" style={{ fontSize: 13 }}>
            <strong>Quick rule:</strong> Any hand higher on this chart beats every hand below it.
            If two players share the same hand type, higher ranks and then kickers break the tie.
            All four suits are equal.
          </div>

          {RANKED_STRONGEST_FIRST.map((item, idx) => {
            const cards = parseCards(item.exampleCardIds);
            const ev = evaluateFiveCardHand(cards);
            const makingSet = new Set(ev.makingCardIds);
            return (
              <div key={item.id} className="ref-hand-row">
                <div className="row-between">
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <span className="badge badge-gold mono">#{idx + 1}</span>
                    <strong style={{ fontSize: 15 }}>{item.name}</strong>
                    {item.isRoyalFlush && (
                      <span className="badge badge-emerald" style={{ fontSize: 11 }}>
                        Ace-high Straight Flush
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  {item.oneSentenceDefinition}
                </div>
                <div className="card-row" style={{ gap: 6 }}>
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
        </div>
      </div>
    </div>
  );
};
