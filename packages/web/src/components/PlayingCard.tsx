import React from 'react';
import { Card, Suit, describeCardPlain, rankDisplay } from '@poker-zero/poker-engine';

export function SuitIcon({
  suit,
  size = 18,
  color,
}: {
  suit: Suit;
  size?: number;
  color: string;
}) {
  switch (suit) {
    case 'spades':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
          <path d="M12 2C9 6.5 3.5 10.2 3.5 14.5C3.5 17.4 5.7 19.3 8.1 19.3C9.5 19.3 10.6 18.7 11.2 17.8C11.1 19.7 10.4 21.1 8.8 22H15.2C13.6 21.1 12.9 19.7 12.8 17.8C13.4 18.7 14.5 19.3 15.9 19.3C18.3 19.3 20.5 17.4 20.5 14.5C20.5 10.2 15 6.5 12 2Z" />
        </svg>
      );
    case 'hearts':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
          <path d="M12 21.4L10.6 20.1C5.4 15.4 2 12.3 2 8.4C2 5.3 4.4 3 7.5 3C9.2 3 10.9 3.8 12 5.1C13.1 3.8 14.8 3 16.5 3C19.6 3 22 5.3 22 8.4C22 12.3 18.6 15.4 13.4 20.1L12 21.4Z" />
        </svg>
      );
    case 'diamonds':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
          <path d="M12 2L20.5 12L12 22L3.5 12L12 2Z" />
        </svg>
      );
    case 'clubs':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
          <path d="M12 2.5C9.5 2.5 7.5 4.5 7.5 7C7.5 8.2 8 9.3 8.8 10.1C8.3 9.9 7.8 9.8 7.2 9.8C4.8 9.8 2.8 11.7 2.8 14.1C2.8 16.5 4.8 18.4 7.2 18.4C9 18.4 10.5 17.3 11.2 15.8C11.1 18.2 10.5 20.2 8.8 21.8H15.2C13.5 20.2 12.9 18.2 12.8 15.8C13.5 17.3 15 18.4 16.8 18.4C19.2 18.4 21.2 16.5 21.2 14.1C21.2 11.7 19.2 9.8 16.8 9.8C16.2 9.8 15.7 9.9 15.2 10.1C16 9.3 16.5 8.2 16.5 7C16.5 4.5 14.5 2.5 12 2.5Z" />
        </svg>
      );
  }
}

export function getSuitDisplayColor(suit: Suit, fourColor = false): string {
  if (fourColor) {
    if (suit === 'hearts') return 'var(--suit-red)';
    if (suit === 'diamonds') return 'var(--suit-blue)';
    if (suit === 'clubs') return 'var(--suit-green)';
    return 'var(--suit-black)';
  }
  return suit === 'hearts' || suit === 'diamonds' ? 'var(--suit-red)' : 'var(--suit-black)';
}

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  fourColor?: boolean;
  highlighted?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  badge?: string;
  onClick?: () => void;
  speakOnTap?: boolean;
  onDescribe?: (plainText: string) => void;
  highlightRank?: boolean;
  highlightSuit?: boolean;
}

/**
 * Clean non-overlapping card metrics (inspired by Jumbo-Index pro poker cards).
 * Notice: NO absolutely-positioned center pip colliding with corner pips!
 * - xs / sm / md use a single crisp top-left jumbo rank+suit + clean bottom-right center emblem in normal flex flow.
 * - lg / xl use a clean 3-zone flex layout (top corner, dedicated middle emblem row, bottom corner) so pips NEVER collide.
 */
