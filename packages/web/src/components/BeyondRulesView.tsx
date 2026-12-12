import React, { useMemo, useState } from 'react';
import {
  BEYOND_RULES_MODULES,
  BeyondModule,
  analyzeDraws,
  calculateCallEv,
  calculatePotOdds,
  evaluateBestFive,
  parseCards,
} from '@poker-zero/poker-engine';
import { Calculator, CheckCircle2, HelpCircle, Lightbulb, Sparkles } from 'lucide-react';
import { LessonProgressRow, api } from '../api';
import { Term } from './GlossaryTerm';
import { PlayingCard } from './PlayingCard';

interface BeyondRulesViewProps {
  lessonProgress: LessonProgressRow[];
  fourColor: boolean;
  onProgressSaved: (row: LessonProgressRow) => void;
}

const RANKS_HEADER = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

export const BeyondRulesView: React.FC<BeyondRulesViewProps> = ({
  lessonProgress,
  fourColor,
  onProgressSaved,
}) => {
  const [activeId, setActiveId] = useState<string>(BEYOND_RULES_MODULES[0].id);
  const completedSet = useMemo(
    () => new Set(lessonProgress.filter((l) => l.status === 'completed').map((l) => l.lessonId)),
    [lessonProgress],
  );
  const activeModule =
    BEYOND_RULES_MODULES.find((m) => m.id === activeId) ?? BEYOND_RULES_MODULES[0];

  const handleSelect = (id: string) => {
    setActiveId(id);
    api
      .updateResume({
        hasStarted: true,
        section: 'learn',
        routeKey: `beyond_${id}`,
        label: `Beyond the Rules · ${BEYOND_RULES_MODULES.find((m) => m.id === id)?.title ?? ''}`,
        stateJson: { moduleId: id },
      })
      .catch(() => {});
  };

  return (
    <div className="stack-md" style={{ maxWidth: 1120, margin: '0 auto' }}>
      <div className="panel-subtle stack-sm">
        <h2 style={{ fontSize: 24 }}>Beyond the Rules: Playing Thinking Poker</h2>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Move at your own pace, ask for a simpler example anytime, or expand the math when you want
          deeper intuition.
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {BEYOND_RULES_MODULES.map((m) => {
            const done = completedSet.has(`beyond_${m.id}`);
            return (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${activeId === m.id ? 'btn-primary' : ''}`}
                onClick={() => handleSelect(m.id)}
                data-testid={`beyond-tab-${m.id}`}
              >
                {m.number}. {m.title.split(':')[0]} {done ? '✓' : ''}
              </button>
            );
          })}
        </div>
      </div>

      <BeyondModulePanel
        key={activeModule.id}
        module={activeModule}
        fourColor={fourColor}
        onComplete={() => {
          api
            .saveLessonProgress(`beyond_${activeModule.id}`, {
              status: 'completed',
              stepIndex: 1,
              completedIndependently: true,
            })
            .then(onProgressSaved)
            .catch(() => {});
        }}
        onNext={() => {
          const i = BEYOND_RULES_MODULES.findIndex((m) => m.id === activeModule.id);
          if (i >= 0 && i < BEYOND_RULES_MODULES.length - 1) {
            handleSelect(BEYOND_RULES_MODULES[i + 1].id);
          }
        }}
        hasNext={
          BEYOND_RULES_MODULES.findIndex((m) => m.id === activeModule.id) <
          BEYOND_RULES_MODULES.length - 1
        }
      />
    </div>
  );
};

const BeyondModulePanel: React.FC<{
  module: BeyondModule;
  fourColor: boolean;
  onComplete: () => void;
  onNext: () => void;
  hasNext: boolean;
}> = ({ module, fourColor, onComplete, onNext, hasNext }) => {
  const [showSimpler, setShowSimpler] = useState(false);
  const [showDeepMath, setShowDeepMath] = useState(false);
  const [practicePick, setPracticePick] = useState<string | null>(null);
  const [freshPick, setFreshPick] = useState<string | null>(null);

  const selectedPractice = module.practiceOptions.find((o) => o.id === practicePick);
  const selectedFresh = module.freshChallengeOptions.find((o) => o.id === freshPick);

  const handlePractice = (optId: string) => {
    setPracticePick(optId);
    const opt = module.practiceOptions.find((o) => o.id === optId);
    api.recordAttempt({
      skillKey: module.id === 'poker_math' ? 'poker_math' : 'strategic_decisions',
      source: 'lesson',
      category: `beyond_${module.id}`,
      isCorrect: Boolean(opt?.isRecommended),
      usedHint: showSimpler,
    });
  };

  const handleFresh = (optId: string) => {
    setFreshPick(optId);
    const opt = module.freshChallengeOptions.find((o) => o.id === optId);
    api.recordAttempt({
      skillKey: module.id === 'poker_math' ? 'poker_math' : 'strategic_decisions',
      source: 'lesson',
      category: `beyond_${module.id}_fresh`,
      isCorrect: Boolean(opt?.isRecommended),
      usedHint: false,
    });
    if (opt?.isRecommended) onComplete();
  };

  return (
    <div className="panel stack-lg">
      <div className="row-between">
        <div>
          <span className="badge badge-gold">Module {module.number} of 6</span>
          <h3 style={{ fontSize: 25, marginTop: 4 }}>{module.title}</h3>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 2 }}>
            {module.subtitle}
          </div>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSimpler((v) => !v)}
          >
            <Lightbulb size={15} />
            {showSimpler ? 'Hide simpler example' : 'Ask for a simpler example'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowDeepMath((v) => !v)}
          >
            <Calculator size={15} />
            {showDeepMath ? 'Hide math / depth' : 'Show math / go deeper'}
          </button>
        </div>
      </div>

      {showSimpler && (
        <div className="callout callout-emerald stack-sm">
          <strong>{module.simplerExample.heading}</strong>
          <p style={{ margin: 0, fontSize: 14.5 }}>{module.simplerExample.explanation}</p>
        </div>
      )}

      {showDeepMath && (
        <div className="callout callout-blue stack-sm">
          <strong>{module.deepMathNote.heading}</strong>
          <p style={{ margin: 0, fontSize: 14.5 }}>{module.deepMathNote.body}</p>
        </div>
      )}

      {/* Worked Example */}
      <div className="panel-subtle stack-sm">
        <strong style={{ fontSize: 16 }}>{module.workedExample.heading}</strong>
        {module.workedExample.paragraphs.map((p, i) => (
          <p key={i} style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)' }}>
            {p}
          </p>
        ))}
        {(module.workedExample.cards || module.workedExample.board) && (
          <div className="row-wrap" style={{ gap: 20, marginTop: 6 }}>
            {module.workedExample.cards && (
              <div className="stack-sm">
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Your Cards</span>
                <div className="card-row" style={{ gap: 6 }}>
                  {parseCards(module.workedExample.cards).map((c) => (
                    <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                  ))}
                </div>
              </div>
            )}
            {module.workedExample.board && (
              <div className="stack-sm">
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Shared Board</span>
                <div className="card-row" style={{ gap: 6 }}>
                  {parseCards(module.workedExample.board).map((c) => (
                    <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Specialized Interactive Lab for each of the 6 modules */}
      {module.interactiveType === 'position_replay' && <PositionInteractiveLab fourColor={fourColor} />}
      {module.interactiveType === 'board_texture' && <BoardTextureInteractiveLab fourColor={fourColor} />}
      {module.interactiveType === 'pot_odds_slider' && <PotOddsInteractiveLab />}
      {module.interactiveType === 'why_bet_classifier' && <WhyBetInteractiveLab fourColor={fourColor} />}
      {module.interactiveType === 'range_filter' && <RangeFilterInteractiveLab fourColor={fourColor} />}
      {module.interactiveType === 'live_table_sim' && <LiveTableInteractiveLab />}

      {/* Guided Interactive Practice */}
      <div className="callout callout-gold stack-sm">
        <strong>Your Turn: Guided Decision</strong>
        <p style={{ margin: 0, fontSize: 15 }}>{module.practicePrompt}</p>
        <div className="stack-sm" style={{ marginTop: 6 }}>
          {module.practiceOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`btn ${practicePick === opt.id ? 'btn-primary' : ''}`}
              style={{ justifyContent: 'flex-start', textAlign: 'left' }}
              onClick={() => handlePractice(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {selectedPractice && (
          <div
            className={`callout ${
              selectedPractice.isRecommended ? 'callout-emerald' : 'callout-coral'
            }`}
            style={{ fontSize: 14 }}
          >
            {selectedPractice.feedback}
          </div>
        )}
      </div>

      {/* Fresh Unassisted Challenge */}
      <div className="panel-subtle stack-sm">
        <div className="row-wrap">
          <Sparkles size={16} color="var(--accent-emerald)" />
          <strong>Fresh Unassisted Example</strong>
        </div>
        <p style={{ margin: 0, fontSize: 14.5 }}>{module.freshChallengePrompt}</p>
        <div className="stack-sm">
          {module.freshChallengeOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`btn ${freshPick === opt.id ? 'btn-emerald' : ''}`}
              style={{ justifyContent: 'flex-start', textAlign: 'left' }}
              onClick={() => handleFresh(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {selectedFresh && (
          <div
            className={`callout ${
              selectedFresh.isRecommended ? 'callout-emerald' : 'callout-coral'
            }`}
            style={{ fontSize: 14 }}
          >
            {selectedFresh.feedback}
          </div>
        )}
      </div>

      <div className="row-between">
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Need a reminder on any term? Click <Term word="position" />, <Term word="pot odds" />, or{' '}
          <Term word="range" /> anytime.
        </span>
        {hasNext && (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Move ahead to next module →
          </button>
        )}
      </div>
    </div>
  );
};

/* --- 6 Custom Interactive Labs --- */

const PositionInteractiveLab: React.FC<{ fourColor: boolean }> = ({ fourColor }) => {
  const [seat, setSeat] = useState<'utg' | 'btn'>('utg');
  const [showChart, setShowChart] = useState(false);

  return (
    <div className="panel-subtle stack-md">
      <div className="row-between">
        <strong>Interactive Lab: Replay A♦ J♣ (AJo) From Two Different Seats</strong>
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${seat === 'utg' ? 'btn-primary' : ''}`}
            onClick={() => setSeat('utg')}
          >
            Early Seat (<Term word="under the gun">UTG</Term>)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${seat === 'btn' ? 'btn-primary' : ''}`}
            onClick={() => setSeat('btn')}
          >
            Late Seat (<Term word="dealer button">BTN</Term>)
          </button>
        </div>
      </div>

      <div className="row-wrap" style={{ gap: 16 }}>
        <div className="card-row" style={{ gap: 6 }}>
          {parseCards(['Ad', 'Jc']).map((c) => (
            <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 240, fontSize: 14, color: 'var(--text-secondary)' }}>
          {seat === 'utg' ? (
            <>
              <strong style={{ color: '#fda4af' }}>Acting FIRST (5 players still to act behind you):</strong>{' '}
              You have ZERO information about anyone else’s cards. If you raise and get re-raised,
              you may be dominated by AA, KK, AK, or AQ — and you will act first (blind) on the
              flop!
            </>
          ) : (
            <>
              <strong style={{ color: '#6ee7b7' }}>Acting on the BUTTON (everyone folded to you):</strong>{' '}
              Three players already told you their cards were weak! Only the two blinds remain, and
              you get to watch them act FIRST on the flop, turn, and river. Same AJo, wildly better
              situation!
            </>
          )}
        </div>
      </div>

      <div className="row-between">
        <span style={{ fontSize: 13.5 }}>
          Notation check: <strong>AKs</strong> = same suit · <strong>AKo</strong> = different suits ·{' '}
          <strong>77</strong> = pocket pair.
        </span>
        <button type="button" className="btn btn-sm" onClick={() => setShowChart((v) => !v)}>
          {showChart ? 'Hide 13×13 Starting Range Chart' : 'Now reveal the 13×13 Starting Range Chart'}
        </button>
      </div>

      {showChart && (
        <div className="stack-sm">
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Diagonal = pocket pairs (AA..22) · Above diagonal = suited (s) · Below diagonal = offsuit
            (o). <span style={{ color: '#6ee7b7' }}>Green = playable even from Early (UTG)</span> ·{' '}
            <span style={{ color: 'var(--accent-gold)' }}>Gold = add these on the Button (BTN)</span>.
          </div>
          <div className="range-matrix">
            {RANKS_HEADER.map((r1, row) =>
              RANKS_HEADER.map((r2, col) => {
                const label =
                  row === col
                    ? `${r1}${r2}`
                    : row < col
                      ? `${r1}${r2}s`
                      : `${r2}${r1}o`;
                const isEarly =
                  (row === col && row <= 8) ||
                  (row < col && row <= 1 && col <= 4) ||
                  (row === 0 && col <= 5) ||
                  (col === 0 && row <= 3);
                const isLate =
                  !isEarly &&
                  ((row === col && row <= 12) ||
                    (row < col && col - row <= 2 && row <= 8) ||
                    (row === 0 && col <= 11) ||
                    (row <= 3 && col <= 5) ||
                    (col <= 2 && row <= 5));
                return (
                  <div
                    key={`${row}-${col}`}
                    className={`range-cell ${isEarly ? 'play-early' : isLate ? 'play-late' : ''}`}
                    title={label}
                  >
                    {label}
                  </div>
                );
              }),
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const BoardTextureInteractiveLab: React.FC<{ fourColor: boolean }> = ({ fourColor }) => {
  const hole = useMemo(() => parseCards(['Ah', 'Kh']), []);
  const boards = [
    {
      id: 'dry_top_pair',
      label: 'Board 1: Dry Ace-High (Made Hand)',
      cards: ['Ac', '7d', '2s'],
      note: 'You already have a strong MADE hand (Top Pair, King kicker) with few scary draws on board.',
    },
    {
      id: 'big_draw',
      label: 'Board 2: Heart Flush + Straight Draw',
      cards: ['Qh', 'Jh', '4c'],
      note: 'Only Ace-high right now, BUT look at your draws: any of 9 hearts makes an Ace-high Flush, and any 10 makes a Broadway Straight!',
    },
    {
      id: 'danger_board',
      label: 'Board 3: Four-Spade Danger Board',
      cards: ['9s', '8s', '7s', '6s', '2d'],
      note: 'Same A♥ K♥, completely different story: with four spades on board, any single spade beats you with a Flush, and any 5 or 10 makes a Straight.',
    },
  ];
  const [boardIdx, setBoardIdx] = useState(0);
  const cur = boards[boardIdx];
  const boardCards = useMemo(() => parseCards(cur.cards), [cur.cards]);
  const best = useMemo(() => evaluateBestFive([...hole, ...boardCards]).best, [hole, boardCards]);
  const draws = useMemo(
    () => (boardCards.length <= 4 ? analyzeDraws(hole, boardCards) : null),
    [hole, boardCards],
  );

  return (
    <div className="panel-subtle stack-md">
      <div className="row-between">
        <strong>Interactive Lab: Watch A♥ K♥ Transform Across 3 Boards</strong>
        <div className="row-wrap" style={{ gap: 6 }}>
          {boards.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={`btn btn-sm ${boardIdx === i ? 'btn-primary' : ''}`}
              onClick={() => setBoardIdx(i)}
            >
              Board {i + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="row-wrap" style={{ gap: 20 }}>
        <div className="stack-sm">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Your Same Private Cards</span>
          <div className="card-row" style={{ gap: 6 }}>
            {hole.map((c) => (
              <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
            ))}
          </div>
        </div>
        <div className="stack-sm">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cur.label}</span>
          <div className="card-row" style={{ gap: 6 }}>
            {boardCards.map((c) => (
              <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
            ))}
          </div>
        </div>
      </div>

      <div className="callout callout-blue" style={{ fontSize: 14 }}>
        <strong>Right now:</strong> {best.shortDescription}.{' '}
        {draws && draws.combinedDrawOuts.length > 0 && (
          <span>
            <strong>Drawing outs:</strong> {draws.combinedDrawOuts.length} cards ({draws.summary.join(', ')}) —{' '}
            {draws.nextCardHitPct}% on the next card!{' '}
          </span>
        )}
        <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>{cur.note}</div>
      </div>
    </div>
  );
};

const PotOddsInteractiveLab: React.FC = () => {
  const [potBefore, setPotBefore] = useState(60);
  const [betSize, setBetSize] = useState(20);
  const [assumedEquity, setAssumedEquity] = useState(25);

  const odds = useMemo(() => calculatePotOdds(potBefore, betSize), [potBefore, betSize]);
  const ev = useMemo(
    () => calculateCallEv(odds.potAfterBet, odds.callCost, assumedEquity),
    [odds.potAfterBet, odds.callCost, assumedEquity],
  );

  return (
    <div className="panel-subtle stack-md">
      <div className="row-between">
        <strong>Interactive Chip Calculator: Move the Bet & Watch the Threshold Shift</strong>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setPotBefore(60);
            setBetSize(20);
            setAssumedEquity(25);
          }}
        >
          Reset to 60 pot / 20 bet
        </button>
      </div>

      <div className="grid-2">
        <div className="stack-sm">
          <label style={{ fontSize: 13.5 }}>
            Pot before opponent’s bet: <strong className="mono">{potBefore} chips</strong>
            <input
              type="range"
              min={20}
              max={160}
              step={10}
              value={potBefore}
              onChange={(e) => setPotBefore(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
          <label style={{ fontSize: 13.5 }}>
            Opponent’s river bet: <strong className="mono">{betSize} chips</strong>
            <input
              type="range"
              min={10}
              max={120}
              step={5}
              value={betSize}
              onChange={(e) => setBetSize(Number(e.target.value))}
              style={{ width: '100%' }}
              data-testid="pot-odds-bet-slider"
            />
          </label>
          <label style={{ fontSize: 13.5 }}>
            Your estimated chance to win (<Term word="equity" />):{' '}
            <strong className="mono">{assumedEquity}%</strong>
            <input
              type="range"
              min={5}
              max={70}
              step={1}
              value={assumedEquity}
              onChange={(e) => setAssumedEquity(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
        </div>

        <div className="callout callout-gold stack-sm" data-testid="pot-odds-live-output">
          <div className="row-between">
            <span>Chips in middle now ({potBefore} + {betSize}):</span>
            <strong className="mono">{odds.potAfterBet}</strong>
          </div>
          <div className="row-between">
            <span>Cost for you to call:</span>
            <strong className="mono">{odds.callCost}</strong>
          </div>
          <div className="row-between">
            <span>Final pot if you call ({odds.potAfterBet} + {odds.callCost}):</span>
            <strong className="mono">{odds.finalPot}</strong>
          </div>
          <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', width: '100%' }} />
          <div className="row-between" style={{ fontSize: 16 }}>
            <strong>Break-even equity needed:</strong>
            <strong className="mono" style={{ color: 'var(--accent-gold)' }}>
              {odds.requiredEquityPct}%
            </strong>
          </div>
          <div className="row-between" style={{ fontSize: 14 }}>
            <span>Expected Value at {assumedEquity}% equity:</span>
            <strong className="mono" style={{ color: ev.isProfitable ? '#6ee7b7' : '#fda4af' }}>
              {ev.ev >= 0 ? `+${ev.ev}` : ev.ev} chips ({ev.isProfitable ? 'Profitable call' : 'Losing call'})
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};

const WhyBetInteractiveLab: React.FC<{ fourColor: boolean }> = ({ fourColor }) => {
  const [selectedReason, setSelectedReason] = useState<'value' | 'bluff' | 'semi'>('value');
  const data = {
    value: {
      title: 'Value Bet',
      hand: ['As', 'Kd'],
      board: ['Kc', '8d', '3s', '5h', '2c'],
      target: 'Worse hands that might call: K-Q, K-J, Q-Q, J-J, 8-7.',
    },
    bluff: {
      title: 'Bluff',
      hand: ['7h', '6h'],
      board: ['Kc', '8d', '5s', '2c', 'Js'],
      target: 'Better hands that might fold: A-9 high, 5-4, 4-4, weak 8-x.',
    },
    semi: {
      title: 'Semi-Bluff',
      hand: ['Ah', '5h'],
      board: ['Qh', '7h', '2c'],
      target: 'Two ways to win: better hands like 6-6 might fold right now, OR any of 9 hearts completes your Nut Flush if called!',
    },
  }[selectedReason];

  return (
    <div className="panel-subtle stack-md">
      <div className="row-between">
        <strong>Interactive Comparison: Value vs. Bluff vs. Semi-Bluff</strong>
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${selectedReason === 'value' ? 'btn-primary' : ''}`}
            onClick={() => setSelectedReason('value')}
          >
            Value Bet
          </button>
          <button
            type="button"
            className={`btn btn-sm ${selectedReason === 'bluff' ? 'btn-primary' : ''}`}
            onClick={() => setSelectedReason('bluff')}
          >
            Bluff
          </button>
          <button
            type="button"
            className={`btn btn-sm ${selectedReason === 'semi' ? 'btn-primary' : ''}`}
            onClick={() => setSelectedReason('semi')}
          >
            Semi-Bluff
          </button>
        </div>
      </div>
      <div className="row-wrap" style={{ gap: 18 }}>
        <div className="card-row" style={{ gap: 5 }}>
          {parseCards(data.hand).map((c) => (
            <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
          ))}
        </div>
        <div className="card-row" style={{ gap: 5 }}>
          {parseCards(data.board).map((c) => (
            <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
          ))}
        </div>
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
        <strong style={{ color: 'var(--accent-gold)' }}>{data.title}:</strong> {data.target}
      </div>
    </div>
  );
};

const RangeFilterInteractiveLab: React.FC<{ fourColor: boolean }> = ({ fourColor }) => {
  const [kept, setKept] = useState<string[]>(['ak', 'qj', '77']);
  const [revealed, setRevealed] = useState(false);
  const candidates = [
    {
      id: 'ak',
      label: 'A♠ K♠',
      cards: ['As', 'Ks'],
      fits: true,
      why: 'Made Three Kings on K-9-4-K — fits raising preflop and betting big twice!',
    },
    {
      id: 'qj',
      label: 'Q♥ J♥',
      cards: ['Qh', 'Jh'],
      fits: false,
      why: 'Missed completely — only fits if this opponent bluffs aggressively.',
    },
    {
      id: '77',
      label: '7♣ 7♦',
      cards: ['7c', '7d'],
      fits: false,
      why: 'Underpair below the 9 and Kings — almost always checks to get to showdown cheaply.',
    },
  ];
  const toggle = (id: string) =>
    setKept((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="panel-subtle stack-md">
      <strong>
        Narrow Down the 3 Candidate Hands (Opponent raised preflop, bet big on K♦ 9♣ 4♠, and bet big
        again on K♥):
      </strong>
      <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        {candidates.map((cand) => {
          const isKept = kept.includes(cand.id);
          return (
            <div
              key={cand.id}
              className="panel-subtle stack-sm"
              style={{
                borderColor: isKept ? 'var(--accent-emerald)' : 'rgba(255,255,255,0.08)',
                opacity: isKept ? 1 : 0.55,
              }}
            >
              <div className="row-between">
                <strong>{cand.label}</strong>
                <button type="button" className="btn btn-sm" onClick={() => toggle(cand.id)}>
                  {isKept ? 'Fits story ✓' : 'Crossed off'}
                </button>
              </div>
              <div className="card-row" style={{ gap: 6 }}>
                {parseCards(cand.cards).map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                ))}
              </div>
              {revealed && <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{cand.why}</div>}
            </div>
          );
        })}
      </div>
      <div className="row-between">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setRevealed(true)}>
          Check my narrowing & reveal the poker term
        </button>
        {revealed && (
          <span className="badge badge-gold">
            The remaining group of hands that fit the story is called a <Term word="range" />!
          </span>
        )}
      </div>
    </div>
  );
};

