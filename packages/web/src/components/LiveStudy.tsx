import React, { useState, useEffect } from 'react';
import {
  LiveView,
  LiveMove,
  House,
  Scenario,
  lessons,
  stages,
  Card,
  formatCard,
  remainingCombos,
  rangeGrid,
  describeCardPlain,
  evaluateBestFive,
  createDeck,
  analyzeDraws,
} from '@poker-zero/poker-engine';
import { PlayingCard } from './PlayingCard';
import { positions, describeAction } from './LiveFelt';

export type StudyProps = { v: LiveView; send: (m: LiveMove) => void; busy: boolean };
export type Tool =
  | 'history'
  | 'coach'
  | 'settings'
  | 'levels'
  | 'drills'
  | 'hands'
  | 'report'
  | 'journal'
  | 'costs'
  | 'range'
  | number;
export const toolNames = {
  history: 'Action history',
  coach: 'Think through the hand',
  settings: 'Table & instructor',
  levels: 'Learning path',
  drills: 'Training dealer',
  hands: 'Read your cards',
  report: 'Session report',
  journal: 'Previous decisions',
  costs: 'Casino settings',
  range: 'Build a range',
};
export function LevelPicker({
  level,
  choose,
  v,
}: {
  level: number;
  choose: (level: number) => void;
  v?: LiveView;
}) {
  return (
    <>
      <p>
        Three correct answers in a row on the current topic move you up on the next deal. You can skip ahead
        or repeat a level. Select Adaptive to use the path.
      </p>
      <div className="live-modes">
        {stages.map(([title, text], i) => (
          <button
            key={title}
            data-testid={`level-${i + 1}`}
            aria-pressed={level === i + 1}
            onClick={() => choose(i + 1)}
          >
            <strong>
              {i + 1} · {title}
              {v?.school.mastered.includes(i + 1) ? ' ✓' : ''}
            </strong>
            <small>{text}</small>
          </button>
        ))}
      </div>
    </>
  );
}
export function TrainingDealer({
  choose,
  suggested,
  ready = true,
}: {
  choose: (id: Scenario) => void;
  suggested?: Scenario;
  ready?: boolean;
}) {
  const pick = lessons.find((l) => l[0] === suggested);
  return (
    <>
      <p>
        Start at the decision with $200 in practice chips. Earlier actions are staged. Opponent hands vary.
        Future cards are shuffled. Your cash stack stays separate. Drills turn coaching on.
      </p>
      {!ready && <strong>Finish this hand to start a drill.</strong>}
      {pick && (
        <button
          className="btn btn-primary"
          data-testid="train-suggested"
          disabled={!ready}
          onClick={() => choose(pick[0])}
        >
          Instructor pick · {pick[1]}
        </button>
      )}
      <div className="live-modes">
        {lessons.map(([id, name, goal, level]) => (
          <button key={id} data-testid={'train-' + id} disabled={!ready} onClick={() => choose(id)}>
            <strong>{name}</strong>
            <small>
              Level {level} · {goal}
            </small>
          </button>
        ))}
      </div>
    </>
  );
}
export function HouseOptions({ initial, apply }: { initial: House; apply: (p: House) => void }) {
  const [p, set] = useState(initial);
  const select = (
    key: 'rakePct' | 'rakeCap' | 'timer' | 'tip',
    title: string,
    options: number[],
    unit: string,
  ) => (
    <label>
      {title}
      <select
        data-testid={'house-' + key}
        value={p[key]}
        onChange={(e) => set({ ...p, [key]: Number(e.target.value) })}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {n ? (unit === '$' ? '$' + n : n + unit) : 'Off'}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <div className="house-inputs">
        {select('timer', 'Decision timer', [0, 10, 20, 30, 60], ' seconds')}
        {select('tip', 'Dealer tip', [0, 1, 2, 3], '$')}
        {select('rakePct', 'Rake', [0, 3, 5, 10], '%')}
        {select('rakeCap', 'Rake cap', [3, 5, 7, 10], '$')}
      </div>
      <label className="live-mark">
        <input
          type="checkbox"
          checked={p.straddle}
          data-testid="house-straddle"
          onChange={(e) => set({ ...p, straddle: e.target.checked })}
        />
        $4 live straddle from under the gun
      </label>
      <label className="live-mark">
        <input
          type="checkbox"
          checked={p.etiquette}
          data-testid="house-etiquette"
          onChange={(e) => set({ ...p, etiquette: e.target.checked })}
        />
        Practice verbal declarations and etiquette
      </label>
      <small>
        Cash rules start on the next shuffled deal. A straddle moves first action one seat left if funded.
        Rake rounds down on the matched main pot, then one tip comes out before payouts. No flop, no charge.
        Lesson deals have no fees.
      </small>
      <small>
        The timer starts on your turn after questions. Nothing happens to your hand when it expires. Etiquette
        uses on-screen practice. No microphone needed.
      </small>
      <button className="btn btn-primary" data-testid="house-save" onClick={() => apply(p)}>
        Save settings
      </button>
    </>
  );
}
export function Clock({ seconds, paused }: { seconds: number; paused: boolean }) {
  const [left, set] = useState(seconds);
  useEffect(() => {
    set(seconds);
  }, [seconds]);
  useEffect(() => {
    if (paused || !seconds) return;
    const timer = setInterval(() => {
      if (!document.hidden && !document.querySelector('dialog[open],.drawer-backdrop'))
        set((n) => Math.max(0, n - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds, paused]);
  return seconds ? (
    <span className="live-clock" data-testid="decision-clock">
      {left ? left + 's' : 'Time up'}
    </span>
  ) : null;
}

export function Chips({ amount }: { amount: number }) {
  let rest = amount;
  return (
    <div className="chip-count" aria-label={`$${amount} in chips`}>
      {[100, 25, 5, 1].map((d) => {
        const count = Math.floor(rest / d);
        rest %= d;
        return count > 0 ? (
          <span key={d}>
            <i className={'denom d' + d}>${d}</i>× {count}
          </span>
        ) : null;
      })}
    </div>
  );
}
export function PriceStrip({ v }: { v: LiveView }) {
  const p = v.price;
  if (!p) return <p>There’s no call to price. If you can check, ask what betting achieves.</p>;
  const ratio = (p.callCost / p.finalPot) * 100;
  return (
    <div className="live-math" data-testid="pot-price">
      <strong>{p.requiredEquityPct}% break-even share</strong>
      <div className="price-bar" aria-label={`Call is ${p.requiredEquityPct}% of the final pot`}>
        <i style={{ width: ratio + '%' }} />
      </div>
      <small>
        Pot you can win ${p.potAfterBet} · <b>Your call ${p.callCost}</b>
        {p.fees ? ` · Costs $${p.fees}` : ''}
      </small>
      <p>
        ${p.callCost} ÷ ${p.finalPot} after calling. Include your share of ties. This assumes no further
        betting.
      </p>
    </div>
  );
}

export function HandLens({
  v,
  card,
  highlight,
  toggle,
}: {
  v: LiveView;
  card?: Card;
  highlight: boolean;
  toggle: () => void;
}) {
  const hero = v.players[0].cards!,
    known = [...hero, ...v.board],
    draws = v.draws;
  const [trial, tryCard] = useState<Card>();
  const made = v.best;
  const common = card && v.board.some((c) => c.id === card.id);
  const isBest = made?.cards.some((c) => c.id === card?.id);
  const without =
    card && known.length >= 6 ? evaluateBestFive(known.filter((c) => c.id !== card.id)).best : null;
  const preview = trial ? evaluateBestFive([...known, trial]).best : null;
  const follow = trial && v.board.length === 3 ? analyzeDraws(hero, [...v.board, trial]) : null;
  return (
    <>
      {card && (
        <div className="live-math" data-testid="card-role">
          <strong>
            {describeCardPlain(card)} · {common ? 'Everyone can use this' : 'Your private card'}
          </strong>
          <p>
            {made
              ? isBest
                ? without?.score === made.score
                  ? 'Part of the best five shown. Another five ties it.'
                  : `It plays in your ${made.shortDescription}. ${without ? 'Without it you would have ' + without.shortDescription + '.' : 'All five visible cards play on the flop.'}`
                : 'It currently sits outside your best five. It still blocks opponents from holding it.'
              : hero[0].rank === hero[1].rank
                ? 'It pairs your other card.'
                : hero[0].suit === hero[1].suit
                  ? 'Your two cards share a suit. You still need three of that suit on the board.'
                  : 'Your two cards have different ranks and suits.'}
          </p>
          {draws?.flushDrawSuit === card.suit && (
            <p>It counts toward your four {card.suit}. One more completes a flush.</p>
          )}
        </div>
      )}
      <strong>{made?.shortDescription ?? v.holding}</strong>
      {made && (
        <>
          <div className="five-row">
            {made.cards.map((c) => (
              <PlayingCard key={c.id} card={c} size="xs" />
            ))}
          </div>
          <button className="btn" data-testid="highlight-five" aria-pressed={highlight} onClick={toggle}>
            {highlight ? 'Clear highlights' : 'Highlight best five on table'}
          </button>
        </>
      )}
      {draws && (
        <>
          <strong>Try a {v.board.length === 3 ? 'turn' : 'river'} card</strong>
          <p>
            {draws.combinedDrawOuts.length} straight or flush outs · {draws.nextCardHitPct}% next card
            {v.board.length === 3 ? ` · ${draws.byRiverHitPct}% to see one by the river` : ''}. Gold cards
            complete these draws. Other cards can help too. A hit can still lose.
          </p>
          <div className="outs-grid">
            {createDeck()
              .filter((c) => !known.some((k) => k.id === c.id))
              .map((c) => (
                <button
                  key={c.id}
                  className={draws.combinedDrawOuts.some((d) => d.id === c.id) ? 'out-card' : ''}
                  aria-pressed={trial?.id === c.id}
                  data-testid={'trial-' + c.id}
                  onClick={() => tryCard(c)}
                >
                  {formatCard(c)}
                </button>
              ))}
          </div>
          <div role="status" className="live-math trial-result">
            {trial
              ? `With ${formatCard(trial)} · ${preview?.shortDescription}. ${follow ? follow.combinedDrawOuts.length + ' straight or flush outs remain.' : ''}`
              : 'Choose any unseen card. The actual deal stays hidden.'}
          </div>
        </>
      )}
      {v.price && <PriceStrip v={v} />}
    </>
  );
}

export function RangeBuilder({ v, busy, send, initial }: { initial?: number } & StudyProps) {
  const opponents = v.players.slice(1).filter((p) => !p.folded);
  const latest = [...v.actions]
    .reverse()
    .find(
      (a) =>
        a.seat !== 0 && opponents.some((p) => p.seat === a.seat) && (a.type === 'bet' || a.type === 'raise'),
    );
  const first = initial ?? latest?.seat ?? opponents[0]?.seat;
  const [seat, setSeat] = useState(first);
  const combo = React.useMemo(() => remainingCombos([...v.board, ...v.players[0].cards!]), [v]);
  const previous = (s: number) => v.school.reads.filter((r) => r.seat === s);
  const prior = previous(seat);
  const load = (s: number) =>
    Object.fromEntries(Object.entries(previous(s).at(-1)?.weights ?? {}).filter(([k]) => combo[k]));
  const [weights, set] = useState<Record<string, number>>(() => load(first));
  const [row, setRow] = useState(0);
  const keys = Object.keys(weights);
  if (!opponents.length) return <p>No live opponent left to assign a range.</p>;
  const update = (k: string) => {
    const next = { ...weights };
    if (next[k] === 2) delete next[k];
    else next[k] = (next[k] ?? 0) + 1;
    set(next);
  };
  const preset = (list: string) =>
    set(
      Object.fromEntries(
        list
          .split(' ')
          .filter((k) => combo[k])
          .map((k) => [k, 1]),
      ),
    );
  const priorKeys = Object.keys(prior.at(-1)?.weights ?? {});
  return (
    <>
      <label>
        Whose hands are you considering?
        <select
          data-testid="range-seat"
          value={seat}
          onChange={(e) => {
            const n = Number(e.target.value);
            setSeat(n);
            set(load(n));
          }}
        >
          {opponents.map((p) => (
            <option key={p.seat} value={p.seat}>
              {p.name} · {p.pos}
            </option>
          ))}
        </select>
      </label>
      <small>
        {v.actions
          .filter((a) => a.seat === seat)
          .map((a) => a.street + ' · ' + describeAction(a))
          .join(' / ') || 'No voluntary action yet.'}
      </small>
      <p>
        Tap once for possible, twice for more likely, three times to remove. “s” means suited, “o” means
        offsuit. T is ten.
      </p>
      <div className="live-action-row">
        <button
          className="btn"
          data-testid="range-pairs"
          onClick={() => preset('AA KK QQ JJ TT 99 88 77 66 55 44 33 22')}
        >
          Pairs
        </button>
        <button
          className="btn"
          onClick={() =>
            preset('AKs AKo AQs AQo AJs AJo ATs ATo KQs KQo KJs KJo KTs KTo QJs QJo QTs QTo JTs JTo')
          }
        >
          Big cards
        </button>
        <button className="btn" onClick={() => set({})}>
          Clear
        </button>
      </div>
      <details>
        <summary>See the full range grid</summary>
        <div className="range-map" role="img" aria-label="Pairs on diagonal, suited above and offsuit below">
          {rangeGrid.flat().map((k) => (
            <span key={k} className={'weight-' + (weights[k] ?? 0)}>
              {k}
            </span>
          ))}
        </div>
        <small>
          Pairs run diagonally. Suited hands above, offsuit below. Brighter cells carry more weight.
        </small>
      </details>
      <strong>Choose a row, then a hand</strong>
      <div className="range-ranks">
        {rangeGrid.map((line, i) => (
          <button key={i} aria-pressed={i === row} onClick={() => setRow(i)}>
            {line[i][0]}
          </button>
        ))}
      </div>
      <div className="range-hands">
        {rangeGrid[row].map((k) => (
          <button
            key={k}
            data-testid={'range-' + k}
            disabled={!combo[k]}
            aria-pressed={!!weights[k]}
            onClick={() => update(k)}
          >
            {k}
            <small>
              {combo[k] ?? 0} · {weights[k] ?? 0}×
            </small>
          </button>
        ))}
      </div>
      <small>
        Counts exclude cards you see. {keys.length} hands · {keys.reduce((n, k) => n + combo[k], 0)} possible
        combinations. Weights express your read.
      </small>
      {!!prior.length && (
        <small>
          Since {prior.at(-1)?.street} · {keys.filter((k) => !priorKeys.includes(k)).length} added ·{' '}
          {priorKeys.filter((k) => !weights[k]).length} removed ·{' '}
          {keys.filter((k) => priorKeys.includes(k) && prior.at(-1)?.weights[k] !== weights[k]).length}{' '}
          reweighted
        </small>
      )}
      <button
        className="btn btn-primary range-save"
        data-testid="range-save"
        disabled={busy || !keys.length}
        onClick={() => send({ type: 'range', seat, weights })}
      >
        Save {v.street} read
      </button>
      <details>
        <summary>All selected hands</summary>
        {keys.map((k) => k + ' ×' + weights[k]).join(' · ')}
      </details>
    </>
  );
}

const routine = ['Situation', 'My hand', 'Their hands', 'Math', 'Decision'];
export function Routine({
  v,
  open,
  finish,
  compact = false,
}: {
  v: LiveView;
  open: (t: Tool) => void;
  finish: (reason: string) => void;
  compact?: boolean;
}) {
  const [step, setStep] = useState(0);
  const root = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    if (!compact || !root.current || step === 0) return;
    const nav = document.querySelector('.nav-tabs')?.getBoundingClientRect();
    const boundary = nav && nav.top > innerHeight / 2 ? nav.top : innerHeight;
    const over = root.current.getBoundingClientRect().bottom - boundary + 10;
    if (over > 0) window.scrollBy(0, over);
  }, [compact, step]);
  const hero = v.players[0],
    pot = v.pot;
  const last = v.actions.at(-1);
  const aggressor = [...v.actions].reverse().find((a) => a.type === 'raise' || a.type === 'bet');
  const own = v.actingSeat === 0 && !v.school.pending;
  const reads = v.school.reads;
  const reasons = v.price
    ? [
        'I can’t justify this price',
        'I beat enough of their range',
        'Worse hands may call my raise',
        'Better hands may fold',
      ]
    : ['Take the free option', 'Bet for worse hands to call', 'Try to fold out better hands'];
  const [risk, setRisk] = useState(Math.max(2, Math.round(pot / 2)));
  return (
    <section ref={root} className={'routine ' + (compact ? 'compact' : '')} data-testid="routine">
      <div className="row-between">
        <strong>
          {step + 1} / 5 · {routine[step]}
        </strong>
        {compact && (
          <button className="live-text" data-testid="routine-skip" onClick={() => finish('')}>
            Decide now
          </button>
        )}
      </div>
      <div className="route-progress">
        {routine.map((name, i) => (
          <i className={i <= step ? 'done' : ''} key={name} />
        ))}
      </div>
      {step === 0 && (
        <>
          <p>
            Your seat · {positions[hero.pos]} ({hero.pos}).{' '}
            {last ? describeAction(last) + '.' : 'The blinds are in.'}{' '}
            {v.players.filter((p) => !p.folded).length} players remain.{' '}
            {own ? 'It’s your turn. Who can act after you?' : 'Follow the action clockwise.'}
          </p>
          {!compact && (
            <button className="live-text" onClick={() => open('history')}>
              See the action trail
            </button>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <p>{v.advice?.guide ?? v.holding}</p>
          <button className="live-text" onClick={() => open('hands')}>
            Inspect cards and outs
          </button>
        </>
      )}
      {step === 2 && (
        <>
          <p>
            {aggressor && aggressor.street !== v.street ? describeAction(aggressor) + '. ' : ''}
            {v.advice?.range ?? 'Compare their bets with the cards that were visible at the time.'}
          </p>
          {!v.isComplete && (
            <button className="live-text" onClick={() => open('range')}>
              {reads.length ? 'Update your read' : 'Build a range'}
            </button>
          )}
        </>
      )}
      {step === 3 && (
        <>
          <p>{v.advice?.topic}</p>
          {own && <PriceStrip v={v} />}
          {!compact && (
            <details>
              <summary>Thinking of bluffing?</summary>
              <p>
                Assume you lose if called. How often must everyone fold? Use the additional chips you risk,
                including the call when raising.
              </p>
              <label>
                Risk ${risk}
                <input
                  aria-label="Bluff risk"
                  type="range"
                  min={1}
                  max={Math.max(1, hero.stack)}
                  value={risk}
                  onChange={(e) => setRisk(+e.target.value)}
                />
              </label>
              <strong>
                ${risk} ÷ ${pot + risk} = {Math.round((1000 * risk) / (pot + risk)) / 10}% folds
              </strong>
              <p>Example before fees. Only use legal sizes when playing. A draw may also win if called.</p>
            </details>
          )}
        </>
      )}
      {step === 4 && (
        <>
          <p>Which reason fits your plan? You still choose the action.</p>
          {own &&
            reasons.map((r) => (
              <button className="btn reason" key={r} onClick={() => finish(r)}>
                {r}
              </button>
            ))}
        </>
      )}
      <div className="live-action-row">
        {step > 0 && (
          <button className="btn" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        {step < 4 ? (
          <button className="btn btn-primary" data-testid="routine-next" onClick={() => setStep(step + 1)}>
            {routine[step + 1]} →
          </button>
        ) : (
          <button className="btn" onClick={() => finish('')}>
            Back to table
          </button>
        )}
      </div>
    </section>
  );
}
export function Assessment({ v, send, busy }: StudyProps) {
  const j = v.school.journal.at(-1)!;
  return (
    <div data-testid="assess">
      <div className="section-eyebrow">Result hidden · {j.street}</div>
      <h2>How was your reasoning?</h2>
      <p>
        You chose {j.action}. {j.note || 'Did you consider their hands, your price and alternatives?'}
      </p>
      <div className="live-action-row">
        {(['Sound', 'Unsure', 'Rethink'] as const).map((r) => (
          <button
            className="btn"
            data-testid={'rate-' + r}
            key={r}
            disabled={busy}
            onClick={() => send({ type: 'rate', rating: r })}
          >
            {r}
          </button>
        ))}
      </div>
      <button className="live-text" disabled={busy} onClick={() => send({ type: 'rate', rating: 'Skip' })}>
        Skip and reveal
      </button>
    </div>
  );
}
export function Debrief({ v }: { v: LiveView }) {
  const j = v.school.journal.at(-1);
  const current = j?.id === v.handId ? j : null;
  const good = current?.rating === 'Sound',
    bad = current?.rating === 'Rethink';
  const outcome = v.players[0].stack - v.players[0].start;
  const verdict =
    outcome > 0
      ? good
        ? 'Keep the process you liked. A win alone cannot validate it.'
        : bad
          ? 'You won chips but questioned your reasoning. Retry this spot blind.'
          : 'Which parts would you repeat if you lost?'
      : outcome < 0
        ? good
          ? 'You backed your reasoning. A loss alone cannot disprove it.'
          : bad
            ? 'You questioned the decision. Revisit the price and your read separately.'
            : 'Would you still question the decision if you won?'
        : 'Chips were unchanged. Evaluate the information you used.';
  return (
    <div className="study-stack" data-testid="debrief">
      {current && (
        <div className="live-math">
          <strong>
            Your assessment · {current.rating && current.rating !== 'Skip' ? current.rating : 'Unrated'}
          </strong>
          <p>{verdict}</p>
          <small>
            {current.missed ? 'A calculation needs review. ' : ''}
            {current.math}
          </small>
        </div>
      )}
      {v.school.reflect.map((r, i) => (
        <p key={i}>Your observation · {r}</p>
      ))}
      {!!v.shownReads.length && (
        <details open>
          <summary>Compare your ranges</summary>
          {v.shownReads.map((r, i) => (
            <p key={i}>
              {v.players[r.seat].name} · {r.street} ·{' '}
              {r.actual
                ? `${r.actual} · ${r.weight ? 'included at ' + r.weight + '×' : 'outside your range'}`
                : 'No cards shown'}
            </p>
          ))}
          <small>One revealed hand cannot prove a range. Consider what else could take that line.</small>
        </details>
      )}
    </div>
  );
}
export function Journal({ v, send, busy }: StudyProps) {
  const [only, filter] = useState(false);
  const [index, select] = useState(0);
  const [reveal, show] = useState(false);
  const list = [...v.school.journal].reverse().filter((j) => !only || j.marked);
  const j = list[index];
  function change(n: number) {
    select(n);
    show(false);
  }
  return (
    <>
      <label className="live-mark">
        <input
          type="checkbox"
          checked={only}
          onChange={(e) => {
            filter(e.target.checked);
            change(0);
          }}
        />
        Marked decisions only
      </label>
      {!j ? (
        <p>No saved decisions here yet.</p>
      ) : (
        <>
          <div className="live-action-row">
            <button className="btn" disabled={index + 1 === list.length} onClick={() => change(index + 1)}>
              Earlier
            </button>
            <button className="btn" disabled={!index} onClick={() => change(index - 1)}>
              Later
            </button>
          </div>
          <small>
            {index + 1} of {list.length} · {new Date(j.date).toLocaleDateString()} · {j.street} · {j.seat}
          </small>
          <strong>
            Holding {j.cards} · Pot ${j.pot}
          </strong>
          <p>
            {j.board || 'No board yet'} · {j.cost ? '$' + j.cost + ' to call' : 'Check for free'}
          </p>
          <p>{j.line || 'Blinds posted'}</p>
          {!reveal ? (
            <>
              <h3>What would you do today?</h3>
              <div className="live-action-row">
                {j.options.map((o) => (
                  <button
                    className="btn"
                    key={o}
                    data-testid={'retry-' + o}
                    disabled={busy}
                    onClick={() => {
                      send({ type: 'retry', id: j.id, at: j.at, choice: o });
                      show(true);
                    }}
                  >
                    {o}
                  </button>
                ))}
              </div>
              <button className="btn" data-testid="show-reason" onClick={() => show(true)}>
                Show original reasoning
              </button>
            </>
          ) : (
            <div className="live-math" data-testid="blind-review">
              <strong>
                Originally {j.action}
                {j.revisit ? ' · Retry ' + j.revisit : ''}
              </strong>
              <p>{j.note}</p>
              <p>{j.math}</p>
              {j.net !== undefined && (
                <details>
                  <summary>Reveal hand result</summary>Net ${j.net}
                </details>
              )}
            </div>
          )}
          <small>
            Rehearsal leaves the original hand and chips intact. Up to 150 decisions stay here, with marked
            spots kept first. Full histories remain in Review.
          </small>
        </>
      )}
    </>
  );
}
export function Report({ v, open }: { v: LiveView; open: (t: Tool) => void }) {
  const c = v.school;
  const rows = Object.entries(c.sessionSkills).sort(
    (a, b) => b[1].right / b[1].total - a[1].right / a[1].total,
  );
  const weak = rows.filter(([, s]) => s.total > s.right && s.streak < 2).at(-1);
  const pick = lessons.find((l) => l[0] === v.suggested)!;
  const net = c.cash.stacks[0] - v.invested;
  return (
    <div className="study-stack" data-testid="report">
      <div className="section-eyebrow">
        {c.ended ? 'Cashed out' : 'This session'} · {Math.floor(c.seconds / 60)}m {Math.floor(c.seconds % 60)}
        s active
      </div>
      <h2>
        {c.completed} hands · {c.decisions} decisions
      </h2>
      <p>
        {c.cash.count} table hands · {c.completed - c.cash.count} training. Buy-ins ${v.invested} ·{' '}
        {c.ended ? 'Cash-out' : 'Stack after last hand'} ${c.cash.stacks[0]} · Net {net < 0 ? '−' : '+'}$
        {Math.abs(net)}.
      </p>
      <small>
        Table costs across all players ${c.fees}. Active time counts up to two minutes between taps.
      </small>
      <p>
        Level {c.level} · {stages[c.level - 1][0]} · {c.score}/3 in a row
      </p>
      {rows.length > 0 && (
        <div className="live-math">
          {rows.map(([k, s]) => (
            <div className="row-between" key={k}>
              <span>{k}</span>
              <strong>
                {s.right} / {s.total}
              </strong>
            </div>
          ))}
        </div>
      )}
      {rows
        .filter(([, s]) => s.streak >= 2)
        .map(([k, s]) => (
          <small key={k}>
            {k} · {s.streak} correct in a row
          </small>
        ))}
      <p>
        {c.assessed} decisions rated before reveal · {c.rethink} to rethink
      </p>
      {weak && (
        <div className="live-math">
          <strong>Revisit {weak[0]}</strong>
          <p>{c.missed[weak[0] as keyof typeof c.missed]}</p>
        </div>
      )}
      <strong>Next practice · {pick[1]}</strong>
      <p>{pick[2]} Try three examples, then one shuffled orbit.</p>
      <button className="btn" onClick={() => open('journal')}>
        Replay without the result
      </button>
      {!c.ended && (
        <button className="btn" onClick={() => open('drills')}>
          Training dealer
        </button>
      )}
      {c.previous && <small>Previous session · {c.previous}</small>}
    </div>
  );
}
