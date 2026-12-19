import React, { useEffect, useRef, useState } from 'react';
import { LiveMove, LiveView, getRaisePreview } from '@poker-zero/poker-engine';
import { Bookmark, X } from 'lucide-react';
import { PlayingCard } from './PlayingCard';
import { describeAction } from './LiveFelt';

export function LiveSheet({
  children,
  title,
  close,
}: {
  children: React.ReactNode;
  title: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="live-sheet"
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="live-sheet-content">
        <div className="row-between">
          <h2>{title}</h2>
          <button className="btn" onClick={close} aria-label="Close panel">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type Props = { v: LiveView; busy: boolean; send: (move: LiveMove) => void };
export function LiveActions({ v, busy, send, hint }: Props & { hint: boolean }) {
  const legal = v.legal!;
  const min = legal.canBet ? legal.minBet : legal.minRaiseTo;
  const max = legal.canBet ? legal.maxBet : legal.maxRaiseTo;
  const verb = legal.canBet ? 'Bet' : 'Raise to';
  const [show, setShow] = useState<'raise' | 'plan' | null>(null);
  const [mark, setMark] = useState(false);
  const [amount, setAmount] = useState(String(min));
  const [note, setNote] = useState('');
  const [estimate, setEstimate] = useState('');
  const n = Number(amount);
  const valid = /^\d+$/.test(amount) && n >= min && n <= max;
  const equity = estimate.trim() === '' ? undefined : Number(estimate);
  const invalid = equity !== undefined && (!Number.isFinite(equity) || equity < 0 || equity > 100);
  const ev =
    v.price && equity !== undefined && !invalid ? (equity * v.price.finalPot) / 100 - v.price.callCost : null;
  const preview = getRaisePreview(
    { pot: v.pot, players: v.players.map((p) => ({ ...p, streetBet: p.bet })) },
    0,
    n,
  );
  const potAfterCall = v.pot + legal.callAmount;
  const size = (f: number) => Math.min(max, Math.max(min, v.currentBet + Math.round(f * potAfterCall)));
  function play(type: 'fold' | 'call' | 'check' | 'bet' | 'raise', amount?: number) {
    if (busy || invalid) return;
    setShow(null);
    send({
      type: 'play',
      action: { type, amount, markedForReview: mark, note, usedHint: hint || !!estimate },
      equity,
    });
  }
  return (
    <>
      <div className="live-question-top">
        <strong>
          {legal.canCheck
            ? 'Check for free'
            : `$${legal.callAmount} to call${legal.callIsAllIn ? ' · all-in' : ''}`}
        </strong>
        <button className="live-text" data-testid="live-plan" onClick={() => setShow('plan')}>
          <Bookmark size={14} fill={mark || note || estimate ? 'currentColor' : 'none'} />{' '}
          {mark || note || estimate ? 'Plan ready' : 'My plan'}
        </button>
      </div>
      {v.mode !== 'off' && <p className="live-cue">{v.advice?.cue}</p>}
      <div className="live-action-row" data-testid="live-actions">
        {legal.canFold && (
          <button
            disabled={busy || invalid}
            className="btn live-fold"
            data-testid="live-fold"
            onClick={() => play('fold')}
          >
            Fold
          </button>
        )}
        <button
          disabled={busy || invalid}
          className="btn btn-emerald"
          data-testid="live-match"
          onClick={() => play(legal.canCheck ? 'check' : 'call')}
        >
          {legal.canCheck ? 'Check' : `Call $${legal.callAmount}`}
        </button>
        {(legal.canBet || legal.canRaise) && (
          <button
            className="btn btn-primary"
            data-testid="live-raise"
            disabled={busy || invalid}
            onClick={() => setShow('raise')}
          >
            {legal.canBet ? 'Bet' : 'Raise'}
          </button>
        )}
      </div>
      {invalid && <p role="alert">Fix the estimate in My plan first.</p>}
      {legal.raiseBlockedByShortAllIn && <p>A short all-in didn’t reopen betting for you.</p>}
      {show === 'plan' && (
        <LiveSheet title="Decide before the reveal" close={() => setShow(null)}>
          <p>Write down what you believe now. Review it later without judging your play by who won.</p>
          {v.price && (
            <>
              <label>
                Your estimated share of the pot (%)
                <input
                  data-testid="live-equity"
                  type="number"
                  inputMode="decimal"
                  placeholder="0 to 100"
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                />
              </label>
              {invalid ? (
                <p role="alert">Use a number from 0 to 100.</p>
              ) : (
                <div className="live-math">
                  <strong>Break even at {v.price.requiredEquityPct}%</strong>
                  <p>
                    ${v.price.callCost} to call ÷ ${v.price.finalPot} after calling. Include ties in your
                    share.
                  </p>
                  {ev !== null && (
                    <p data-testid="live-ev">
                      Your call EV is {ev < 0 ? '−' : '+'}${Math.abs(ev).toFixed(2)} vs folding. {estimate}% ×
                      ${v.price.finalPot} less ${v.price.callCost}.
                    </p>
                  )}
                  <small>
                    Assumes no more bets or rake. Your estimate is a judgment about the hands they can have.
                  </small>
                </div>
              )}
            </>
          )}
          <label>
            Your read
            <textarea
              data-testid="live-note"
              placeholder="What hands make sense? What would change your mind?"
              maxLength={240}
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <label className="live-mark">
            <input
              type="checkbox"
              checked={mark || !!note || !!estimate}
              onChange={(e) => setMark(e.target.checked)}
              disabled={!!note || !!estimate}
            />{' '}
            Mark this action for Review
          </label>
          <button className="btn btn-primary" disabled={invalid} onClick={() => setShow(null)}>
            Attach to my next action
          </button>
        </LiveSheet>
      )}
      {show === 'raise' && (
        <LiveSheet title={legal.canBet ? 'Choose a bet' : 'Choose a raise'} close={() => setShow(null)}>
          <p>
            {legal.canBet
              ? `Pot $${v.pot}. Set your opening bet.`
              : `You have $${v.players[0].bet} in. Say “raise to” and announce the total before moving chips.`}
          </p>
          <div className="live-action-row">
            {[min, size(0.5), size(1), max].map((val, i) => (
              <button
                key={i}
                className="btn"
                data-testid={`live-size-${i}`}
                onClick={() => setAmount(String(val))}
              >
                {['Min', '½ pot', 'Pot', 'All-in'][i]}
                <br />${val}
              </button>
            ))}
          </div>
          <label>
            {verb} (${min} to ${max})
            <input
              data-testid="live-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <input
            type="range"
            aria-label="Bet total"
            min={min}
            max={max}
            value={valid ? n : min}
            onChange={(e) => setAmount(e.target.value)}
          />
          {valid ? (
            <div className="live-math">
              <strong>
                Add ${preview.extraChipsFromStack} · ${preview.remainingStackAfter} left
              </strong>
              <p>
                Pot ${preview.resultingPot} before a response. The next player would need $
                {preview.nextPlayerMustCall} to call.
              </p>
              {!!legal.callAmount && (
                <small>
                  For a pot-sized raise, match ${legal.callAmount} first and raise by the new pot of $
                  {potAfterCall}, capped at your stack.
                </small>
              )}
            </div>
          ) : (
            <p role="alert">
              Choose a whole dollar amount from ${min} to ${max}.
            </p>
          )}
          <button
            className="btn btn-primary"
            disabled={!valid || busy}
            data-testid="live-commit"
            onClick={() => play(legal.canBet ? 'bet' : 'raise', n)}
          >
            {verb} {valid ? `$${n}${n === max ? ' · All-in' : ''}` : ''}
          </button>
        </LiveSheet>
      )}
    </>
  );
}

export function LiveResult({
  v,
  send,
  busy,
  fourColor,
  review,
}: Props & { fourColor: boolean; review: () => void }) {
  const hero = v.players[0],
    net = hero.stack - hero.start,
    session = hero.stack - v.invested;
  const missed = v.answers.filter((a) => !a.right);
  const signed = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}$${Math.abs(n)}`;
  return (
    <div className="live-result" data-testid="live-result">
      <div className="live-question-top">
        <strong>Hand {signed(net)}</strong>
        <span>Session {signed(session)}</span>
      </div>
      <p>{v.resolution?.summary}</p>
      {v.resolution?.showdownHands.map((p) => (
        <div key={p.seat} className="live-show">
          {p.holeCards.map((c) => (
            <PlayingCard size="xs" key={c.id} card={c} fourColor={fourColor} />
          ))}
          <div>
            <strong>
              {p.playerName} {p.totalWon > 0 ? `· $${p.totalWon} returned` : ''}
            </strong>
            <small>{p.bestFive.shortDescription}</small>
          </div>
        </div>
      ))}
      {v.answers.length > 0 && (
        <details>
          <summary>
            Instructor · {v.answers.length - missed.length}/{v.answers.length} correct
          </summary>
          {v.answers.map((a, i) => (
            <div className="live-review" key={i}>
              <strong>
                {a.right ? '✓' : 'Review'} · {a.prompt}
              </strong>
              <p>
                You chose {a.chosen}. {!a.right && `Correct answer · ${a.answer}. `}
                {a.why}
              </p>
            </div>
          ))}
        </details>
      )}
      {v.mode !== 'off' && (
        <p className="live-cue">
          {missed.length
            ? `Revisit ${missed[0].skill.toLowerCase()}. ${missed[0].why}`
            : 'Judge your reasoning with the cards you knew at the time. A good decision can lose.'}
        </p>
      )}
      {v.actions.some((a) => a.seat === 0 && a.note) && (
        <details>
          <summary>Your original reads</summary>
          {v.actions
            .filter((a) => a.seat === 0 && a.note)
            .map((a) => (
              <p key={a.index}>
                {describeAction(a)} · {a.note}
              </p>
            ))}
        </details>
      )}
      <div className="live-action-row">
        <button className="btn" onClick={review} data-testid="live-review">
          Review
        </button>
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => send({ type: 'deal', rebuy: hero.stack < 2 })}
          data-testid="live-deal"
        >
          {hero.stack < 2 ? `Add $${200 - hero.stack} & deal` : 'Deal next hand'}
        </button>
      </div>
      {v.scripted && (
        <small>Next hand uses a shuffled deck. The button moves one seat and stacks carry over.</small>
      )}
    </div>
  );
}