const LiveTableInteractiveLab: React.FC = () => {
  const [step, setStep] = useState(0);
  const steps = [
    {
      title: '1. Buying In ($1/$2 Play Chips)',
      action: 'Buy in for $200 (100 Big Blinds)',
      detail:
        'You receive a rack of play chips: e.g., $200 = thirty-five $5 red chips + twenty-five $1 white chips. Stack them neatly in towers of 20 with larger chips visible in front.',
      roomNote: 'Room variation: Min/max buy-ins at $1/$2 typically range from $60–$100 min to $200–$300 max.',
    },
    {
      title: '2. Finding Your Seat & Blinds',
      action: 'Wait for the Big Blind (or post $2 live)',
      detail:
        'Take your assigned seat. You never have to jump into the Small Blind or Button immediately — you can tell the dealer “I’ll wait for the big blind” to watch a couple hands first.',
      roomNote: 'Room variation: Some rooms let new players start immediately without posting; others require waiting for the BB or posting $2.',
    },
    {
      title: '3. Protecting Your Cards & Acting in Turn',
      action: 'Place a chip on your cards & wait for the player on your right',
      detail:
        'Keep your 2 cards flat on the felt, cup your hands to peek at the corners, and place a $1 chip on top so the dealer never accidentally mucks your live hand.',
      roomNote: 'Universal etiquette: Never act out of turn — if unsure, ask “Is it on me?”',
    },
    {
      title: '4. Announcing a Raise Clearly',
      action: 'Say “Raise to fifteen” BEFORE moving chips',
      detail:
        'Verbal declarations are binding and eliminate mistakes! Saying “Raise to fifteen” lets you push chips in cleanly — never put $6 in and go back to your stack without speaking (that is a string bet).',
      roomNote: 'Universal rule: Dropping ONE oversized chip silently counts as a CALL, not a raise.',
    },
    {
      title: '5. Asking the Dealer a Question',
      action: 'Ask “How much is the bet?”',
      detail:
        'Dealers are there to run a smooth table. Anytime you lose track of the bet size, pot, or whether someone is all-in, simply ask the dealer directly.',
      roomNote: 'Room variation: In No-Limit Hold’em, dealers can tell you the exact bet to call, though they do not count the center pot (they will spread it so you can see).',
    },
  ];
  const cur = steps[step];

  return (
    <div className="panel-subtle stack-md">
      <div className="row-between">
        <strong>Interactive $1/$2 Live Table Walkthrough (Play Chips)</strong>
        <span className="badge badge-emerald">Step {step + 1} of {steps.length}</span>
      </div>
      <div className="row-wrap" style={{ gap: 6 }}>
        {steps.map((s, i) => (
          <button
            key={s.title}
            type="button"
            className={`btn btn-sm ${i === step ? 'btn-primary' : ''}`}
            onClick={() => setStep(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="callout callout-emerald stack-sm">
        <div className="row-wrap">
          <CheckCircle2 size={18} color="var(--accent-emerald)" />
          <strong>{cur.title}</strong>
        </div>
        <div style={{ fontSize: 15, color: 'var(--accent-gold)', fontWeight: 600 }}>
          Action: {cur.action}
        </div>
        <p style={{ margin: 0, fontSize: 14 }}>{cur.detail}</p>
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          <HelpCircle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {cur.roomNote}
        </div>
      </div>
    </div>
  );
};
