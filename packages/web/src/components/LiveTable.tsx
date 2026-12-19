import React, { useEffect, useRef, useState } from 'react';
import { InstructorMode, LiveMove, LiveRequest, LiveView, formatCard } from '@poker-zero/poker-engine';
import { ArrowLeft, BookOpen, History, Pause, Play, SlidersHorizontal } from 'lucide-react';
import { api, UserSettings } from '../api';
import { LiveFelt, describeAction, positions } from './LiveFelt';
import { LiveActions, LiveResult, LiveSheet } from './LiveDecisions';
import { defaultHouse, Card, stages } from '@poker-zero/poker-engine';
import {
  Tool,
  toolNames,
  Routine,
  LevelPicker,
  TrainingDealer,
  HandLens,
  Assessment,
  HouseOptions,
  Journal,
  Report,
  RangeBuilder,
  Chips,
} from './LiveStudy';
import '../live.css';
import '../school.css';

interface Props {
  settings: UserSettings;
  returning: boolean;
  onOpen: () => void;
  onExit: () => void;
  onReview: (handId: string) => void;
}
const modes: [InstructorMode, string, string][] = [
  ['auto', 'Adaptive', 'Learn one skill at a time. Start with who acts next and what you can do.'],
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
            {i === 0 && !!v.straddle && (seat === undefined || seat === (v.buttonSeat + 3) % 9) && (
              <div>{v.players[(v.buttonSeat + 3) % 9].name} straddled $4</div>
            )}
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
  const [panel, setPanel] = useState<Tool | null>(null);
  const [house, setHouse] = useState(defaultHouse);
  const [level, setLevel] = useState(1);
  const [highlight, setHighlight] = useState('');
  const [card, setCard] = useState<Card>();
  const [tracked, track] = useState<number>();
  const [plan, setPlan] = useState({ point: '', reason: '' });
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
      if (cmd.type !== 'move' || cmd.move.type !== 'retry') setPanel(null);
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
  React.useLayoutEffect(() => {
    if (panel !== null) return;
    window.scrollTo(0, 0);
    const box = document.querySelector('.live-decision:not(.ended)');
    const nav = document.querySelector('.nav-tabs')?.getBoundingClientRect();
    if (!box || !v || v.isComplete || !nav || nav.top < innerHeight / 2) return;
    const rect = box.getBoundingClientRect();
    const overflow = rect.bottom - nav.top + 7;
    if (overflow > 0) window.scrollBy(0, Math.min(overflow, Math.max(0, rect.top - 62)));
  }, [v?.handId, v?.revision, plan.point]);
  const warning = error && (
    <div className="callout callout-coral" role="alert">
      {error}{' '}
      <button className="btn" onClick={() => submit({ type: 'open', mode, level, house })}>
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
            Start with $200 in practice chips. You have the dealer button. The next two seats post $1 and $2
            before anyone acts.
          </p>
        </div>
        <div className="row-between">
          <h2>Instructor</h2>
          <button className="live-text" data-testid="intro-level" onClick={() => setPanel('levels')}>
            Level {level} · {stages[level - 1][0]} ›
          </button>
        </div>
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
          onClick={() => submit({ type: 'open', mode, level, house })}
          data-testid="live-start"
        >
          {mode === 'off' || house.straddle ? 'Buy in for $200 and play' : 'Start the teaching hand'}
        </button>
        <div className="live-action-row">
          <button className="btn" data-testid="intro-drills" onClick={() => setPanel('drills')}>
            Train a spot
          </button>
          <button className="btn" data-testid="intro-house" onClick={() => setPanel('costs')}>
            Casino settings
          </button>
        </div>
        <small>Practice chips · Saved locally · No real money</small>
        {panel !== null && typeof panel === 'string' && (
          <LiveSheet close={() => setPanel(null)} title={toolNames[panel]}>
            {panel === 'levels' ? (
              <LevelPicker
                level={level}
                choose={(n) => {
                  setLevel(n);
                  setMode('auto');
                  setPanel(null);
                }}
              />
            ) : panel === 'drills' ? (
              <TrainingDealer choose={(scenario) => submit({ type: 'open', mode, house, level, scenario })} />
            ) : (
              <HouseOptions
                initial={house}
                apply={(h) => {
                  setHouse(h);
                  setPanel(null);
                }}
              />
            )}
          </LiveSheet>
        )}
      </section>
    );

  const p = typeof panel === 'number' ? v.players[panel] : null;
  const q = v.question,
    feedback = v.feedback;
  const selected = modes.find((a) => a[0] === v.mode)!;
  const c = v.school;
  const header = `$1/$2 · ${c.ended ? 'Report' : v.scenario ? 'Drill' : v.scripted ? 'Lesson' : 'Hand ' + v.hand}`;
  const boardId = v.handId + v.board.length;
  const props = { v, busy, send };
  const point = v.handId + '-' + v.actions.length;
  const open = (next: typeof panel) => {
    setAuto(false);
    setPanel(next);
    if (next === 'hands') setCard(undefined);
    if (next === 'range') track(undefined);
    if (next === 'coach' || next === 'hands' || next === 0) setHintAt(point);
  };
  const review = () => onReview(v.handId);
  const finish = (reason: string) => {
    setPlan({ point, reason });
    setPanel(null);
  };
  const title = typeof panel === 'string' ? toolNames[panel] : p ? `${p.name} · ${p.pos}` : '';
  const train = (
    <TrainingDealer
      ready={v.isComplete && !c.ended}
      suggested={v.suggested}
      choose={(scenario) => send({ type: 'deal', scenario })}
    />
  );
  const fastTools = ['coach', 'range', 'hands', 'journal', 'report'] as const;
  return (
    <div className="live-root" data-testid="live-table" data-revision={v.revision} data-hand={v.handId}>
      <div className="live-bar">
        <button aria-label="Back to practice tables" className="live-text" onClick={onExit}>
          <ArrowLeft size={17} />
        </button>
        <strong>{header}</strong>
        <button
          className="live-text"
          disabled={c.pending || c.ended}
          onClick={() => open('settings')}
          data-testid="live-settings"
        >
          <SlidersHorizontal size={15} />
          {v.mode === 'auto' ? 'Level ' + c.level : selected[1]}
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
      {c.ended ? (
        <section className="live-decision ended">
          <Report v={v} open={open} />
          <button
            className="btn btn-primary"
            data-testid="buy-in"
            onClick={() => send({ type: 'restart', mode: v.mode })}
          >
            Buy in again · $200
          </button>
        </section>
      ) : (
        <div className="live-stage">
          <LiveFelt
            v={v}
            settings={settings}
            highlight={highlight === boardId}
            onCard={(item) => {
              open('hands');
              setCard(item);
            }}
            onSeat={(i) => open(i)}
          />
          <div className="live-side">
            <div className="live-decision" aria-live="polite" data-testid="live-decision" aria-busy={busy}>
              {c.pending ? (
                <Assessment {...props} />
              ) : v.isComplete ? (
                <LiveResult
                  v={v}
                  send={send}
                  busy={busy}
                  fourColor={settings.fourColorDeck}
                  review={review}
                  open={open}
                />
              ) : feedback ? (
                <div className="live-feedback" data-testid="live-feedback">
                  <strong>
                    {feedback.skill === 'Watch'
                      ? 'Observation saved'
                      : feedback.right
                        ? 'Correct'
                        : `Answer · ${feedback.answer}`}
                  </strong>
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
              ) : v.actingSeat === 0 &&
                v.mode === 'auto' &&
                c.level <= 2 &&
                !c.legacyLesson &&
                plan.point !== point &&
                !v.scenario ? (
                <Routine v={v} key={point} compact open={open} finish={finish} />
              ) : v.actingSeat === 0 ? (
                <LiveActions
                  key={point}
                  paused={panel !== null}
                  reason={plan.point === point ? plan.reason : ''}
                  coach={() => open('coach')}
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
                  {v.mode !== 'off' && <p className="live-cue">{v.advice?.topic}</p>}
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
            {v.scenario && (
              <div className="live-tip drill-info">
                <strong>{v.scenario[1]}</strong> · {v.scenario[2]}{' '}
                <small>First {c.setup} actions staged · Separate stack</small>
              </div>
            )}
            {!c.pending && (
              <div className="study-tools">
                {fastTools
                  .filter((k) => !v.isComplete || !['coach', 'range'].includes(k))
                  .map((k) => (
                    <button className="live-text" key={k} data-testid={'tool-' + k} onClick={() => open(k)}>
                      {
                        {
                          coach: '5 steps',
                          range: 'Ranges',
                          hands: 'Cards',
                          journal: 'Previous',
                          report: 'Report',
                        }[k]
                      }
                    </button>
                  ))}
              </div>
            )}
            {!v.isComplete && !c.pending && (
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
            <button className="trail" onClick={() => open('history')}>
              {v.actions.slice(-3).map((a) => (
                <span key={a.index}>{describeAction(a)}</span>
              ))}
            </button>
            <details className="live-inline-log">
              <summary>Action history · {v.actions.length}</summary>
              <LiveHistory v={v} />
            </details>
          </div>
        </div>
      )}
      {panel !== null && (
        <LiveSheet key={String(panel)} title={title} close={() => setPanel(null)}>
          {panel === 'levels' ? (
            <LevelPicker level={c.level} v={v} choose={(level) => send({ type: 'level', level })} />
          ) : panel === 'drills' ? (
            train
          ) : panel === 'costs' ? (
            <HouseOptions initial={c.house} apply={(house) => send({ type: 'settings', house })} />
          ) : panel === 'report' ? (
            <>
              <Report v={v} open={open} />
              {v.isComplete && !c.ended && (
                <button
                  className="btn btn-primary"
                  data-testid="cashout"
                  onClick={() => send({ type: 'cashout' })}
                >
                  Cash out ${c.cash.stacks[0]} in practice chips
                </button>
              )}
            </>
          ) : panel === 'journal' ? (
            <Journal {...props} />
          ) : panel === 'hands' ? (
            <HandLens
              v={v}
              card={card}
              highlight={highlight === boardId}
              toggle={() => {
                setHighlight(highlight === boardId ? '' : boardId);
                setPanel(null);
              }}
            />
          ) : panel === 'range' ? (
            <RangeBuilder {...props} initial={tracked} />
          ) : panel === 'history' ? (
            <LiveHistory v={v} />
          ) : panel === 'settings' ? (
            <>
              <strong>
                Level {c.level} · {stages[c.level - 1][0]} · {c.score}/3
              </strong>
              <div className="study-menu">
                {(['levels', 'drills', 'costs', 'report', 'journal', 'history'] as const).map((k) => (
                  <button className="btn" data-testid={'menu-' + k} key={k} onClick={() => open(k)}>
                    {toolNames[k]}
                  </button>
                ))}
              </div>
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
                Adaptive follows your learning path. Every street includes the full set of prompts. Switching
                modes keeps your cards.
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
                Answer three questions correctly in a row on the current topic to advance. Missed skills
                inform your next training deal.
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
                  {c.house.straddle ? 'New session with straddle' : 'New session with teaching deal'}
                </button>
              )}
              <button className="btn" onClick={onExit}>
                Return to practice tables
              </button>
            </>
          ) : panel === 'coach' ? (
            <>
              {v.advice && <Routine v={v} open={open} finish={finish} />}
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
                <Chips amount={p.stack} />
                {p.seat !== 0 && c.stats[p.seat] && (
                  <div className="live-math">
                    Across {c.stats[p.seat].hands} shuffled hands, {p.name} entered voluntarily{' '}
                    {c.stats[p.seat].entered} times and raised preflop {c.stats[p.seat].raised} times.{' '}
                    <small>Small samples can mislead. Training deals are excluded.</small>
                  </div>
                )}
                {p.seat !== 0 && !p.folded && !v.isComplete && !c.pending && (
                  <button
                    className="btn"
                    onClick={() => {
                      open('range');
                      track(p.seat);
                    }}
                  >
                    Build a range for {p.name}
                  </button>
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
