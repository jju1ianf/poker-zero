import React, { useEffect, useRef, useState } from 'react';
import { InstructorMode, LiveMove, LiveRequest, LiveView, formatCard } from '@poker-zero/poker-engine';
import { ArrowLeft, BookOpen, History, Pause, Play, SlidersHorizontal } from 'lucide-react';
import { api, UserSettings } from '../api';
import { LiveFelt, describeAction, positions } from './LiveFelt';
import { LiveActions, LiveResult, LiveSheet } from './LiveDecisions';
import '../live.css';

interface Props {
  settings: UserSettings;
  returning: boolean;
  onOpen: () => void;
  onExit: () => void;
  onReview: (handId: string) => void;
}
const modes: [InstructorMode, string, string][] = [
  [
    'auto',
    'Adaptive',
    'Start with a teaching deal. Questions taper off as you answer correctly. Missed skills return.',
  ],
  ['always', 'Every street', 'Practice following the action and explaining each decision.'],
  ['off', 'Free play', 'Play without prompts. Open the instructor when you need it.'],
];

function LiveHistory({ v, seat }: { v: LiveView; seat?: number }) {
  return (
    <div className="live-log">
      {['preflop', 'flop', 'turn', 'river'].map((st, i) => {
        const rows = v.actions.filter((a) => a.street === st && (seat === undefined || a.seat === seat));
        const blinds = v.players.filter(
          (p) => ['SB', 'BB'].includes(p.pos) && (seat === undefined || p.seat === seat),
        );
        if (!rows.length && (i > 0 || !blinds.length)) return null;
        return (
          <section key={st}>
            <div className="section-eyebrow">
              {st} ·{' '}
              {i === 0
                ? 'Blinds $1/$2'
                : v.board
                    .slice(0, i + 2)
                    .map(formatCard)
                    .join(' ')}
            </div>
            {i === 0 &&
              blinds
                .sort((a, b) => Number(b.pos === 'SB') - Number(a.pos === 'SB'))
                .map((p) => (
                  <div key={p.seat}>
                    {p.name} posted ${p.pos === 'SB' ? 1 : 2}
                  </div>
                ))}
            {rows.map((a) => (
              <div className="row-between" key={a.index}>
                <span>{describeAction(a)}</span>
                <small>Pot ${a.potAfter}</small>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

export const LiveTable: React.FC<Props> = ({ settings, returning, onOpen, onExit, onReview }) => {
  const [v, setView] = useState<LiveView | null>(null);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'history' | 'coach' | 'settings' | number | null>(null);
  const [mode, setMode] = useState<InstructorMode>('auto');
  const [hintAt, setHintAt] = useState('');
  const lock = useRef(false);
  const didOpen = useRef(false);
  async function submit(cmd: LiveRequest) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const view = await api.liveTable(cmd);
      setView(view);
      onOpen();
      setPanel(null);
      if (view.isComplete || (cmd.type === 'move' && ['deal', 'restart'].includes(cmd.move.type)))
        setAuto(false);
    } catch (e) {
      setAuto(false);
      setPanel(null);
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function send(move: LiveMove) {
    if (!v) return;
    void submit({ type: 'move', move, handId: v.handId, revision: v.revision });
  }
  useEffect(() => {
    if (returning && !didOpen.current) {
      didOpen.current = true;
      void submit({ type: 'open' });
    }
  }, [returning]);
  useEffect(() => {
    if (
      !v ||
      busy ||
      !auto ||
      error ||
      panel !== null ||
      v.question ||
      v.feedback ||
      v.actingSeat === 0 ||
      v.isComplete
    )
      return;
    const timer = setTimeout(() => {
      if (document.hidden || document.querySelector('.drawer-backdrop, [aria-modal="true"]')) {
        setAuto(false);
        return;
      }
      send({ type: 'step' });
    }, 1350);
    return () => clearTimeout(timer);
  }, [v, busy, auto, panel, error]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [v?.handId, v?.revision]);
  const warning = error && (
    <div className="callout callout-coral" role="alert">
      {error}{' '}
      <button className="btn" onClick={() => submit({ type: 'open', mode })}>
        Reload saved table
      </button>
    </div>
  );
  if (!v && returning) return <div className="panel">{warning || 'Opening the saved table…'}</div>;
  if (!v)
    return (
      <section className="live-intro" data-testid="live-intro">
        <button className="live-text" onClick={onExit}>
          <ArrowLeft size={16} /> Practice tables
        </button>
        <div className="live-invite">
          <div className="section-eyebrow">No-limit Hold’em · Nine seats</div>
          <h1>Take a seat at $1/$2</h1>
          <p>
            $200 in practice chips. You’re on the button. The next two seats post the blinds. Watch who acts,
            read your hand, then price the call. You make every decision.
          </p>
        </div>
        <h2>Choose your instructor</h2>
        <div className="live-modes">
          {modes.map(([id, name, detail]) => (
            <button
              key={id}
              data-testid={`live-start-${id}`}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
            >
              <strong>{name}</strong>
              <small>{detail}</small>
            </button>
          ))}
        </div>
        {warning}
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => submit({ type: 'open', mode })}
          data-testid="live-start"
        >
          {mode === 'off' ? 'Deal a shuffled hand' : 'Start the teaching hand'}
        </button>
        <small>Simulated opponents · No rake or tips · Saved locally</small>
      </section>
    );

  const p = typeof panel === 'number' ? v.players[panel] : null;
  const q = v.question,
    feedback = v.feedback;
  const selected = modes.find((a) => a[0] === v.mode)!;
  const header = `$1/$2 · ${v.scripted ? 'Lesson' : 'Hand ' + v.hand}`;
  const point = v.handId + '-' + v.actions.length;
  const open = (next: typeof panel) => {
    setAuto(false);
    setPanel(next);
    if (next === 'coach' || next === 0) setHintAt(point);
  };
  const review = () => onReview(v.handId);
  const title =
    panel === 'coach'
      ? 'What matters now?'
      : panel === 'settings'
        ? 'Table & instructor'
        : p
          ? `${p.name} · ${p.pos}`
          : 'Action history';
  return (
    <div className="live-root" data-testid="live-table" data-revision={v.revision} data-hand={v.handId}>
      <div className="live-bar">
        <button aria-label="Back to practice tables" className="live-text" onClick={onExit}>
          <ArrowLeft size={17} />
        </button>
        <strong>{header}</strong>
        <button className="live-text" onClick={() => open('settings')} data-testid="live-settings">
          <SlidersHorizontal size={15} />
          {selected[1]}
        </button>
        <button
          aria-label="Action history"
          className="live-text"
          onClick={() => open('history')}
          data-testid="live-history"
        >
          <History size={17} />
        </button>
        <button
          aria-label="Explain this spot"
          className="live-text"
          onClick={() => open('coach')}
          data-testid="live-coach"
        >
          <BookOpen size={17} />
        </button>
      </div>
      {warning}
      <div className="live-stage">
        <LiveFelt v={v} settings={settings} onSeat={(i) => open(i)} />
        <div className="live-side">
          <div className="live-decision" aria-live="polite" data-testid="live-decision" aria-busy={busy}>
            {v.isComplete ? (
              <LiveResult v={v} send={send} busy={busy} fourColor={settings.fourColorDeck} review={review} />
            ) : feedback ? (
              <div className="live-feedback" data-testid="live-feedback">
                <strong>{feedback.right ? 'Correct' : `Answer · ${feedback.answer}`}</strong>
                <p>{feedback.why}</p>
                <button
                  className="btn btn-primary"
                  disabled={busy}
                  data-testid="live-continue"
                  onClick={() => send({ type: 'continue' })}
                >
                  Continue
                </button>
              </div>
            ) : q ? (
              <div data-testid="live-question" data-skill={q.skill}>
                <div className="section-eyebrow">Instructor · {q.skill}</div>
                <h2>{q.prompt}</h2>
                <div className={`live-options ${q.options.every((x) => x.length <= 9) ? 'is-short' : ''}`}>
                  {q.options.map((option, i) => (
                    <button
                      className="btn"
                      key={option}
                      disabled={busy}
                      data-testid={`live-answer-${i}`}
                      onClick={() => send({ type: 'answer', choice: i })}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            ) : v.actingSeat === 0 ? (
              <LiveActions
                key={point}
                hint={hintAt === point || v.answers.some((a) => a.at === v.actions.length)}
                v={v}
                send={send}
                busy={busy}
              />
            ) : (
              <div className="live-watch" data-testid="live-watch">
                <div className="live-question-top">
                  <strong>{v.players[v.actingSeat!].name} to act</strong>
                  <button
                    className="live-text"
                    aria-pressed={auto}
                    onClick={() => setAuto(!auto)}
                    data-testid="live-auto"
                  >
                    {auto ? <Pause size={14} /> : <Play size={14} />}
                    {auto ? 'Pause' : 'Auto'}
                  </button>
                </div>
                {v.mode !== 'off' && <p className="live-cue">{v.advice?.cue}</p>}
                <div className="live-action-row">
                  <button
                    className="btn"
                    disabled={busy}
                    data-testid="live-fast"
                    onClick={() => {
                      setAuto(false);
                      send({ type: 'fast' });
                    }}
                  >
                    Next stop
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={busy}
                    data-testid="live-step"
                    onClick={() => send({ type: 'step' })}
                  >
                    Next action
                  </button>
                </div>
              </div>
            )}
          </div>
          {!v.isComplete && (
            <div className="live-tip">
              {v.scripted ? 'Teaching deal · ' : ''}
              {v.mode === 'off'
                ? 'Tap any seat to see its actions.'
                : q || feedback
                  ? 'Answer before acting. You can change the instructor above.'
                  : v.actingSeat === 0
                    ? 'Tap the book for help with your hand, the price and their range.'
                    : 'Next stop skips to a question, your turn or the result.'}
            </div>
          )}
          <details className="live-inline-log">
            <summary>Action history · {v.actions.length}</summary>
            <LiveHistory v={v} />
          </details>
        </div>
      </div>
      {panel !== null && (
        <LiveSheet title={title} close={() => setPanel(null)}>
          {panel === 'history' ? (
            <LiveHistory v={v} />
          ) : panel === 'settings' ? (
            <>
              <strong>$1/$2 · Nine players · No rake</strong>
              <div className="live-modes">
                {modes.map(([id, name, detail]) => (
                  <button
                    disabled={busy}
                    key={id}
                    data-testid={`live-mode-${id}`}
                    aria-pressed={v.mode === id}
                    onClick={() => send({ type: 'mode', mode: id })}
                  >
                    <strong>{name}</strong>
                    <small>{id === 'auto' ? 'Fewer prompts as you master each skill.' : detail}</small>
                  </button>
                ))}
              </div>
              <small>
                Changes apply to this table. The first teaching deal stays fixed. Every subsequent deal is
                shuffled.
              </small>
              <strong>Instructor record</strong>
              {!v.answers.length && !Object.keys(v.skills).length && (
                <small>Answer a question to see your progress.</small>
              )}
              {Object.entries(v.skills).map(([k, stat]) => (
                <div className="row-between" key={k}>
                  <span>{k}</span>
                  <strong>
                    {stat.right} / {stat.total}
                  </strong>
                </div>
              ))}
              <p>
                In adaptive mode, a skill gets fewer checks after two correct answers in a row. Misses bring
                it back.
              </p>
              <p>
                Session buy-ins ${v.invested}. Opponents who fall below $2 top up to $200. Your own top-ups
                require a tap.
              </p>
              {v.isComplete && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => send({ type: 'restart', mode: 'auto' })}
                >
                  New session with teaching deal
                </button>
              )}
              <button className="btn" onClick={onExit}>
                Return to practice tables
              </button>
            </>
          ) : panel === 'coach' ? (
            <>
              {v.advice && (
                <>
                  <p>{v.advice.cue}</p>
                  <div className="live-math">
                    <strong>Your hand</strong>
                    <p>{v.advice.guide}</p>
                  </div>
                  <div className="live-math">
                    <strong>Price</strong>
                    <p>{v.advice.price}</p>
                  </div>
                  <div className="live-math">
                    <strong>Possible hands</strong>
                    <p>{v.advice.range}</p>
                  </div>
                </>
              )}
              <strong>When to do the math</strong>
              <p>
                Before the flop, follow the raises and count players behind you. On the flop or turn, count
                outs only when a card can help. Price a call whenever you face a bet.
              </p>
              <p>
                On the river, no cards remain. Compare the price with how often you beat the hands this player
                would bet. Before raising, name a worse hand that calls or a better one that folds.
              </p>
              <strong>When to think about game theory</strong>
              <p>
                Before betting, switch seats mentally. If you only bet strong hands, opponents could fold
                every weak hand. Which bluffs make your bets harder to read? When facing a bet, ask how often
                they need to bluff for a call to pay.
              </p>
              <p>
                When others act, track how their bets change the hands you expect. You can learn from the
                action even after folding.
              </p>
            </>
          ) : (
            p && (
              <>
                <strong>
                  {positions[p.pos]} · ${p.stack} left
                </strong>
                <p>
                  {p.cards ? p.cards.map(formatCard).join(' ') : 'Private cards hidden'} ·{' '}
                  {p.folded ? 'Folded' : p.allIn ? 'All-in' : 'At the table'}
                </p>
                {p.seat === 0 ? (
                  <p>{v.advice?.guide || v.holding}</p>
                ) : (
                  <p>
                    Follow this player’s actions below. A bet can come from several different hands. Look at
                    the size, position and cards on the board.
                  </p>
                )}
                <LiveHistory v={v} seat={p.seat} />
              </>
            )
          )}
        </LiveSheet>
      )}
    </div>
  );
};
