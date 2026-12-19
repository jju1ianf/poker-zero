import React from 'react';
import { ActionRecord, LiveView, Card } from '@poker-zero/poker-engine';
import { UserSettings } from '../api';
import { PlayingCard } from './PlayingCard';

export function describeAction(a: ActionRecord) {
  const verb = {
    fold: 'folded',
    check: 'checked',
    call: `called $${a.addedAmount}`,
    bet: `bet $${a.totalBet}`,
    raise: `raised to $${a.totalBet}`,
  }[a.type];
  return `${a.playerName} ${verb}${a.isAllIn ? ' · All-in' : ''}`;
}

export const positions: Record<string, string> = {
  BTN: 'Dealer button',
  SB: 'Small blind',
  BB: 'Big blind',
  UTG: 'Under the gun',
  'UTG+1': 'Second to act before the flop',
  MP: 'Middle position',
  LJ: 'Lojack',
  HJ: 'Hijack',
  CO: 'Cutoff',
};
type Props = {
  v: LiveView;
  settings: UserSettings;
  onSeat: (index: number) => void;
  onCard: (card: Card) => void;
  highlight: boolean;
};
export function LiveFelt({ v, settings, onSeat, onCard, highlight }: Props) {
  const felt = React.useRef<HTMLDivElement>(null);
  const previous = React.useRef(v.buttonSeat);
  React.useLayoutEffect(() => {
    const root = felt.current;
    if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const locate = (seat: number) =>
      root.querySelector(seat ? '.ls-' + seat : '.live-hero')!.getBoundingClientRect();
    const to = (r: DOMRect, d: DOMRect) => ({
      transform: `translate(${r.left + r.width / 2 - d.left - d.width / 2}px, ${r.top + r.height / 2 - d.top - d.height / 2}px)`,
    });
    if (previous.current !== v.buttonSeat) {
      // Keep the moving marker outside both seat buttons. An animated descendant
      // changes its seat's scrollable bounds and moves the tap target across the felt.
      const button = root.querySelector('.button-seat')!;
      const marker = root.querySelector('.travel-button')!;
      marker.getAnimations().forEach((a) => a.cancel());
      const origin = marker.getBoundingClientRect();
      const duration = 440;
      marker.animate(
        [
          { ...to(locate(previous.current), origin), opacity: 1 },
          { ...to(button.getBoundingClientRect(), origin), opacity: 1 },
        ],
        { duration, easing: 'ease-out' },
      );
      button.animate([{ opacity: 0 }, { opacity: 0, offset: 0.85 }, { opacity: 1 }], duration);
      previous.current = v.buttonSeat;
    }
    const chip = root.querySelector('.travel-chip')!;
    chip.getAnimations().forEach((a) => a.cancel());
    const base = chip.getBoundingClientRect(),
      pot = root.querySelector('.live-pot')!.getBoundingClientRect();
    const move = v.actions.at(-1);
    if (v.isComplete) {
      const winner = v.resolution?.pots[0].winnerSeats[0];
      if (winner !== undefined)
        chip.animate(
          [
            { ...to(pot, base), opacity: 1 },
            { ...to(locate(winner), base), opacity: 0 },
          ],
          650,
        );
    } else if (move?.addedAmount)
      chip.animate(
        [
          { ...to(locate(move.seat), base), opacity: 1 },
          { ...to(pot, base), opacity: 0 },
        ],
        400,
      );
  }, [v.handId, v.actions.length, v.isComplete]);
  const best = (c: Card) => highlight && v.best?.cards.some((b) => b.id === c.id);

  const hero = v.players[0],
    guessOrder = v.question?.skill === 'Order';
  const latest = v.actions.at(-1);
  const showTurn = !guessOrder && !v.isComplete && !v.school.pending;
  const street = v.street === 'preflop' ? 'Preflop' : v.street[0].toUpperCase() + v.street.slice(1);
  const seat = (i: number) => {
    const p = v.players[i];
    const action = v.actions.filter((a) => a.seat === i && a.street === v.street).at(-1);
    const label = p.folded
      ? 'Folded'
      : p.allIn
        ? 'All-in'
        : p.bet > 0
          ? `${action ? { raise: 'To', call: 'In', bet: 'Bet', check: 'In', fold: '' }[action.type] : v.straddle && p.pos === 'UTG' ? 'Live' : 'Blind'} $${p.bet}`
          : action?.type === 'check'
            ? 'Check'
            : `$${p.stack}`;
    const up = showTurn && v.actingSeat === i;
    return (
      <button
        key={i}
        className={`live-seat ls-${i} ${up ? 'up' : ''} ${p.folded ? 'out' : ''}`}
        data-testid={`live-seat-${i}`}
        aria-label={`${p.name}, ${positions[p.pos]}, $${p.stack} left, ${label}${up ? ', to act' : ''}`}
        onClick={() => onSeat(i)}
      >
        <span>
          <strong>{p.name}</strong>
          <b className={p.pos === 'BTN' ? 'button-seat' : ''}>{p.pos === 'BTN' ? 'D' : p.pos}</b>
        </span>
        <small className={p.bet && !p.folded ? 'in-pot' : ''}>{label}</small>
      </button>
    );
  };
  return (
    <div className="live-felt" data-testid="live-felt" ref={felt}>
      <i className="travel-chip" aria-hidden="true" />
      <i className="travel-button" aria-hidden="true">
        D
      </i>
      <div className="live-perimeter">
        {[1, 2, 3, 4, 5, 6, 7, 8].map(seat)}
        <div className="live-board">
          <div className="live-street">{street}</div>
          <strong className="live-pot" data-testid="live-pot">
            <span className="pot-chips" aria-hidden="true">
              {[100, 25, 5, 1]
                .filter((d) => v.pot >= d)
                .map((d) => (
                  <i key={d} className={'denom d' + d} />
                ))}
            </span>
            Pot ${v.pot}
          </strong>
          <div className="live-community" data-testid="live-board">
            {[0, 1, 2, 3, 4].map((i) =>
              v.board[i] ? (
                <PlayingCard
                  key={i}
                  size="xs"
                  card={v.board[i]}
                  fourColor={settings.fourColorDeck}
                  speakOnTap={settings.speakCards}
                  highlighted={best(v.board[i])}
                  onDescribe={() => onCard(v.board[i])}
                />
              ) : (
                <i key={i} />
              ),
            )}
          </div>
          <small>{v.players.filter((p) => !p.folded).length} in hand</small>
        </div>
      </div>
      <div className={`live-hero ${showTurn && v.actingSeat === 0 ? 'up' : ''}`} data-testid="live-hero">
        <div className="live-hole">
          {hero.cards!.map((c) => (
            <PlayingCard
              key={c.id}
              card={c}
              fourColor={settings.fourColorDeck}
              size="sm"
              dimmed={hero.folded}
              speakOnTap={settings.speakCards}
              highlighted={best(c)}
              onDescribe={() => onCard(c)}
            />
          ))}
        </div>
        <div>
          <strong>
            {hero.pos === 'BTN' && <b className="button-seat">D</b>} You ·{' '}
            {hero.pos === 'BTN' ? 'Button' : hero.pos}
          </strong>
          <small>
            {hero.folded
              ? 'Folded'
              : hero.allIn
                ? 'All-in'
                : showTurn && v.actingSeat === 0
                  ? 'Your turn'
                  : positions[hero.pos]}
          </small>
        </div>
        <div>
          <strong>${hero.stack.toLocaleString('en-US')}</strong>
          <small>{v.isComplete ? 'Stack' : `$${hero.bet} in`}</small>
        </div>
      </div>
      <div className="live-ticker" aria-live="polite" aria-label="Dealer announcements">
        {!v.school.pending && (
          <span className="dealer-says">
            {v.isComplete ? 'Pot awarded' : latest && latest.street !== v.street ? street : 'Dealer'} ·{' '}
          </span>
        )}
        {v.school.pending
          ? 'Your decision · Result hidden'
          : v.straddle && !latest
            ? `${v.players[(v.buttonSeat + 3) % 9].name} posts the $4 straddle`
            : latest
              ? describeAction(latest)
              : `${v.players.find((p) => p.pos === 'SB')?.name} posts $1 · ${v.players.find((p) => p.pos === 'BB')?.name} posts $2`}
      </div>
    </div>
  );
}
