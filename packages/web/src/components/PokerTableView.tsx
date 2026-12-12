import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GUIDED_TABLE_SCENARIOS,
  ProgressiveHints,
  describeCardPlain,
  getRaisePreview,
} from '@poker-zero/poker-engine';
import {
  Bookmark,
  CheckCircle2,
  Eye,
  HelpCircle,
  History,
  Lightbulb,
  Play,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import { ClientTableView, api } from '../api';
import { Term } from './GlossaryTerm';
import { PlayingCard } from './PlayingCard';

interface PokerTableViewProps {
  initialTableId: string;
  initialMode: 'guided' | 'independent' | 'branched';
  fourColor: boolean;
  speakCards: boolean;
  defaultSmallBlind: number;
  defaultBigBlind: number;
  defaultSeatCount: number;
  onInspectInReplayer: (handId: string) => void;
  onOpenHandReference: () => void;
}

const STREETS: Array<{ key: string; label: string; plain: string }> = [
  { key: 'preflop', label: 'Preflop', plain: '0 shared' },
  { key: 'flop', label: 'Flop', plain: '3 shared' },
  { key: 'turn', label: 'Turn', plain: '4th card' },
  { key: 'river', label: 'River', plain: '5th card' },
];

export const PokerTableView: React.FC<PokerTableViewProps> = ({
  initialTableId,
  initialMode,
  fourColor,
  speakCards,
  defaultSmallBlind,
  defaultBigBlind,
  defaultSeatCount,
  onInspectInReplayer,
  onOpenHandReference,
}) => {
  const [tableId, setTableId] = useState(initialTableId);
  const [mode, setMode] = useState<'guided' | 'independent' | 'branched'>(initialMode);
  const [table, setTable] = useState<ClientTableView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guided / Coach state
  const [coachRevealedInIndependent, setCoachRevealedInIndependent] = useState(false);
  const [hintTier, setHintTier] = useState<0 | 1 | 2 | 3>(0);
  const [hints, setHints] = useState<ProgressiveHints | null>(null);
  const [showWhatIHave, setShowWhatIHave] = useState(false);
  const [showOptionsHelp, setShowOptionsHelp] = useState(false);

  // Bet/Raise sizing UI
  const [raiseDrawerOpen, setRaiseDrawerOpen] = useState(false);
  const [betAmount, setBetAmount] = useState<number>(2);

  // Mark decision for review state
  const [markNextDecision, setMarkNextDecision] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [cardReadout, setCardReadout] = useState<string | null>(null);

  // Independent table setup controls
  const [setupSeats, setSetupSeats] = useState<number>(defaultSeatCount);
  const [setupBlinds, setSetupBlinds] = useState<'1/2' | '2/5' | '5/10'>(
    defaultBigBlind === 10 ? '5/10' : defaultBigBlind === 5 ? '2/5' : '1/2',
  );

  const raiseInputRef = useRef<HTMLInputElement | null>(null);

  const resetTurnUi = useCallback((view: ClientTableView) => {
    setHintTier(0);
    setHints(null);
    setRaiseDrawerOpen(false);
    setShowWhatIHave(false);
    setShowOptionsHelp(false);
    setMarkNextDecision(false);
    setDecisionNote('');
    const legal = view.hud.legalActions;
    if (legal) {
      if (legal.canBet) setBetAmount(legal.minBet);
      else if (legal.canRaise) setBetAmount(legal.minRaiseTo);
    }
  }, []);

  const loadOrStartTable = useCallback(
    async (targetTableId: string, targetMode: 'guided' | 'independent' | 'branched') => {
      setLoading(true);
      setError(null);
      try {
        const [sb, bb] =
          setupBlinds === '5/10' ? [5, 10] : setupBlinds === '2/5' ? [2, 5] : [defaultSmallBlind, defaultBigBlind];
        const view = await api.ensureTable({
          mode: targetMode === 'independent' ? 'independent' : 'guided',
          tableId: targetTableId,
          scenarioId: targetMode === 'guided' ? 'guided_hu_showdown' : undefined,
          seatCount: targetMode === 'independent' ? setupSeats : 2,
          smallBlind: sb,
          bigBlind: bb,
          startingStack: bb * 100,
        });
        setTable(view);
        setMode(view.mode);
        resetTurnUi(view);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [defaultBigBlind, defaultSmallBlind, resetTurnUi, setupBlinds, setupSeats],
  );

  useEffect(() => {
    setTableId(initialTableId);
    setMode(initialMode);
    loadOrStartTable(initialTableId, initialMode);
  }, [initialTableId, initialMode, loadOrStartTable]);

  useEffect(() => {
    if (!table) return;
    api
      .updateResume({
        hasStarted: true,
        section: 'play',
        routeKey: table.tableId,
        label:
          table.mode === 'guided'
            ? `Guided Table · ${table.hud.streetPokerName}`
            : table.mode === 'branched'
              ? `Branched Hand · ${table.hud.streetPokerName}`
              : `Independent Table (${table.config.seatCount}p) · ${table.hud.streetPokerName}`,
        stateJson: { tableId: table.tableId, mode: table.mode },
      })
      .catch(() => {});
  }, [table]);

  const handleAction = useCallback(
    async (type: string, amount?: number) => {
      if (!table) return;
      setError(null);
      try {
        const updated = await api.sendTableAction(table.tableId, {
          type,
          amount,
          usedHint: hintTier > 0,
          markedForReview: markNextDecision,
          note: decisionNote.trim() || undefined,
        });
        setTable(updated);
        resetTurnUi(updated);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [table, hintTier, markNextDecision, decisionNote, resetTurnUi],
  );

  const handleRequestHint = async () => {
    if (!table) return;
    if (!hints) {
      try {
        const fetched = await api.getTableHint(table.tableId);
        setHints(fetched);
        setHintTier(1);
      } catch (err) {
        setError((err as Error).message);
      }
    } else {
      setHintTier((t) => (t < 3 ? ((t + 1) as 1 | 2 | 3) : 3));
    }
  };

  const handleStartGuidedScenario = async (scenarioId: string) => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await api.startTable({
        mode: 'guided',
        tableId: 'guided-main',
        scenarioId,
      });
      setTableId('guided-main');
      setMode('guided');
      setTable(fresh);
      resetTurnUi(fresh);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleStartIndependent = async (seats = setupSeats, blindsKey = setupBlinds) => {
    setLoading(true);
    setError(null);
    const [sb, bb] = blindsKey === '5/10' ? [5, 10] : blindsKey === '2/5' ? [2, 5] : [1, 2];
    try {
      const fresh = await api.startTable({
        mode: 'independent',
        tableId: 'independent-main',
        seatCount: seats,
        smallBlind: sb,
        bigBlind: bb,
        startingStack: bb * 100,
      });
      setTableId('independent-main');
      setMode('independent');
      setCoachRevealedInIndependent(false);
      setTable(fresh);
      resetTurnUi(fresh);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleNextHand = async () => {
    if (!table) return;
    setLoading(true);
    try {
      const next = await api.nextHand(table.tableId, true);
      setTable(next);
      resetTurnUi(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async (variant: 'exact' | 'similar') => {
    if (!table) return;
    setLoading(true);
    try {
      const next = await api.retryHand(table.tableId, variant);
      setTable(next);
      resetTurnUi(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkLastOrNext = async () => {
    if (!table) return;
    if (!table.isComplete && table.hud.isHeroTurn) {
      setMarkNextDecision((v) => !v);
    } else if (table.actions.length > 0) {
      // Mark the latest hero action
      const heroActions = table.actions.filter((a) => a.seat === table.heroSeat);
      const target = heroActions[heroActions.length - 1] ?? table.actions[table.actions.length - 1];
      const updated = await api.markTableDecision(table.tableId, {
        actionIndex: target.index,
        marked: !target.markedForReview,
        note: decisionNote.trim() || undefined,
      });
      setTable(updated);
    }
  };

  // Keyboard shortcuts during play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!table || table.isComplete || !table.hud.isHeroTurn) return;
      const legal = table.hud.legalActions;
      if (!legal) return;
      const k = e.key.toLowerCase();
      if (k === 'f' && legal.canFold) {
        e.preventDefault();
        handleAction('fold');
      } else if (k === 'c') {
        if (legal.canCheck) {
          e.preventDefault();
          handleAction('check');
        } else if (legal.canCall) {
          e.preventDefault();
          handleAction('call');
        }
      } else if (k === 'r' && (legal.canBet || legal.canRaise)) {
        e.preventDefault();
        setRaiseDrawerOpen(true);
        setTimeout(() => raiseInputRef.current?.focus(), 20);
      } else if (k === 'm') {
        e.preventDefault();
        setMarkNextDecision((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [table, handleAction]);

  // Raise preview computed directly via shared engine helper!
  const raisePreview = useMemo(() => {
    if (!table || !table.hud.legalActions) return null;
    const legal = table.hud.legalActions;
    if (!legal.canBet && !legal.canRaise) return null;
    const hero = table.players[table.heroSeat];
    // Construct minimal state slice compatible with getRaisePreview
    const synthetic = {
      pot: table.pot,
      currentBet: table.currentBet,
      players: table.players.map((p) => ({
        streetBet: p.streetBet,
        stack: p.stack,
      })),
    };
    return getRaisePreview(synthetic as never, hero.seat, betAmount);
  }, [table, betAmount]);

  if (loading && !table) {
    return <div className="panel">Setting up your poker table…</div>;
  }

  if (!table) {
    return <div className="panel">Unable to load table. {error}</div>;
  }

  const hero = table.players[table.heroSeat];
  const opponents = table.players.filter((p) => p.seat !== table.heroSeat);
  const legal = table.hud.legalActions;
  const showBeginnerCoach = mode === 'guided' || coachRevealedInIndependent;
  const bestFiveHeroIds = new Set(table.hud.evaluatedBestFive?.makingCardIds ?? []);
  const teachingBanner = String(table.meta?.teachingBanner ?? '');

  return (
    <div className="stack-md">
      {/* Mode Switcher & Setup Bar */}
      <div className="panel-subtle row-between">
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'guided' ? 'btn-primary' : ''}`}
            onClick={() => loadOrStartTable('guided-main', 'guided')}
            data-testid="mode-guided-btn"
          >
            <Lightbulb size={15} /> Guided Table
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'independent' ? 'btn-primary' : ''}`}
            onClick={() => loadOrStartTable('independent-main', 'independent')}
            data-testid="mode-independent-btn"
          >
            <Users size={15} /> Independent Table
          </button>
          {mode === 'branched' && (
            <span className="badge badge-gold">What-If Branch (Original Hand Preserved)</span>
          )}
        </div>

        {mode === 'guided' ? (
          <div className="row-wrap" style={{ gap: 6 }}>
            {GUIDED_TABLE_SCENARIOS.map((sc, i) => (
              <button
                key={sc.id}
                type="button"
                className={`btn btn-sm ${table.meta?.scenarioId === sc.id ? 'btn-emerald' : ''}`}
                onClick={() => handleStartGuidedScenario(sc.id)}
                data-testid={`guided-scenario-${sc.id}`}
              >
                Lesson Hand {i + 1} ({sc.seatCount}p)
              </button>
            ))}
          </div>
        ) : (
          <div className="row-wrap" style={{ gap: 8 }}>
            <div className="row-wrap" style={{ gap: 4, fontSize: 13 }}>
              <SlidersHorizontal size={14} color="var(--text-muted)" />
              <select
                aria-label="Table size"
                value={setupSeats}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSetupSeats(v);
                  handleStartIndependent(v, setupBlinds);
                }}
              >
                <option value={2}>Heads-Up (2 Players)</option>
                <option value={6}>6-Player Cash Table</option>
              </select>
              <select
                aria-label="Blinds"
                value={setupBlinds}
                onChange={(e) => {
                  const v = e.target.value as '1/2' | '2/5' | '5/10';
                  setSetupBlinds(v);
                  handleStartIndependent(setupSeats, v);
                }}
              >
                <option value="1/2">Blinds 1/2 (200 stack)</option>
                <option value="2/5">Blinds 2/5 (500 stack)</option>
                <option value="5/10">Blinds 5/10 (1000 stack)</option>
              </select>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setCoachRevealedInIndependent((v) => !v)}
              data-testid="toggle-independent-coach"
            >
              <Eye size={14} />
              {coachRevealedInIndependent ? 'Hide Coach' : 'Show Coach'}
            </button>
          </div>
        )}
      </div>

      {teachingBanner && (
        <div className="callout callout-gold" style={{ fontSize: 14 }}>
          <strong>Table Concept:</strong> {teachingBanner}
        </div>
      )}

      {error && (
        <div className="callout callout-coral" style={{ fontSize: 14 }}>
          {error}
        </div>
      )}

      {/* Main Split Workspace: Felt Table Center + Side Beginner HUD / Controls */}
      <div className="play-workspace">
        {/* LEFT: Visual Poker Table */}
        <div className="stack-md">
          <div className="felt-table-outer">
            <div className="felt-table-inner">
              {/* Top: Opponents */}
              <div className="opponents-grid">
                {opponents.map((opp) => {
                  const isActing = !table.isComplete && table.actingSeat === opp.seat;
                  const isButton = table.buttonSeat === opp.seat;
                  return (
                    <div
                      key={opp.seat}
                      className={`seat-pod ${isActing ? 'acting' : ''} ${opp.folded ? 'folded' : ''}`}
                    >
                      <div className="row-between" style={{ gap: 6 }}>
                        <div className="row-wrap" style={{ gap: 5 }}>
                          {isButton && (
                            <span className="dealer-puck" title="Dealer Button">
                              D
                            </span>
                          )}
                          <strong style={{ fontSize: 14 }}>{opp.name}</strong>
                        </div>
                        <span className="badge mono" style={{ fontSize: 11 }}>
                          {opp.positionLabel}
                        </span>
                      </div>

                      {opp.archetypeTagline && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {opp.archetypeTagline}
                        </div>
                      )}

                      <div className="row-between" style={{ fontSize: 13 }}>
                        <span className="mono">Stack: {opp.stack}</span>
                        {opp.streetBet > 0 && (
                          <span className="badge badge-gold mono">Bet {opp.streetBet}</span>
                        )}
                      </div>

                      <div className="card-row" style={{ gap: 6, justifyContent: 'center', marginTop: 2 }}>
                        {opp.visibleHoleCards ? (
                          opp.visibleHoleCards.map((c) => (
                            <PlayingCard
                              key={c.id}
                              card={c}
                              size="sm"
                              fourColor={fourColor}
                              speakOnTap={speakCards}
                              onDescribe={(t) => setCardReadout(t)}
                            />
                          ))
                        ) : (
                          <>
                            <PlayingCard faceDown size="sm" dimmed={opp.folded} />
                            <PlayingCard faceDown size="sm" dimmed={opp.folded} />
                          </>
                        )}
                      </div>
                      {opp.folded && (
                        <span className="badge badge-coral" style={{ width: 'fit-content' }}>
                          Folded
                        </span>
                      )}
                      {opp.allIn && !opp.folded && (
                        <span className="badge badge-gold" style={{ width: 'fit-content' }}>
                          ALL-IN
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Center: Street progress + Pot + Community Cards */}
              <div className="board-center-zone">
                <div className="street-track">
                  {STREETS.map((s) => (
                    <span
                      key={s.key}
                      className={`street-pill ${table.street === s.key ? 'active' : ''}`}
                    >
                      {s.label} · {s.plain}
                    </span>
                  ))}
                </div>

                <div className="pot-pill" data-testid="table-pot-display">
                  <span className="pot-chip-dot" />
                  <span>
                    <Term word="pot">Pot</Term>: <strong className="mono">{table.pot}</strong> chips
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    (Blinds {table.config.smallBlind}/{table.config.bigBlind})
                  </span>
                </div>

                {table.pots.length > 1 && table.players.some((p) => p.allIn && !p.folded) && (
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {table.pots.map((sp) => (
                      <span key={sp.id} className="badge badge-gold mono">
                        {sp.label}: {sp.amount}
                      </span>
                    ))}
                  </div>
                )}

                <div className="card-row" style={{ justifyContent: 'center', minHeight: 116 }}>
                  {table.board.length === 0 ? (
                    <div
                      className="panel-subtle"
                      style={{
                        borderStyle: 'dashed',
                        color: 'rgba(255,255,255,0.65)',
                        fontSize: 13.5,
                        padding: '16px 24px',
                      }}
                    >
                      Preflop — shared <Term word="community cards" /> appear after this betting round
                    </div>
                  ) : (
                    table.board.map((c) => (
                      <PlayingCard
                        key={c.id}
                        card={c}
                        size="md"
                        fourColor={fourColor}
                        highlighted={showBeginnerCoach && bestFiveHeroIds.has(c.id)}
                        speakOnTap={speakCards}
                        onDescribe={(t) => setCardReadout(t)}
                      />
                    ))
                  )}
                </div>
              </div>

              {/* Bottom: Hero Seat */}
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <div
                  className={`seat-pod hero-pod ${
                    !table.isComplete && table.actingSeat === hero.seat ? 'acting' : ''
                  } ${hero.folded ? 'folded' : ''}`}
                >
                  <div className="row-between">
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {table.buttonSeat === hero.seat && (
                        <span className="dealer-puck" title="You have the Dealer Button">
                          D
                        </span>
                      )}
                      <strong>You</strong>
                      <span className="badge badge-emerald mono">{hero.positionLabel}</span>
                    </div>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span className="mono" style={{ fontSize: 14 }} data-testid="hero-stack-display">
                        <Term word="stack">Stack</Term>: <strong>{hero.stack}</strong>
                      </span>
                      {hero.streetBet > 0 && (
                        <span className="badge badge-gold mono">In street: {hero.streetBet}</span>
                      )}
                    </div>
                  </div>

                  <div className="row-between" style={{ alignItems: 'center', marginTop: 4 }}>
                    <div className="card-row" style={{ gap: 10 }}>
                      {hero.visibleHoleCards?.map((c) => (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="md"
                          fourColor={fourColor}
                          highlighted={showBeginnerCoach && bestFiveHeroIds.has(c.id)}
                          speakOnTap={speakCards}
                          onDescribe={(t) => setCardReadout(t)}
                        />
                      ))}
                    </div>
                    <div className="stack-sm" style={{ alignItems: 'flex-end' }}>
                      {!table.isComplete && table.hud.isHeroTurn && (
                        <span className="badge badge-gold">YOUR TURN</span>
                      )}
                      {cardReadout && (
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          Card: {cardReadout}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Bar OR End-of-Hand Resolution */}
          {!table.isComplete && table.hud.isHeroTurn && legal ? (
            <div className="panel stack-md" data-testid="table-action-panel">
              <div className="row-between">
                <strong style={{ fontSize: 15 }}>Choose your action</strong>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${markNextDecision ? 'btn-primary' : ''}`}
                    onClick={handleMarkLastOrNext}
                    data-testid="mark-decision-btn"
                  >
                    <Bookmark size={14} />
                    {markNextDecision ? 'Marked for Review ✓' : 'Mark decision for review'}
                    <span className="kbd">M</span>
                  </button>
                </div>
              </div>

              {markNextDecision && (
                <input
                  type="text"
                  placeholder="Optional note for Review (e.g. 'Wasn’t sure if calling 4 was right with top pair')"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  data-testid="mark-decision-note"
                />
              )}

              <div className="action-btn-grid">
                {table.hud.actionButtons.map((btn) => {
                  const isBetOrRaise = btn.type === 'bet' || btn.type === 'raise';
                  return (
                    <button
                      key={btn.type}
                      type="button"
                      className={`action-btn ${
                        btn.type === 'fold'
                          ? 'fold'
                          : isBetOrRaise
                            ? 'bet-raise'
                            : 'check-call'
                      }`}
                      onClick={() => {
                        if (isBetOrRaise) {
                          setRaiseDrawerOpen((v) => !v);
                        } else {
                          handleAction(btn.type);
                        }
                      }}
                      data-testid={`action-btn-${btn.type}`}
                    >
                      <span className="action-btn-title">
                        <span>{btn.primaryLabel}</span>
                        <span className="kbd">{btn.hotkey}</span>
                      </span>
                      <span className="action-btn-sub">{btn.consequenceLabel}</span>
                    </button>
                  );
                })}
              </div>

              {legal.raiseBlockedByShortAllIn && (
                <div className="callout callout-blue" style={{ fontSize: 13 }}>
                  Raising is closed because the previous short <Term word="all-in" /> was smaller
                  than a full raise. You may still Call or Fold.
                </div>
              )}

              {/* Bet / Raise Live Preview */}
              {raiseDrawerOpen && (legal.canBet || legal.canRaise) && raisePreview && (
                <div className="callout callout-gold stack-sm" data-testid="raise-preview-panel">
                  <div className="row-between">
                    <strong>
                      {legal.canBet ? 'Bet Size' : 'Raise Total'}:{' '}
                      <span className="mono">{betAmount} chips</span>
                    </strong>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {[
                        {
                          label: 'Min',
                          val: legal.canBet ? legal.minBet : legal.minRaiseTo,
                        },
                        {
                          label: '½ Pot',
                          val: Math.min(
                            legal.canBet ? legal.maxBet : legal.maxRaiseTo,
                            Math.max(
                              legal.canBet ? legal.minBet : legal.minRaiseTo,
                              Math.round(table.currentBet + table.pot * 0.5),
                            ),
                          ),
                        },
                        {
                          label: 'Pot',
                          val: Math.min(
                            legal.canBet ? legal.maxBet : legal.maxRaiseTo,
                            Math.max(
                              legal.canBet ? legal.minBet : legal.minRaiseTo,
                              Math.round(table.currentBet + table.pot),
                            ),
                          ),
                        },
                        {
                          label: 'All-In',
                          val: legal.canBet ? legal.maxBet : legal.maxRaiseTo,
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setBetAmount(preset.val)}
                        >
                          {preset.label} ({preset.val})
                        </button>
                      ))}
                    </div>
                  </div>

                  <input
                    ref={raiseInputRef}
                    type="range"
                    min={legal.canBet ? legal.minBet : legal.minRaiseTo}
                    max={legal.canBet ? legal.maxBet : legal.maxRaiseTo}
                    step={1}
                    value={betAmount}
                    onChange={(e) => setBetAmount(Number(e.target.value))}
                  />

                  <div
                    className="panel-subtle"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                      gap: 8,
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>New total bet</div>
                      <strong className="mono">{raisePreview.newTotalBet} chips</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>Extra from stack</div>
                      <strong className="mono">−{raisePreview.extraChipsFromStack} chips</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>Stack remaining</div>
                      <strong className="mono">{raisePreview.remainingStackAfter} chips</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)' }}>Next player must call</div>
                      <strong className="mono">{raisePreview.nextPlayerMustCall} chips</strong>
                    </div>
                  </div>

                  <div className="row-between">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setRaiseDrawerOpen(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleAction(legal.canBet ? 'bet' : 'raise', betAmount)}
                      data-testid="confirm-bet-raise-btn"
                    >
                      Confirm {legal.canBet ? `Bet ${betAmount}` : `Raise to ${betAmount}`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : table.isComplete && table.resolution ? (
            <div className="panel stack-md" data-testid="hand-complete-panel">
              <div className="row-between">
                <div className="row-wrap">
                  <CheckCircle2 size={22} color="var(--accent-emerald)" />
                  <h3 style={{ fontSize: 21 }}>
                    {table.resolution.endedBy === 'showdown'
                      ? 'Showdown Complete'
                      : 'Hand Won Before Showdown (Fold)'}
                  </h3>
                </div>
                <span className="badge badge-gold">Saved to Review</span>
              </div>

              <div className="callout callout-emerald" style={{ fontSize: 15 }}>
                <strong>{table.resolution.summary}</strong>
              </div>

              {table.resolution.endedBy === 'showdown' && (
                <div className="grid-2">
                  {table.resolution.showdownHands.map((sh) => (
                    <div key={sh.seat} className="panel-subtle stack-sm">
                      <div className="row-between">
                        <strong>{sh.playerName}</strong>
                        <span className={`badge ${sh.totalWon > 0 ? 'badge-emerald' : ''}`}>
                          {sh.totalWon > 0 ? `Won +${sh.totalWon}` : sh.bestFive.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                        Best 5: <strong>{sh.bestFive.shortDescription}</strong>
                      </div>
                      <div className="card-row" style={{ gap: 5 }}>
                        {sh.bestFive.cards.map((c) => (
                          <PlayingCard
                            key={c.id}
                            card={c}
                            size="xs"
                            fourColor={fourColor}
                            highlighted={sh.bestFive.makingCardIds.includes(c.id)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="row-wrap" style={{ gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNextHand}
                  data-testid="next-hand-btn"
                >
                  <Play size={16} /> Deal Next Hand
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleRetry('exact')}
                  data-testid="retry-exact-btn"
                >
                  <RefreshCw size={15} /> Retry Exact Deal
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleRetry('similar')}
                  data-testid="retry-similar-btn"
                >
                  <Shuffle size={15} /> Similar Spot
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onInspectInReplayer(table.handId)}
                  data-testid="inspect-replayer-btn"
                >
                  <History size={15} /> Step Through in Replayer
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* RIGHT: Beginner 4-Question HUD, Progressive Hints & Action Log */}
        <div className="stack-md">
          {showBeginnerCoach ? (
            <div className="panel stack-md" data-testid="beginner-hud-panel">
              <div className="row-between">
                <h3 style={{ fontSize: 19 }}>
                  {mode === 'guided' ? 'Guided Table Coach' : 'Table Coach'}
                </h3>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onOpenHandReference}
                >
                  Hand Chart (?)
                </button>
              </div>

              {/* The 4 Questions Answered Directly */}
              <div className="stack-sm">
                <div className="panel-subtle">
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    1. What do I hold right now?
                  </div>
                  <strong style={{ fontSize: 15.5, color: 'var(--accent-gold)' }}>
                    {table.hud.holdingHeadline}
                  </strong>
                  <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {table.hud.holdingDetail}
                  </div>
                  {table.hud.draws && table.hud.draws.summary.length > 0 && (
                    <div style={{ fontSize: 13, color: '#93c5fd', marginTop: 4 }}>
                      Draw watch: {table.hud.draws.summary.join(' · ')} ({table.hud.draws.nextCardHitPct}% next card)
                    </div>
                  )}
                </div>

                <div className="panel-subtle">
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    2. Whose turn is it?
                  </div>
                  <strong style={{ fontSize: 14.5 }}>{table.hud.whoseTurnLabel}</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Stage: <strong>{table.hud.streetPokerName}</strong> ({table.hud.streetPlainName})
                  </div>
                </div>

                <div className="panel-subtle">
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    3. Cost to stay in
                  </div>
                  <strong style={{ fontSize: 14.5 }}>{table.hud.costSummary}</strong>
                  {table.hud.potOddsWhenFacingBet && (
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      <Term word="pot odds">Pot odds</Term>: {table.hud.potOddsWhenFacingBet.oddsRatioText} (need{' '}
                      <strong className="mono">{table.hud.potOddsWhenFacingBet.requiredEquityPct}%</strong> to break even)
                    </div>
                  )}
                </div>
              </div>

              {/* Guided Helper Buttons */}
              {!table.isComplete && table.hud.isHeroTurn && (
                <div className="stack-sm">
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowWhatIHave((v) => !v)}
                    >
                      <HelpCircle size={14} /> What do I have?
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowOptionsHelp((v) => !v)}
                    >
                      What are my options?
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleRequestHint}
                      data-testid="give-me-hint-btn"
                    >
                      <Sparkles size={14} />
                      {hintTier === 0
                        ? 'Give me a hint'
                        : hintTier < 3
                          ? `More help (${hintTier}/3)`
                          : 'Full hint shown'}
                    </button>
                  </div>

                  {showWhatIHave && (
                    <div className="callout callout-blue" style={{ fontSize: 13.5 }}>
                      <strong>Your Cards:</strong>{' '}
                      {hero.visibleHoleCards?.map(describeCardPlain).join(' & ')}.{' '}
                      {table.hud.holdingDetail}
                    </div>
                  )}

                  {showOptionsHelp && (
                    <div className="callout callout-blue stack-sm" style={{ fontSize: 13 }}>
                      <strong>What each available button does:</strong>
                      {table.hud.actionButtons.map((b) => (
                        <div key={b.type}>
                          • <strong>{b.primaryLabel}:</strong> {b.consequenceLabel}
                        </div>
                      ))}
                    </div>
                  )}

                  {hints && hintTier >= 1 && (
                    <div className="callout callout-gold stack-sm" style={{ fontSize: 13.5 }} data-testid="progressive-hint-box">
                      <div>
                        <span className="badge badge-gold">Hint 1 · Look Here</span>
                        <div style={{ marginTop: 4 }}>{hints.tier1Attention}</div>
                      </div>
                      {hintTier >= 2 && (
                        <div>
                          <span className="badge badge-blue">Hint 2 · Key Idea</span>
                          <div style={{ marginTop: 4 }}>{hints.tier2Reasoning}</div>
                        </div>
                      )}
                      {hintTier >= 3 && (
                        <div>
                          <span className="badge badge-emerald">Hint 3 · Suggested Action</span>
                          <div style={{ marginTop: 4 }}>
                            <strong>{hints.tier3Recommendation.headline}:</strong>{' '}
                            {hints.tier3Recommendation.reasoning}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                            {hints.tier3Recommendation.assumptions}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="panel stack-sm">
              <div className="row-between">
                <h3 style={{ fontSize: 18 }}>Independent Mode</h3>
                <span className="badge badge-emerald">Coaching Hidden</span>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                You are playing unassisted against local computer opponents. Press{' '}
                <span className="kbd">M</span> anytime to mark a tricky decision for Review, or click{' '}
                <strong>Show Coach</strong> above whenever you want help.
              </p>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="badge mono">F Fold</span>
                <span className="badge mono">C Check/Call</span>
                <span className="badge mono">R Bet/Raise</span>
                <span className="badge mono">? Hand Chart</span>
              </div>
            </div>
          )}

          {/* Live Action Feed */}
          <div className="panel stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 14.5 }}>Action History (This Hand)</strong>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {table.actions.length} actions
              </span>
            </div>
            {table.actions.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Blinds posted ({table.config.smallBlind}/{table.config.bigBlind}). Waiting for first action.
              </div>
            ) : (
              <div style={{ maxHeight: 220, overflowY: 'auto' }} className="stack-sm">
                {table.actions.map((a) => (
                  <div
                    key={a.index}
                    className="row-between"
                    style={{
                      fontSize: 13,
                      padding: '5px 8px',
                      borderRadius: 7,
                      background: a.markedForReview ? 'rgba(235, 178, 68, 0.12)' : 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <div>
                      <span className="badge" style={{ fontSize: 10.5, marginRight: 6 }}>
                        {a.street}
                      </span>
                      <strong>{a.playerName}</strong> {a.type}
                      {a.type === 'bet' || a.type === 'raise'
                        ? ` to ${a.totalBet}`
                        : a.type === 'call'
                          ? ` ${a.addedAmount}`
                          : ''}
                      {a.isAllIn ? ' (ALL-IN)' : ''}
                    </div>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {a.markedForReview && <Bookmark size={13} color="var(--accent-gold)" />}
                      <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Pot {a.potAfter}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
