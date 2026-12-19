import React from 'react';
import { ActionRecord, LiveView } from '@poker-zero/poker-engine';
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
type Props = { v: LiveView; settings: UserSettings; onSeat: (index: number) => void };
export function LiveFelt({ v, settings, onSeat }: Props) {
  const hero = v.players[0],
    guessOrder = v.question?.skill === 'Order';
  const latest = v.actions.at(-1);
  const showTurn = !guessOrder && !v.isComplete;
  const street = v.street === 'preflop' ? 'Preflop' : v.street[0].toUpperCase() + v.street.slice(1);
  const seat = (i: number) => {
    const p = v.players[i];
    const action = v.actions.filter((a) => a.seat === i && a.street === v.street).at(-1);
    const label = p.folded
      ? 'Folded'
      : p.allIn
        ? 'All-in'
        : p.bet > 0
          ? `${action ? { raise: 'To', call: 'In', bet: 'Bet', check: 'In', fold: '' }[action.type] : 'Blind'} $${p.bet}`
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
    <div className="live-felt" data-testid="live-felt">
      <div className="live-perimeter">
        {[1, 2, 3, 4, 5, 6, 7, 8].map(seat)}
        <div className="live-board">
          <div className="live-street">{street}</div>
          <strong className="live-pot" data-testid="live-pot">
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
                  onDescribe={() => onSeat(0)}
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
              onDescribe={() => onSeat(0)}
            />
          ))}
        </div>
        <div>
          <strong>You · {hero.pos === 'BTN' ? 'Button' : hero.pos}</strong>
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
      <div className="live-ticker" aria-live="polite">
        {latest
          ? describeAction(latest)
          : `${v.players.find((p) => p.pos === 'SB')?.name} posts $1 · ${v.players.find((p) => p.pos === 'BB')?.name} posts $2`}
      </div>
    </div>
  );
}
