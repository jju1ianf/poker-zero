import React from 'react';
import type { StreetThinkingGuide } from '@poker-zero/poker-engine';
import type { ClientTableView } from '../api';

export function turnOrder(t: ClientTableView) {
  const hero = t.players[t.heroSeat];
  const firstAfter = t.street === 'preflop' ? t.bbSeat : t.buttonSeat;
  const seats = [...t.players.slice(firstAfter + 1), ...t.players.slice(0, firstAfter + 1)].filter(
    (p) => !p.folded && !p.allIn,
  );
  const i = seats.indexOf(hero);
  const position = hero.positionLabel.replace('BTN / SB', 'BTN/SB');
  const cue =
    t.isComplete || i < 0
      ? position
      : `${position} · ${i === 0 ? 'First' : i === seats.length - 1 ? 'Last' : seats.length - i - 1 + ' behind'}`;
  const detail =
    t.street === 'preflop'
      ? t.players.length === 2
        ? 'Heads-up, the button posts the small blind and goes first. After the flop, the other player starts.'
        : 'Start left of the big blind. After the flop, start left of the button.'
      : 'Start left of the button and go clockwise. Skip folded and all-in players.';
  return { cue, detail, seats };
}

type Props = { guide: StreetThinkingGuide | null; note: string | null };
export function StreetPause({
  prompt,
  guide,
  note,
  onNext,
  onFast,
}: Props & { prompt: string; onNext: () => void; onFast: () => void }) {
  return (
    <section className="thumb-action-dock guided-pause-dock" data-testid="guided-next-pause">
      <div aria-live="polite">
        <strong className="pause-title">{prompt}</strong>
        {guide && (
          <div className="pause-prompt" data-testid="guided-street-brief">
            <span>
              <b className="sr-only">What changed:</b> {guide.whatChanged}
            </span>
            <span>
              <b className="sr-only">How to think</b> {guide.howToThink}
            </span>
          </div>
        )}
      </div>
      <div className="pause-buttons">
        <button className="btn btn-ghost" onClick={onFast}>
          Speed up
        </button>
        <button className="btn btn-primary" data-testid="guided-next-btn" onClick={onNext}>
          Next →
        </button>
      </div>
      {note && (
        <div className="pause-review" data-testid="guided-last-decision-note">
          {note}
        </div>
      )}
    </section>
  );
}

export function TableCoach({
  mobile,
  table,
  guide,
  note,
}: Props & { mobile?: boolean; table: ClientTableView }) {
  const { hud } = table,
    order = turnOrder(table),
    price = hud.potOddsWhenFacingBet;
  return (
    <div className="decision-guide" data-testid={mobile ? 'mobile-four-step-coach' : 'table-four-step-coach'}>
      {guide && (
        <div
          className="guide-topic"
          data-testid={mobile ? 'mobile-street-gt-card' : 'desktop-street-gt-card'}
        >
          <div className="section-eyebrow">{hud.streetPokerName} · Action lens</div>
          <h3>{guide.headline}</h3>
          <div>{guide.howToThink}</div>
        </div>
      )}
      <section>
        <b>1. Hand</b>
        <strong>{hud.holdingHeadline}</strong>
        <p>{hud.holdingDetail}</p>
        {guide && <span className="guide-math">{guide.probabilityBadge}</span>}
      </section>
      {!table.isComplete && (
        <>
          <section>
            <b>2. Your seat</b>
            <strong>{order.cue}</strong>
            <div className="order-line" data-testid="turn-order">
              {order.seats.map((p, i) => (
                <React.Fragment key={p.seat}>
                  {i > 0 && ' → '}
                  <span className={p.seat === table.heroSeat ? 'is-hero' : ''}>{p.name}</span>
                </React.Fragment>
              ))}
            </div>
            <p>{order.detail} A raise can bring action back around.</p>
          </section>
          <section>
            <b>3. Price</b>
            <strong>{price ? `${price.requiredEquityPct}% to break even` : 'Free to check'}</strong>
            <p>{price ? price.explanation : 'Checking costs zero. A bet puts new chips at risk.'}</p>
          </section>
          <section>
            <b>4. Plan</b>
            <p>{guide?.actionLens}</p>
          </section>
          {guide && (
            <details>
              <summary>Go deeper · {guide.gameTheoryConcept}</summary>
              <p>{guide.gameTheoryDetail}</p>
              <p>{guide.probabilityGuidance}</p>
              {table.board.length > 0 && <p>{guide.boardTexture.explanation}</p>}
            </details>
          )}
        </>
      )}
      {note && <div className="guided-pause-note">{note}</div>}
    </div>
  );
}