const SIZE_METRICS = {
  xs: { rankPx: 14, cornerSuit: 10, centerSuit: 16 },
  sm: { rankPx: 17, cornerSuit: 11, centerSuit: 22 },
  md: { rankPx: 20, cornerSuit: 12, centerSuit: 26 },
  lg: { rankPx: 24, cornerSuit: 15, centerSuit: 36 },
  xl: { rankPx: 32, cornerSuit: 20, centerSuit: 54 },
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  fourColor = false,
  highlighted = false,
  selected = false,
  dimmed = false,
  badge,
  onClick,
  speakOnTap = false,
  onDescribe,
  highlightRank = false,
  highlightSuit = false,
}) => {
  const m = SIZE_METRICS[size];

  if (faceDown || !card) {
    return (
      <div
        className={`playing-card face-down size-${size} ${dimmed ? 'dimmed' : ''}`}
        aria-label="Face-down playing card"
      >
        <div className="card-back-pattern">♦</div>
      </div>
    );
  }

  const color = getSuitDisplayColor(card.suit, fourColor);
  const plain = describeCardPlain(card);
  const isInteractive = Boolean(onClick || onDescribe);
  const needsUnderline = card.rank === 6 || card.rank === 9;
  const useJumboTwoZone = size === 'xs' || size === 'sm' || size === 'md';

  const handleClick = () => {
    if (onDescribe) onDescribe(plain);
    if (speakOnTap && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(plain);
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      } catch {
        // Offline speech fallback silent
      }
    }
    if (onClick) onClick();
  };

  const cls = [
    'playing-card',
    `size-${size}`,
    isInteractive ? 'clickable' : '',
    highlighted ? 'highlighted' : '',
    selected ? 'selected' : '',
    dimmed ? 'dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const rankSpan = (px: number, markRank = false) => (
    <span
      className={`card-rank-text ${needsUnderline ? 'rank-underlined' : ''}`}
      style={{
        fontSize: px,
        color,
        padding: markRank ? '1px 4px' : undefined,
        borderRadius: markRank ? 5 : undefined,
        background: markRank ? 'rgba(217, 164, 65, 0.34)' : undefined,
        outline: markRank ? '2px solid #c58a1c' : undefined,
      }}
    >
      {rankDisplay(card.rank)}
    </span>
  );

  // Guaranteed zero-overlap normal-flow card layouts!
  const content = useJumboTwoZone ? (
    <>
      {badge && <span className="card-badge-tag">{badge}</span>}
      <div className="card-jumbo-face" style={{ color }}>
        <div className="card-jumbo-header">
          {rankSpan(m.rankPx, highlightRank)}
          {size === 'md' && (
            <span
              className="card-jumbo-mini-suit"
              style={{
                padding: highlightSuit ? 2 : 0,
                borderRadius: highlightSuit ? 4 : 0,
                background: highlightSuit ? 'rgba(92, 164, 245, 0.25)' : undefined,
                outline: highlightSuit ? '1.5px solid #2563eb' : undefined,
              }}
            >
              <SuitIcon suit={card.suit} size={m.cornerSuit} color={color} />
            </span>
          )}
        </div>
        <div className="card-jumbo-emblem">
          <span
            style={{
              display: 'inline-flex',
              padding: highlightSuit ? 4 : 0,
              borderRadius: highlightSuit ? 999 : 0,
              background: highlightSuit ? 'rgba(92, 164, 245, 0.22)' : undefined,
              outline: highlightSuit ? '2px solid #2563eb' : undefined,
            }}
          >
            <SuitIcon suit={card.suit} size={m.centerSuit} color={color} />
          </span>
        </div>
      </div>
    </>
  ) : (
    <>
      {badge && <span className="card-badge-tag">{badge}</span>}
      <div className="card-three-zone" style={{ color }}>
        <div className="card-corner-inline">
          {rankSpan(m.rankPx, highlightRank)}
          <span
            style={{
              display: 'inline-flex',
              padding: highlightSuit ? 2 : 0,
              borderRadius: highlightSuit ? 5 : 0,
              background: highlightSuit ? 'rgba(92, 164, 245, 0.25)' : undefined,
              outline: highlightSuit ? '2px solid #2563eb' : undefined,
            }}
          >
            <SuitIcon suit={card.suit} size={m.cornerSuit} color={color} />
          </span>
        </div>

        <div className="card-middle-emblem">
          <span
            style={{
              display: 'inline-flex',
              padding: highlightSuit ? 6 : 0,
              borderRadius: highlightSuit ? 999 : 0,
              background: highlightSuit ? 'rgba(92, 164, 245, 0.2)' : undefined,
              outline: highlightSuit ? '2.5px solid #2563eb' : undefined,
            }}
          >
            <SuitIcon suit={card.suit} size={m.centerSuit} color={color} />
          </span>
        </div>

        <div className="card-corner-inline card-corner-bottom-inline" aria-hidden="true">
          {rankSpan(m.rankPx, false)}
          <SuitIcon suit={card.suit} size={m.cornerSuit} color={color} />
        </div>
      </div>
    </>
  );

  if (isInteractive) {
    return (
      <button
        type="button"
        className={cls}
        onClick={handleClick}
        aria-label={plain}
        title={plain}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={cls} role="img" aria-label={plain} title={plain}>
      {content}
    </div>
  );
};
