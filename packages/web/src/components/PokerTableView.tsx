import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  GUIDED_TABLE_SCENARIOS,
  ProgressiveHints,
  ShowdownComparisonBreakdown,
  analyzeDraws,
  buildStreetThinkingGuide,
  calculateCallBreakEvenPct,
  describeCardPlain,
  evaluateGuidedDecisionNote,
  explainShowdownComparison,
  getRaisePreview,
} from '@poker-zero/poker-engine';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  FastForward,
  HelpCircle,
  History,
  Lightbulb,
  Play,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ClientTableView, PreOutcomeDecisionRecord, api, preOutcomeStore } from '../api';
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
  onOpenWouldYouCall?: () => void;
  onOpenStreetPlaybook?: () => void;
}

const STREETS: Array<{ key: string; label: string; short: string }> = [
  { key: 'preflop', label: 'Preflop', short: 'Pre' },
  { key: 'flop', label: 'Flop', short: 'Flop' },
  { key: 'turn', label: 'Turn', short: 'Turn' },
  { key: 'river', label: 'River', short: 'River' },
];

const QUICK_REASONS = [
  'They could be bluffing',
  'My pair is probably best',
  'The pot price is cheap',
  'Their bet looks very strong',
];

function formatCompactStack(n: number): string {
  if (n >= 100000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

function describeSeatPosition(
  posLabel: string,
  seatCount: number,
  street: string,
): { shortCue: string; detail: string } {
  const norm = posLabel.toUpperCase();
  if (seatCount <= 2) {
    if (norm.includes('BTN') || norm.includes('SB')) {
      return {
        shortCue: street === 'preflop' ? 'BTN · 1st pre, Last post' : 'BTN · Acts Last',
        detail:
          'In 2-player poker, the Button acts first preflop and LAST on the Flop, Turn, and River — see your opponent act before deciding!',
      };
    }
    return {
      shortCue: street === 'preflop' ? 'BB · Last pre, 1st post' : 'BB · Acts First',
      detail:
        'You close preflop action in the Big Blind, then act FIRST on every postflop street — favor solid pairs & strong draws.',
    };
  }
  if (norm.includes('BTN')) {
    return {
      shortCue: 'BTN · Acts Last Postflop',
      detail: 'Best seat at the table! You act LAST on the Flop, Turn, and River — play wider and control the pot.',
    };
  }
  if (norm.includes('CO')) {
    return {
      shortCue: 'CO · Late Position',
      detail: 'Strong late seat — only the Button acts behind you. Good spot to raise when early seats fold.',
    };
  }
  if (norm.includes('HJ')) {
    return {
      shortCue: 'HJ · Middle Position',
      detail: 'Middle seat — stick to solid pairs, suited aces, and strong broadways.',
    };
  }
  if (norm.includes('UTG')) {
    return {
      shortCue: 'UTG · 1st Preflop (Tight)',
      detail: 'Hardest preflop seat: 5 players act behind you. Play tight (top ~15%) and fold borderline hands like K-J offsuit.',
    };
  }
  if (norm.includes('SB')) {
    return {
      shortCue: 'SB · 1st Postflop (Careful)',
      detail: 'You act FIRST on Flop, Turn, and River. Avoid calling weak hands just because you already posted half a blind.',
    };
  }
  return {
    shortCue: 'BB · Last Pre, 2nd Post',
    detail: 'You already posted 1 BB and close preflop action, then act early after the flop.',
  };
}

function formatOpponentActionText(
  a: ClientTableView['actions'][number],
): string {
  if (a.type === 'fold') return `${a.playerName} folded`;
  if (a.type === 'check') return `${a.playerName} checked`;
  if (a.type === 'call') return `${a.playerName} called ${a.addedAmount}${a.isAllIn ? ' (All-In)' : ''}`;
  if (a.type === 'bet') return `${a.playerName} bet ${a.totalBet}${a.isAllIn ? ' (All-In)' : ''}`;
  if (a.type === 'raise') return `${a.playerName} raised to ${a.totalBet}${a.isAllIn ? ' (All-In)' : ''}`;
  return `${a.playerName} acted`;
}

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
  onOpenStreetPlaybook,
}) => {
  const [tableId, setTableId] = useState(initialTableId);
  const [mode, setMode] = useState<'guided' | 'independent' | 'branched'>(initialMode);
  const [table, setTable] = useState<ClientTableView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guided pacing ("Next" pause when a new street or showdown arrives; toggleable to Fast Pace!)
  const [guidedPaceEnabled, setGuidedPaceEnabled] = useState(true);
  const [pausedStagePrompt, setPausedStagePrompt] = useState<string | null>(null);
  const [lastDecisionNote, setLastDecisionNote] = useState<string | null>(null);

  // Double-tap mutex & accidental-tap settle guard
  const actionInFlightRef = useRef(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [tapSettling, setTapSettling] = useState(false);

  // Mobile expandable sheets (keeps live table uncluttered on iPhone!)
  const [activeSheet, setActiveSheet] = useState<null | 'coach' | 'history' | 'setup' | 'raise' | 'belief'>(null);

  // Guided / Coach state
  const [coachRevealedInIndependent, setCoachRevealedInIndependent] = useState(false);
  const [hintTier, setHintTier] = useState<0 | 1 | 2 | 3>(0);
  const [hints, setHints] = useState<ProgressiveHints | null>(null);
  const [showWhatIHave, setShowWhatIHave] = useState(false);
  const [showOptionsHelp, setShowOptionsHelp] = useState(false);

  // Raise sheet sizing & validation
  const [betAmount, setBetAmount] = useState<number>(2);
  const [betInputText, setBetInputText] = useState<string>('2');
  const [betInputError, setBetInputError] = useState<string | null>(null);

  // Showdown interactive "Why did I win/lose?" stepper
  const [showdownWhyOpen, setShowdownWhyOpen] = useState(false);
  const [showdownStepIdx, setShowdownStepIdx] = useState(0);

  // Optional Duke pre-outcome belief logging (saved hidden for Review!)
  const [beliefOutOf10, setBeliefOutOf10] = useState<number>(5);
  const [beliefReason, setBeliefReason] = useState<string>(QUICK_REASONS[0]);
  const [beliefSavedBanner, setBeliefSavedBanner] = useState<string | null>(null);

  // Mark decision for review state
  const [markNextDecision, setMarkNextDecision] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [cardReadout, setCardReadout] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  // Independent table setup controls
  const [setupSeats, setSetupSeats] = useState<number>(defaultSeatCount);
  const [setupBlinds, setSetupBlinds] = useState<'1/2' | '2/5' | '5/10'>(
    defaultBigBlind === 10 ? '5/10' : defaultBigBlind === 5 ? '2/5' : '1/2',
  );

  const raiseInputRef = useRef<HTMLInputElement | null>(null);
  const prevStreetRef = useRef<string | null>(null);
  const prevHandIdRef = useRef<string | null>(null);

  const syncBetAmount = useCallback((val: number) => {
    setBetAmount(val);
    setBetInputText(String(val));
    setBetInputError(null);
  }, []);

  const resetTurnUi = useCallback(
    (view: ClientTableView, prevView?: ClientTableView | null) => {
      setHintTier(0);
      setHints(null);
      setShowWhatIHave(false);
      setShowOptionsHelp(false);
      setMarkNextDecision(false);
      setDecisionNote('');
      setBeliefSavedBanner(null);

      // Close raise/belief sheets cleanly
      setActiveSheet((cur) => (cur === 'raise' || cur === 'belief' ? null : cur));

      const legal = view.hud.legalActions;
      if (legal) {
        if (legal.canBet) syncBetAmount(legal.minBet);
        else if (legal.canRaise) syncBetAmount(legal.minRaiseTo);
      }

      if (!prevView || prevView.handId !== view.handId) {
        setLastDecisionNote(null);
      }

      if (view.isComplete) {
        setShowdownWhyOpen(false);
        setShowdownStepIdx(0);
      }

      // Guided pacing pause when street advances or showdown arrives within the SAME hand!
      if (
        prevView &&
        prevView.handId === view.handId &&
        view.mode === 'guided' &&
        guidedPaceEnabled
      ) {
        if (!prevView.isComplete && view.isComplete && view.resolution?.endedBy === 'showdown') {
          setPausedStagePrompt('Showdown reached — tap Next to inspect the cards');
        } else if (prevView.street !== view.street && !view.isComplete) {
          const stLabel =
            view.street === 'flop'
              ? 'Flop dealt (3 shared cards)'
              : view.street === 'turn'
                ? 'Turn dealt (4th shared card)'
                : view.street === 'river'
                  ? 'River dealt (5th & final shared card)'
                  : `New stage: ${view.street}`;
          setPausedStagePrompt(stLabel);
        }
      } else {
        setPausedStagePrompt(null);
      }

      // Brief settle window so an opponent finishing their turn never pops a button under a tapping finger
      if (prevView && prevView.handId === view.handId && !view.isComplete && view.hud.isHeroTurn) {
        setTapSettling(true);
        setTimeout(() => setTapSettling(false), 220);
      }

      // VoiceOver live announcement of latest opponent action or turn change
      const oppActions = view.actions.filter((a) => a.seat !== view.heroSeat);
      const latestOpp = oppActions[oppActions.length - 1];
      if (view.isComplete && view.resolution) {
        setLiveAnnouncement(view.resolution.summary);
      } else if (latestOpp) {
        setLiveAnnouncement(`${formatOpponentActionText(latestOpp)}. ${view.hud.whoseTurnLabel}`);
      } else {
        setLiveAnnouncement(view.hud.whoseTurnLabel);
      }

      prevStreetRef.current = view.street;
      prevHandIdRef.current = view.handId;
    },
    [guidedPaceEnabled, syncBetAmount],
  );

  const loadOrStartTable = useCallback(
    async (targetTableId: string, targetMode: 'guided' | 'independent' | 'branched') => {
      setLoading(true);
      setError(null);
      setPausedStagePrompt(null);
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
        resetTurnUi(view, null);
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
              : `${table.config.seatCount}-Player Table · ${table.hud.streetPokerName}`,
        stateJson: { tableId: table.tableId, mode: table.mode },
      })
      .catch(() => {});
  }, [table]);

  const handleAction = useCallback(
    async (type: string, amount?: number) => {
      if (!table || actionInFlightRef.current || tapSettling) return;
      actionInFlightRef.current = true;
      setSubmittingAction(true);
      setError(null);
      const prevSnapshot = table;
      const prevHero = prevSnapshot.players[prevSnapshot.heroSeat];
      const guidedNote =
        prevSnapshot.mode === 'guided' && prevHero?.visibleHoleCards
          ? evaluateGuidedDecisionNote({
              street: prevSnapshot.street,
              action: type as ActionType,
              holeCards: prevHero.visibleHoleCards,
              board: prevSnapshot.board,
              potBefore: prevSnapshot.pot,
              callAmountBefore: prevSnapshot.hud.costToStayIn,
            })
          : null;
      try {
        const updated = await api.sendTableAction(table.tableId, {
          type,
          amount,
          usedHint: hintTier > 0,
          markedForReview: markNextDecision,
          note: decisionNote.trim() || undefined,
        });
        setTable(updated);
        setLastDecisionNote(guidedNote);
        resetTurnUi(updated, prevSnapshot);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        actionInFlightRef.current = false;
        setSubmittingAction(false);
      }
    },
    [table, tapSettling, hintTier, markNextDecision, decisionNote, resetTurnUi],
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
    setActiveSheet(null);
    try {
      const fresh = await api.startTable({
        mode: 'guided',
        tableId: 'guided-main',
        scenarioId,
      });
      setTableId('guided-main');
      setMode('guided');
      setTable(fresh);
      resetTurnUi(fresh, null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleStartIndependent = async (seats = setupSeats, blindsKey = setupBlinds) => {
    setLoading(true);
    setError(null);
    setActiveSheet(null);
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
      resetTurnUi(fresh, null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleNextHand = async () => {
    if (!table || actionInFlightRef.current) return;
    setLoading(true);
    try {
      const next = await api.nextHand(table.tableId, true);
      setTable(next);
      resetTurnUi(next, null);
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
      resetTurnUi(next, null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSavePreOutcomeBelief = (chosenAction: 'call' | 'fold') => {
    if (!table || !table.hud.legalActions) return;
    const hero = table.players[table.heroSeat];
    if (!hero.visibleHoleCards) return;
    const rec: PreOutcomeDecisionRecord = {
      id: `pod-${table.handId}-${table.actions.length}`,
      handId: table.handId,
      createdAt: new Date().toISOString(),
      street: table.street,
      heroHoleCards: hero.visibleHoleCards,
      board: [...table.board],
      potBeforeCall: table.pot,
      callCost: table.hud.legalActions.callAmount,
      opponentSummary:
        table.actions
          .filter((a) => a.seat !== table.heroSeat)
          .slice(-2)
          .map(formatOpponentActionText)
          .join(' · ') || 'Opponent bet into the pot.',
      originalEstimateOutOf10: beliefOutOf10,
      originalReason: beliefReason,
      originalAction: chosenAction,
      revisedAssessment: null,
      revealed: false,
      outcomeSummary: null,
    };
    preOutcomeStore.save(rec);
    setBeliefSavedBanner(`Saved your ${beliefOutOf10}/10 estimate for Review (outcome stays hidden until you reveal it).`);
    setActiveSheet(null);
    handleAction(chosenAction);
  };

  // Validate numeric raise input cleanly (supports keyboard open on iPhone!)
  const handleBetTextChange = (raw: string) => {
    setBetInputText(raw);
    const legal = table?.hud.legalActions;
    if (!legal) return;
    const min = legal.canBet ? legal.minBet : legal.minRaiseTo;
    const max = legal.canBet ? legal.maxBet : legal.maxRaiseTo;
    const trimmed = raw.trim();
    if (!trimmed) {
      setBetInputError(`Enter a number between ${min} and ${max}.`);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      setBetInputError('Enter a whole chip amount.');
      return;
    }
    if (parsed < min) {
      setBetInputError(`Minimum ${legal.canBet ? 'bet' : 'raise to'} is ${min} chips.`);
      return;
    }
    if (parsed > max) {
      setBetInputError(`Maximum (All-In) is ${max} chips.`);
      return;
    }
    setBetInputError(null);
    setBetAmount(parsed);
  };

  // Keyboard shortcuts (desktop)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!table || table.isComplete || !table.hud.isHeroTurn || pausedStagePrompt) return;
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
        setActiveSheet('raise');
        setTimeout(() => raiseInputRef.current?.focus(), 40);
      } else if (k === 'm') {
        e.preventDefault();
        setMarkNextDecision((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [table, handleAction, pausedStagePrompt]);

  const raisePreview = useMemo(() => {
    if (!table || !table.hud.legalActions) return null;
    const legal = table.hud.legalActions;
    if (!legal.canBet && !legal.canRaise) return null;
    const hero = table.players[table.heroSeat];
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

  const showdownBreakdown: ShowdownComparisonBreakdown | null = useMemo(() => {
    if (!table?.isComplete || table.resolution?.endedBy !== 'showdown') return null;
    return explainShowdownComparison(table.board, table.resolution.showdownHands);
  }, [table]);

  if (loading && !table) {
    return <div className="panel">Setting up your poker table…</div>;
  }

  if (!table) {
    return <div className="panel">Unable to load table. {error}</div>;
  }

  const hero = table.players[table.heroSeat];
  const opponents = table.players.filter((p) => p.seat !== table.heroSeat);
  const isSixMax = table.config.seatCount > 2;
  const legal = table.hud.legalActions;
  const showBeginnerCoach = mode === 'guided' || coachRevealedInIndependent;

  // Determine card highlights (during active play vs. step-by-step interactive showdown!)
  const activeShowdownStep =
    showdownWhyOpen && showdownBreakdown
      ? showdownBreakdown.steps[Math.min(showdownStepIdx, showdownBreakdown.steps.length - 1)]
      : null;

  const bestFiveHeroIds = new Set(
    activeShowdownStep
      ? activeShowdownStep.highlightCardIdsBySeat[hero.seat] ?? []
      : table.isComplete && table.resolution?.endedBy === 'showdown'
        ? table.resolution.showdownHands.find((h) => h.seat === hero.seat)?.bestFive.cards.map((c) => c.id) ?? []
        : table.hud.evaluatedBestFive?.makingCardIds ?? [],
  );

  const highlightBoardIds = new Set(
    activeShowdownStep
      ? activeShowdownStep.highlightBoardCardIds
      : table.isComplete && table.resolution?.endedBy === 'showdown'
        ? table.resolution.showdownHands
            .filter((h) => h.totalWon > 0)
            .flatMap((h) => h.bestFive.cards.map((c) => c.id))
        : table.hud.evaluatedBestFive?.makingCardIds ?? [],
  );

  // Latest opponent action pill (e.g. "Maya called 10")
  const recentOppActions = table.actions.filter((a) => a.seat !== table.heroSeat);
  const latestOppAction = recentOppActions[recentOppActions.length - 1] ?? null;

  // Dynamic street-by-street thinking, game theory & probability-timing guide
  const streetGuide = hero.visibleHoleCards
    ? buildStreetThinkingGuide({
        street: table.street,
        holeCards: hero.visibleHoleCards,
        board: table.board,
        pot: table.pot,
        callAmount: legal ? legal.callAmount : table.hud.costToStayIn,
        positionLabel: hero.positionLabel,
        seatCount: table.players.length,
        lastOpponentActionText: latestOppAction ? formatOpponentActionText(latestOppAction) : null,
      })
    : null;

  const heroWonShowdown =
    table.isComplete &&
    table.resolution?.endedBy === 'showdown' &&
    (table.resolution.showdownHands.find((h) => h.seat === hero.seat)?.totalWon ?? 0) > 0;

  // 5 stable board slots so board NEVER shifts vertically as Flop/Turn/River arrive!
  const boardSlots = [0, 1, 2, 3, 4];

  return (
    <div className="table-page-shell">
      {/* Screen-reader / VoiceOver single-announcement region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Compact Single-Row Table Utility Bar (44px high on iPhone!) */}
      <div className="table-utility-bar">
        <div className="utility-seg">
          <button
            type="button"
            className={`util-pill ${mode === 'guided' ? 'active' : ''}`}
            onClick={() => loadOrStartTable('guided-main', 'guided')}
            data-testid="mode-guided-btn"
          >
            <Lightbulb size={13} /> Guided
          </button>
          <button
            type="button"
            className={`util-pill ${mode === 'independent' && setupSeats === 2 ? 'active' : ''}`}
            onClick={() => {
              setSetupSeats(2);
              handleStartIndependent(2, setupBlinds);
            }}
            data-testid="mode-independent-btn"
          >
            2p
          </button>
          <button
            type="button"
            className={`util-pill ${mode === 'independent' && setupSeats === 6 ? 'active' : ''}`}
            onClick={() => {
              setSetupSeats(6);
              handleStartIndependent(6, setupBlinds);
            }}
            data-testid="mode-sixmax-btn"
          >
            <Users size={13} /> 6p
          </button>
        </div>

        <div className="utility-right-row">
          {mode === 'guided' && (
            <button
              type="button"
              className="util-icon-btn"
              onClick={() => {
                setGuidedPaceEnabled((v) => !v);
                setPausedStagePrompt(null);
              }}
              data-testid="toggle-pace-btn"
              title="Toggle Guided Pace (pause with Next) vs Fast Pace"
            >
              <FastForward size={13} />
              <span>{guidedPaceEnabled ? 'Pace' : 'Fast'}</span>
            </button>
          )}
          <button
            type="button"
            className="util-icon-btn mobile-only-flex"
            onClick={() => setActiveSheet('coach')}
            data-testid="open-coach-sheet-btn"
            aria-label="Open table coach and hints"
          >
            <Sparkles size={13} color="var(--accent-gold)" />
            <span>Coach</span>
          </button>
          <button
            type="button"
            className="util-icon-btn"
            onClick={() => setActiveSheet('history')}
            data-testid="open-history-sheet-btn"
            aria-label={`Action history (${table.actions.length} actions)`}
          >
            <History size={13} />
            <span className="mono">{table.actions.length}</span>
          </button>
          <button
            type="button"
            className="util-icon-btn"
            onClick={() => setActiveSheet('setup')}
            data-testid="open-table-setup-btn"
            aria-label="Table setup and lesson hands"
          >
            <SlidersHorizontal size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div className="callout callout-coral" style={{ fontSize: 13.5, padding: '8px 12px' }}>
          {error}
        </div>
      )}
      {beliefSavedBanner && (
        <div className="callout callout-blue" style={{ fontSize: 13, padding: '8px 12px' }}>
          {beliefSavedBanner}
        </div>
      )}

      {/* Main Split Workspace (Desktop: 2-column; iPhone Portrait: Table + Sticky Thumb Action Dock fit above fold!) */}
      <div className="play-workspace">
        {/* LEFT / PRIMARY COLUMN: Felt Table + Thumb Action Dock */}
        <div className="table-primary-col">
          <div className="felt-table-outer">
            <div className={`felt-table-inner ${isSixMax ? 'felt-sixmax' : 'felt-hu'}`}>
              {/* 1. OPPONENTS ZONE (Heads-Up sleek row OR 6-Player compact 3+2 grid) */}
              <div className={`opponents-grid ${isSixMax ? 'sixmax-grid' : 'hu-grid'}`}>
                {opponents.map((opp) => {
                  const isActing = !table.isComplete && table.actingSeat === opp.seat;
                  const isButton = table.buttonSeat === opp.seat;
                  const oppHighlightIds = new Set(
                    activeShowdownStep
                      ? activeShowdownStep.highlightCardIdsBySeat[opp.seat] ?? []
                      : table.isComplete && table.resolution?.endedBy === 'showdown'
                        ? table.resolution.showdownHands.find((h) => h.seat === opp.seat)?.bestFive.cards.map((c) => c.id) ?? []
                        : [],
                  );
                  return (
                    <div
                      key={opp.seat}
                      className={`seat-pod ${isSixMax ? 'seat-pod-compact' : 'seat-pod-hu'} ${isActing ? 'acting' : ''} ${opp.folded ? 'folded' : ''}`}
                      data-testid={`seat-pod-${opp.seat}`}
                    >
                      <div className="seat-top-line">
                        <div className="seat-name-wrap">
                          {isButton && (
                            <span className="dealer-puck dealer-puck-sm" title="Dealer Button">
                              D
                            </span>
                          )}
                          <strong className="seat-name-text" title={opp.name}>
                            {opp.name}
                          </strong>
                        </div>
                        <span className="seat-pos-tag mono">{opp.positionLabel}</span>
                      </div>

                      <div className="seat-meta-line">
                        <span className="mono seat-stack-text">{formatCompactStack(opp.stack)}</span>
                        {opp.allIn && !opp.folded ? (
                          <span className="badge badge-gold mono" style={{ padding: '1px 6px', fontSize: 10 }}>
                            ALL-IN
                          </span>
                        ) : opp.folded ? (
                          <span className="badge badge-coral" style={{ padding: '1px 6px', fontSize: 10 }}>
                            Folded
                          </span>
                        ) : opp.streetBet > 0 ? (
                          <span className="badge badge-gold mono" style={{ padding: '1px 6px', fontSize: 10.5 }}>
                            Bet {opp.streetBet}
                          </span>
                        ) : null}
                      </div>

                      {/* Opponent cards (face-up at showdown, tiny backs otherwise so table stays compact!) */}
                      {opp.visibleHoleCards ? (
                        <div className="card-row" style={{ gap: 4, justifyContent: 'center', marginTop: 2 }}>
                          {opp.visibleHoleCards.map((c) => (
                            <PlayingCard
                              key={c.id}
                              card={c}
                              size="xs"
                              fourColor={fourColor}
                              highlighted={table.isComplete && oppHighlightIds.has(c.id)}
                              dimmed={table.isComplete && oppHighlightIds.size > 0 && !oppHighlightIds.has(c.id)}
                              speakOnTap={speakCards}
                              onDescribe={(t) => setCardReadout(t)}
                            />
                          ))}
                        </div>
                      ) : !isSixMax ? (
                        <div className="card-row" style={{ gap: 4, justifyContent: 'center' }}>
                          <PlayingCard faceDown size="xs" dimmed={opp.folded} />
                          <PlayingCard faceDown size="xs" dimmed={opp.folded} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* 2. BOARD & POT CENTER ZONE (Fixed height — never shifts as Flop/Turn/River arrive!) */}
              <div className="board-center-zone">
                <div className="board-status-row">
                  <div className="street-track-compact">
                    {STREETS.map((s) => (
                      <span
                        key={s.key}
                        className={`street-pill-sm ${table.street === s.key ? 'active' : ''}`}
                      >
                        {s.short}
                      </span>
                    ))}
                  </div>
                  <div className="pot-pill-compact" data-testid="table-pot-display">
                    <span className="pot-chip-dot" />
                    <span>
                      <Term word="pot">Pot</Term> <strong className="mono">{table.pot}</strong>
                    </span>
                    <span className="pot-unit-hint">(incl. bets)</span>
                  </div>
                </div>

                {/* Live Opponent Action Banner (reopenable via History!) */}
                {latestOppAction && !table.isComplete && (
                  <button
                    type="button"
                    className="live-action-pill"
                    onClick={() => setActiveSheet('history')}
                    data-testid="live-opponent-action"
                  >
                    <span>{formatOpponentActionText(latestOppAction)}</span>
                    <ChevronRight size={13} />
                  </button>
                )}

                {table.pots.length > 1 && table.players.some((p) => p.allIn && !p.folded) && (
                  <div className="row-wrap" style={{ gap: 5, justifyContent: 'center' }}>
                    {table.pots.map((sp) => (
                      <span key={sp.id} className="badge badge-gold mono" style={{ fontSize: 11 }}>
                        {sp.label}: {sp.amount}
                      </span>
                    ))}
                  </div>
                )}

                {/* Stable 5-Card Community Board */}
                <div className="board-five-row" data-testid="community-board">
                  {boardSlots.map((idx) => {
                    const card = table.board[idx];
                    if (!card) {
                      return (
                        <div key={idx} className="board-card-placeholder" aria-hidden="true">
                          <span>{idx < 3 ? 'Flop' : idx === 3 ? 'Turn' : 'River'}</span>
                        </div>
                      );
                    }
                    const isHl = showBeginnerCoach || table.isComplete ? highlightBoardIds.has(card.id) : false;
                    const isDim =
                      table.isComplete && highlightBoardIds.size > 0 && !highlightBoardIds.has(card.id);
                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        size="sm"
                        fourColor={fourColor}
                        highlighted={isHl}
                        dimmed={isDim}
                        speakOnTap={speakCards}
                        onDescribe={(t) => setCardReadout(t)}
                      />
                    );
                  })}
                </div>
              </div>

              {/* 3. HERO SEAT (Consistent position at bottom of felt, visually distinct private card tray!) */}
              <div
                className={`hero-mobile-tray ${!table.isComplete && table.hud.isHeroTurn ? 'hero-acting' : ''} ${hero.folded ? 'folded' : ''}`}
                data-testid="hero-seat-tray"
              >
                <div className="hero-tray-header">
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {table.buttonSeat === hero.seat && (
                      <span className="dealer-puck dealer-puck-sm" title="You have the Dealer Button">
                        D
                      </span>
                    )}
                    <strong style={{ fontSize: 13.5 }}>You</strong>
                    <span
                      className="badge badge-emerald mono"
                      style={{ fontSize: 10.5, padding: '1px 7px' }}
                      data-testid="hero-position-cue"
                    >
                      {describeSeatPosition(hero.positionLabel, table.players.length, table.street).shortCue}
                    </span>
                    {!table.isComplete && table.hud.isHeroTurn && (
                      <span className="badge badge-gold" style={{ fontSize: 10.5, padding: '1px 7px' }}>
                        YOUR TURN
                      </span>
                    )}
                  </div>
                  <div className="row-wrap" style={{ gap: 6, flexShrink: 0 }}>
                    <span
                      className="mono"
                      style={{ fontSize: 13, whiteSpace: 'nowrap' }}
                      data-testid="hero-stack-display"
                    >
                      Stack <strong>{formatCompactStack(hero.stack)}</strong>
                    </span>
                    {hero.streetBet > 0 && (
                      <span className="badge badge-gold mono" style={{ fontSize: 10.5, padding: '1px 7px' }}>
                        In: {hero.streetBet}
                      </span>
                    )}
                  </div>
                </div>

                <div className="hero-tray-body">
                  <div className="card-row" style={{ gap: 8 }}>
                    {hero.visibleHoleCards?.map((c) => {
                      const isHl = showBeginnerCoach || table.isComplete ? bestFiveHeroIds.has(c.id) : false;
                      const isDim =
                        table.isComplete && bestFiveHeroIds.size > 0 && !bestFiveHeroIds.has(c.id);
                      return (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="md"
                          fourColor={fourColor}
                          highlighted={isHl}
                          dimmed={isDim}
                          speakOnTap={speakCards}
                          onDescribe={(t) => setCardReadout(t)}
                        />
                      );
                    })}
                  </div>

                  <div className="hero-hand-summary">
                    <span className="hero-holding-label" data-testid="hero-holding-pill">
                      {showBeginnerCoach ? table.hud.holdingHeadline : 'Your Private Cards'}
                    </span>
                    <span className="hero-cost-sub">
                      {cardReadout
                        ? `Tapped: ${cardReadout}`
                        : !table.isComplete && legal
                          ? legal.callAmount > 0
                            ? `Owe ${legal.callAmount} to call`
                            : 'Free to check (0 chips)'
                          : table.resolution?.endedBy === 'showdown'
                            ? 'Showdown complete'
                            : ''}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. THUMB-REACH ACTION DOCK (OR Guided Street-Thinking Pause OR Showdown Breakdown) */}
          {pausedStagePrompt ? (
            <div className="thumb-action-dock guided-pause-dock stack-sm" data-testid="guided-next-pause">
              <div className="row-between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 14, color: 'var(--accent-gold)' }}>{pausedStagePrompt}</strong>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setPausedStagePrompt(null)}
                  data-testid="guided-next-btn"
                  style={{ minHeight: 38, padding: '6px 14px', flexShrink: 0 }}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
              {lastDecisionNote && (
                <div className="guided-pause-note" data-testid="guided-last-decision-note">
                  {lastDecisionNote}
                </div>
              )}
              {!table.isComplete && streetGuide && (
                <div className="guided-street-brief stack-xs" data-testid="guided-street-brief">
                  <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                    <strong>What changed:</strong> {streetGuide.whatChanged}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong>How to think ({streetGuide.gameTheoryConcept}):</strong> {streetGuide.howToThink}
                  </div>
                  <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <div className="guided-prob-pill">
                      <strong>{streetGuide.probabilityBadge}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setGuidedPaceEnabled(false);
                        setPausedStagePrompt(null);
                      }}
                    >
                      Speed up
                    </button>
                  </div>
                </div>
              )}
              {table.isComplete && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setGuidedPaceEnabled(false);
                    setPausedStagePrompt(null);
                  }}
                >
                  Skip pauses (Fast Pace)
                </button>
              )}
            </div>
          ) : !table.isComplete && table.hud.isHeroTurn && legal ? (
            <div className="thumb-action-dock" data-testid="table-action-panel">
              {/* Compact 1-line Street Mindset Strip in Guided Mode (tappable to open Street Game Theory Coach!) */}
              {mode === 'guided' && streetGuide && (
                <button
                  type="button"
                  className="street-mindset-strip"
                  onClick={() => setActiveSheet('coach')}
                  data-testid="street-mindset-strip"
                >
                  <span className="street-mindset-text">{streetGuide.shortCue}</span>
                  <span className="street-mindset-cta">
                    How to think <ChevronRight size={13} />
                  </span>
                </button>
              )}
              {/* Primary 3-button thumb row above iPhone home indicator */}
              <div className="mobile-action-dock-row">
                {table.hud.actionButtons.map((btn) => {
                  const isBetOrRaise = btn.type === 'bet' || btn.type === 'raise';
                  const shortTitle =
                    btn.type === 'fold'
                      ? 'Fold'
                      : btn.type === 'check'
                        ? 'Check'
                        : btn.type === 'call'
                          ? `Call ${legal.callAmount}`
                          : btn.type === 'bet'
                            ? `Bet`
                            : `Raise`;
                  const shortSub =
                    btn.type === 'fold'
                      ? 'Give up'
                      : btn.type === 'check'
                        ? '0 chips'
                        : btn.type === 'call'
                          ? `+${legal.callAmount} chips`
                          : btn.type === 'bet'
                            ? `Min ${legal.minBet}`
                            : `Min ${legal.minRaiseTo}`;
                  const voiceOverLabel =
                    btn.type === 'fold'
                      ? 'Fold and give up this pot'
                      : btn.type === 'check'
                        ? 'Check for 0 chips'
                        : btn.type === 'call'
                          ? `Call ${legal.callAmount} chips`
                          : btn.type === 'bet'
                            ? `Bet starting at ${legal.minBet} chips`
                            : `Raise starting at ${legal.minRaiseTo} chips`;

                  return (
                    <button
                      key={btn.type}
                      type="button"
                      disabled={submittingAction || tapSettling}
                      className={`action-btn touch-target-lg ${
                        btn.type === 'fold'
                          ? 'fold'
                          : isBetOrRaise
                            ? 'bet-raise'
                            : 'check-call'
                      }`}
                      onClick={() => {
                        if (isBetOrRaise) {
                          setActiveSheet('raise');
                        } else {
                          handleAction(btn.type);
                        }
                      }}
                      aria-label={voiceOverLabel}
                      data-testid={`action-btn-${btn.type}`}
                    >
                      <span className="action-btn-title">
                        <span>{shortTitle}</span>
                        <span className="kbd">{btn.hotkey}</span>
                      </span>
                      <span className="action-btn-sub">{shortSub}</span>
                    </button>
                  );
                })}
              </div>

              {/* Compact Secondary Utility Row: Hint, Hand Chart, Mark, Optional Pre-Outcome Belief */}
              <div className="dock-sub-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    handleRequestHint();
                    setActiveSheet('coach');
                  }}
                  data-testid="give-me-hint-btn"
                >
                  <Sparkles size={13} color="var(--accent-gold)" /> Hint
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onOpenHandReference}
                  data-testid="dock-hand-ref-btn"
                >
                  <BookOpen size={13} /> Hands
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${markNextDecision ? 'btn-primary' : ''}`}
                  onClick={() => setMarkNextDecision((v) => !v)}
                  data-testid="mark-decision-btn"
                >
                  <Bookmark size={13} /> {markNextDecision ? 'Marked ✓' : 'Mark'}
                </button>
                {legal.canCall && legal.callAmount > 0 && table.board.length >= 3 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveSheet('belief')}
                    data-testid="log-belief-btn"
                  >
                    Estimate?
                  </button>
                )}
              </div>

              {markNextDecision && (
                <input
                  type="text"
                  placeholder="Optional note for Review…"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  data-testid="mark-decision-note"
                  style={{ width: '100%' }}
                />
              )}

              {legal.raiseBlockedByShortAllIn && (
                <div className="callout callout-blue" style={{ fontSize: 12.5, padding: '7px 10px' }}>
                  Raising is closed after a short <Term word="all-in" />. You may still Call or Fold.
                </div>
              )}
            </div>
          ) : table.isComplete && table.resolution ? (
            /* SHOWDOWN / END-OF-HAND INTERACTIVE PANEL */
            <div className="panel stack-sm" data-testid="hand-complete-panel">
              <div className="row-between">
                <div className="row-wrap" style={{ gap: 7 }}>
                  <CheckCircle2 size={19} color="var(--accent-emerald)" />
                  <strong style={{ fontSize: 16 }}>
                    {table.resolution.endedBy === 'showdown' ? 'Showdown' : 'Won by Fold'}
                  </strong>
                </div>
                <span className="badge badge-gold">Saved to Review</span>
              </div>

              <div className="callout callout-emerald" style={{ fontSize: 14, padding: '10px 12px' }}>
                <strong>{table.resolution.summary}</strong>
              </div>

              {/* Interactive "Why did I lose?" / "Why did I win?" Card-by-Card Stepper */}
              {showdownBreakdown && (
                <div className="stack-sm">
                  <button
                    type="button"
                    className={`btn touch-target ${showdownWhyOpen ? 'btn-primary' : 'btn-emerald'}`}
                    onClick={() => {
                      setShowdownWhyOpen((v) => !v);
                      setShowdownStepIdx(0);
                    }}
                    data-testid="showdown-why-btn"
                    style={{ width: '100%' }}
                  >
                    <HelpCircle size={16} />
                    {showdownWhyOpen
                      ? 'Hide card-by-card breakdown'
                      : showdownBreakdown.isSplit
                        ? 'Why was the pot split?'
                        : heroWonShowdown
                          ? 'Why did I win? (Show on the cards)'
                          : 'Why did I lose? (Show on the cards)'}
                  </button>

                  {showdownWhyOpen && activeShowdownStep && (
                    <div
                      className="callout callout-gold stack-sm"
                      data-testid="showdown-comparison-stepper"
                    >
                      <div className="row-between">
                        <span className="badge badge-gold">{activeShowdownStep.badge}</span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {showdownStepIdx + 1} / {showdownBreakdown.steps.length}
                        </span>
                      </div>
                      <strong style={{ fontSize: 15 }}>{activeShowdownStep.title}</strong>
                      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                        {activeShowdownStep.detail}
                      </div>

                      {/* Side-by-side player best-5 comparison cards with active tie-break highlights */}
                      <div className="grid-2" style={{ gap: 8 }}>
                        {table.resolution.showdownHands.map((sh) => {
                          const hlSet = new Set(activeShowdownStep.highlightCardIdsBySeat[sh.seat] ?? []);
                          return (
                            <div key={sh.seat} className="panel-subtle stack-sm" style={{ padding: 8 }}>
                              <div className="row-between" style={{ gap: 4 }}>
                                <strong style={{ fontSize: 13 }}>{sh.playerName}</strong>
                                <span className={`badge ${sh.totalWon > 0 ? 'badge-emerald' : ''}`} style={{ fontSize: 10.5 }}>
                                  {sh.totalWon > 0 ? `+${sh.totalWon}` : sh.bestFive.label}
                                </span>
                              </div>
                              <div className="board-five-row" style={{ gap: 3 }}>
                                {sh.bestFive.cards.map((c) => (
                                  <PlayingCard
                                    key={c.id}
                                    card={c}
                                    size="xs"
                                    fourColor={fourColor}
                                    highlighted={hlSet.has(c.id)}
                                    dimmed={hlSet.size > 0 && !hlSet.has(c.id)}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {showdownBreakdown.steps.length > 1 && (
                        <div className="row-between">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={showdownStepIdx === 0}
                            onClick={() => setShowdownStepIdx((i) => Math.max(0, i - 1))}
                          >
                            Prev step
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={showdownStepIdx >= showdownBreakdown.steps.length - 1}
                            onClick={() =>
                              setShowdownStepIdx((i) => Math.min(showdownBreakdown.steps.length - 1, i + 1))
                            }
                            data-testid="showdown-next-step-btn"
                          >
                            Next comparison step →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="mobile-action-dock-row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary touch-target"
                  onClick={handleNextHand}
                  data-testid="next-hand-btn"
                  style={{ flex: 1.4 }}
                >
                  <Play size={15} /> Next Hand
                </button>
                <button
                  type="button"
                  className="btn touch-target"
                  onClick={() => handleRetry('similar')}
                  data-testid="retry-similar-btn"
                  style={{ flex: 1 }}
                >
                  <Shuffle size={14} /> Similar
                </button>
                <button
                  type="button"
                  className="btn touch-target"
                  onClick={() => onInspectInReplayer(table.handId)}
                  data-testid="inspect-replayer-btn"
                  style={{ flex: 1 }}
                >
                  <History size={14} /> Replay
                </button>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleRetry('exact')}
                data-testid="retry-exact-btn"
              >
                <RefreshCw size={13} /> Retry Exact Deal
              </button>
            </div>
          ) : null}
        </div>

        {/* RIGHT SIDEBAR (Desktop only — on mobile these live in crisp 1-thumb bottom sheets!) */}
        <div className="desktop-only-sidebar stack-md">
          {showBeginnerCoach ? (
            <div className="panel stack-md" data-testid="beginner-hud-panel">
              <div className="row-between">
                <h3 style={{ fontSize: 18 }}>{mode === 'guided' ? 'Guided Table Coach' : 'Table Coach'}</h3>
                <button type="button" className="btn btn-sm" onClick={onOpenHandReference}>
                  Hand Chart (?)
                </button>
              </div>

              <div className="stack-sm" data-testid="table-four-step-coach">
                {streetGuide && (
                  <div className="panel-subtle street-gt-card stack-xs" data-testid="desktop-street-gt-card">
                    <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <span className="section-eyebrow">
                        {table.hud.streetPokerName} · Game Theory
                      </span>
                      <span className="chip-pill">{streetGuide.gameTheoryConcept}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      {streetGuide.howToThink}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      <strong style={{ color: 'var(--accent-gold)' }}>{streetGuide.probabilityBadge}:</strong>{' '}
                      {streetGuide.probabilityGuidance}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--accent-emerald)', lineHeight: 1.4 }}>
                      <strong>Plan:</strong> {streetGuide.actionLens}
                    </div>
                  </div>
                )}
                {lastDecisionNote && (
                  <div className="guided-pause-note">{lastDecisionNote}</div>
                )}
                {(() => {
                  const posInfo = describeSeatPosition(hero.positionLabel, table.players.length, table.street);
                  const liveDraws =
                    hero.visibleHoleCards && (table.board.length === 3 || table.board.length === 4)
                      ? analyzeDraws(hero.visibleHoleCards, table.board)
                      : null;
                  const unseen = 52 - (2 + table.board.length);
                  const drawOuts = liveDraws ? liveDraws.combinedDrawOuts.length : 0;
                  const drawNextPct = liveDraws ? liveDraws.nextCardHitPct : 0;
                  const bePct =
                    legal && legal.callAmount > 0
                      ? calculateCallBreakEvenPct(legal.callAmount, table.pot)
                      : 0;
                  return (
                    <>
                      <div className="panel-subtle">
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          1. Hand &amp; Draws
                        </div>
                        <strong style={{ fontSize: 15, color: 'var(--accent-gold)' }}>{table.hud.holdingHeadline}</strong>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                          {table.hud.holdingDetail}
                        </div>
                        {drawOuts > 0 && (
                          <div style={{ fontSize: 12.5, color: 'var(--accent-emerald)', marginTop: 4 }}>
                            Live draw: <strong>{drawOuts} outs</strong> (~{drawNextPct}% next card · Rule of 2: ~{drawOuts * 2}%)
                          </div>
                        )}
                      </div>
                      <div className="panel-subtle">
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          2. Your Seat &amp; Turn Order
                        </div>
                        <strong style={{ fontSize: 14 }}>{posInfo.shortCue}</strong>
                        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          {posInfo.detail}
                        </div>
                      </div>
                      <div className="panel-subtle">
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          3. Price &amp; Pot Odds
                        </div>
                        <strong style={{ fontSize: 14 }}>{table.hud.whoseTurnLabel}</strong>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{table.hud.costSummary}</div>
                        {legal && legal.callAmount > 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--accent-gold)', marginTop: 3 }}>
                            Break-even to call: <strong>{bePct}%</strong> ({legal.callAmount} ÷ {table.pot + legal.callAmount} final pot)
                          </div>
                        ) : (
                          <div style={{ fontSize: 12.5, color: 'var(--accent-emerald)', marginTop: 3 }}>
                            No bet to face — checking is free (0 chips).
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              {!table.isComplete && table.hud.isHeroTurn && (
                <div className="stack-sm">
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setShowWhatIHave((v) => !v)}>
                      What do I have?
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setShowOptionsHelp((v) => !v)}>
                      Options
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleRequestHint}
                    >
                      <Sparkles size={13} />
                      {hintTier === 0 ? 'Hint' : hintTier < 3 ? `More (${hintTier}/3)` : 'Full hint'}
                    </button>
                  </div>

                  {showWhatIHave && (
                    <div className="callout callout-blue" style={{ fontSize: 13 }}>
                      <strong>Your cards:</strong> {hero.visibleHoleCards?.map(describeCardPlain).join(' & ')}.{' '}
                      {table.hud.holdingDetail}
                    </div>
                  )}
                  {showOptionsHelp && (
                    <div className="callout callout-blue stack-sm" style={{ fontSize: 12.5 }}>
                      {table.hud.actionButtons.map((b) => (
                        <div key={b.type}>
                          • <strong>{b.primaryLabel}:</strong> {b.consequenceLabel}
                        </div>
                      ))}
                    </div>
                  )}
                  {hints && hintTier >= 1 && (
                    <div className="callout callout-gold stack-sm" style={{ fontSize: 13 }} data-testid="progressive-hint-box">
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
                            <strong>{hints.tier3Recommendation.headline}:</strong> {hints.tier3Recommendation.reasoning}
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
                <h3 style={{ fontSize: 17 }}>Independent Play</h3>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setCoachRevealedInIndependent(true)}
                  data-testid="toggle-independent-coach"
                >
                  Show Coach
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                Coaching hidden until you ask. Tap <strong>Mark</strong> anytime to save a hand for Review.
              </p>
            </div>
          )}

          {/* Desktop Action History */}
          <div className="panel stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 14 }}>Action History</strong>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {table.actions.length} actions
              </span>
            </div>
            <div style={{ maxHeight: 210, overflowY: 'auto' }} className="stack-sm">
              {table.actions.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Blinds posted ({table.config.smallBlind}/{table.config.bigBlind}).
                </div>
              ) : (
                table.actions.map((a) => (
                  <div key={a.index} className="row-between" style={{ fontSize: 13 }}>
                    <span>
                      <span className="badge" style={{ fontSize: 10, marginRight: 6 }}>{a.street}</span>
                      {formatOpponentActionText(a)}
                    </span>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pot {a.potAfter}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================= BOTTOM SHEETS (One-Thumb Mobile Experience!) ================= */}

      {/* 1. DEDICATED RAISE BOTTOM SHEET */}
      {activeSheet === 'raise' && legal && (legal.canBet || legal.canRaise) && raisePreview && (
        <div
          className="bottom-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Choose bet or raise amount"
          onClick={() => setActiveSheet(null)}
        >
          <div className="bottom-sheet-card stack-md" onClick={(e) => e.stopPropagation()} data-testid="raise-preview-panel">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>
                {legal.canBet ? 'Choose Bet Amount' : 'Raise Total Bet'}
              </strong>
              <button
                type="button"
                className="btn btn-ghost touch-target"
                onClick={() => setActiveSheet(null)}
                aria-label="Close raise sheet"
              >
                <X size={20} />
              </button>
            </div>

            {/* Presets */}
            <div className="raise-preset-grid">
              {[
                { key: 'min', label: 'Min', val: legal.canBet ? legal.minBet : legal.minRaiseTo },
                {
                  key: 'halfpot',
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
                  key: 'pot',
                  label: 'Pot',
                  val: Math.min(
                    legal.canBet ? legal.maxBet : legal.maxRaiseTo,
                    Math.max(
                      legal.canBet ? legal.minBet : legal.minRaiseTo,
                      Math.round(table.currentBet + table.pot),
                    ),
                  ),
                },
                { key: 'allin', label: 'All-In', val: legal.canBet ? legal.maxBet : legal.maxRaiseTo },
              ].map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`btn touch-target ${betAmount === preset.val && !betInputError ? 'btn-primary' : ''}`}
                  onClick={() => syncBetAmount(preset.val)}
                  data-testid={`raise-preset-${preset.key}`}
                >
                  {preset.label} ({preset.val})
                </button>
              ))}
            </div>

            {/* Precise numeric input + slider */}
            <div className="row-between" style={{ gap: 10 }}>
              <label htmlFor="raise-numeric-input" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Exact total ({legal.canBet ? legal.minBet : legal.minRaiseTo}–{legal.canBet ? legal.maxBet : legal.maxRaiseTo}):
              </label>
              <input
                id="raise-numeric-input"
                ref={raiseInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className="mono"
                value={betInputText}
                onChange={(e) => handleBetTextChange(e.target.value)}
                data-testid="raise-numeric-input"
                style={{ width: 110, textAlign: 'right', fontWeight: 700 }}
              />
            </div>

            <input
              type="range"
              min={legal.canBet ? legal.minBet : legal.minRaiseTo}
              max={legal.canBet ? legal.maxBet : legal.maxRaiseTo}
              step={1}
              value={betAmount}
              onChange={(e) => syncBetAmount(Number(e.target.value))}
              aria-label="Raise amount slider"
            />

            {betInputError && (
              <div className="callout callout-coral" style={{ fontSize: 13, padding: '8px 10px' }} data-testid="raise-input-error">
                {betInputError}
              </div>
            )}

            {/* Clear Consequence Breakdown: Total Bet + Extra Chips Leaving Stack */}
            <div className="raise-consequence-grid">
              <div className="panel-subtle" style={{ padding: '8px 10px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>New total bet</div>
                <strong className="mono" style={{ fontSize: 15 }}>{raisePreview.newTotalBet} chips</strong>
              </div>
              <div className="panel-subtle" style={{ padding: '8px 10px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Additional from stack</div>
                <strong className="mono" style={{ fontSize: 15, color: 'var(--accent-gold)' }}>
                  +{raisePreview.extraChipsFromStack} chips
                </strong>
              </div>
              <div className="panel-subtle" style={{ padding: '8px 10px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Stack left</div>
                <strong className="mono" style={{ fontSize: 14 }}>{raisePreview.remainingStackAfter}</strong>
              </div>
              <div className="panel-subtle" style={{ padding: '8px 10px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Opponent to call</div>
                <strong className="mono" style={{ fontSize: 14 }}>{raisePreview.nextPlayerMustCall}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg touch-target-lg"
              disabled={Boolean(betInputError) || submittingAction}
              onClick={() => handleAction(legal.canBet ? 'bet' : 'raise', betAmount)}
              data-testid="confirm-bet-raise-btn"
              style={{ width: '100%' }}
            >
              {legal.canBet
                ? `Bet ${betAmount} (+${raisePreview.extraChipsFromStack} chips)`
                : `Raise to ${betAmount} (+${raisePreview.extraChipsFromStack} chips)`}
            </button>
          </div>
        </div>
      )}

      {/* 2. COACH & PROGRESSIVE HINTS BOTTOM SHEET */}
      {activeSheet === 'coach' && (
        <div
          className="bottom-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Table Coach and Hints"
          onClick={() => setActiveSheet(null)}
        >
          <div className="bottom-sheet-card stack-md" onClick={(e) => e.stopPropagation()} data-testid="coach-sheet">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>Table Coach & Hints</strong>
              <button
                type="button"
                className="btn btn-ghost touch-target"
                onClick={() => setActiveSheet(null)}
                aria-label="Close coach"
              >
                <X size={20} />
              </button>
            </div>

            {streetGuide && (
              <div className="panel-subtle street-gt-card stack-xs" data-testid="mobile-street-gt-card">
                <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span className="section-eyebrow">
                    {table.hud.streetPokerName} · How to Think
                  </span>
                  <span className="chip-pill">{streetGuide.gameTheoryConcept}</span>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                  {streetGuide.howToThink}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  <strong style={{ color: 'var(--accent-gold)' }}>{streetGuide.probabilityBadge}:</strong>{' '}
                  {streetGuide.probabilityGuidance}
                </div>
                <div style={{ fontSize: 13, color: 'var(--accent-emerald)', lineHeight: 1.45 }}>
                  <strong>Action Lens:</strong> {streetGuide.actionLens}
                </div>
              </div>
            )}

            {lastDecisionNote && (
              <div className="guided-pause-note">{lastDecisionNote}</div>
            )}

            {(() => {
              const posInfo = describeSeatPosition(hero.positionLabel, table.players.length, table.street);
              const liveDraws =
                hero.visibleHoleCards && (table.board.length === 3 || table.board.length === 4)
                  ? analyzeDraws(hero.visibleHoleCards, table.board)
                  : null;
              const unseen = 52 - (2 + table.board.length);
              const drawOuts = liveDraws ? liveDraws.combinedDrawOuts.length : 0;
              const drawNextPct = liveDraws ? liveDraws.nextCardHitPct : 0;
              const bePct =
                legal && legal.callAmount > 0
                  ? calculateCallBreakEvenPct(legal.callAmount, table.pot)
                  : 0;
              return (
                <div className="stack-sm" data-testid="mobile-four-step-coach">
                  <div className="panel-subtle stack-xs">
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      1. Hand &amp; Draws
                    </div>
                    <strong style={{ fontSize: 16, color: 'var(--accent-gold)' }}>{table.hud.holdingHeadline}</strong>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{table.hud.holdingDetail}</div>
                    {drawOuts > 0 && (
                      <div style={{ fontSize: 13, color: 'var(--accent-emerald)' }}>
                        Draw: <strong>{drawOuts} outs</strong> (~{drawNextPct}% next card · Rule of 2: ~{drawOuts * 2}%)
                      </div>
                    )}
                  </div>
                  <div className="panel-subtle stack-xs">
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      2. Your Seat ({posInfo.shortCue})
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{posInfo.detail}</div>
                  </div>
                  <div className="panel-subtle stack-xs">
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      3. Price &amp; Action Guide
                    </div>
                    <div style={{ fontSize: 13 }}>{table.hud.costSummary}</div>
                    {legal && legal.callAmount > 0 ? (
                      <div style={{ fontSize: 13, color: 'var(--accent-gold)' }}>
                        Need <strong>{bePct}%</strong> win/hit rate to break even ({legal.callAmount} ÷{' '}
                        {table.pot + legal.callAmount}). Call if your hand + draws beat {bePct}%, Raise for value or semi-bluff, Fold weak misses.
                      </div>
                    ) : (
                      <div style={{ fontSize: 13, color: 'var(--accent-emerald)' }}>
                        Free to check! Bet for value with strong pairs+, or check to control the pot / see a free card.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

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
                      <strong>{hints.tier3Recommendation.headline}:</strong> {hints.tier3Recommendation.reasoning}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!table.isComplete && table.hud.isHeroTurn && (
              <button
                type="button"
                className="btn btn-primary touch-target"
                onClick={handleRequestHint}
                style={{ width: '100%' }}
              >
                <Sparkles size={16} />
                {hintTier === 0
                  ? 'Show Hint 1 (where to look)'
                  : hintTier < 3
                    ? `Show deeper explanation (${hintTier + 1}/3)`
                    : 'Full explanation shown'}
              </button>
            )}
            {onOpenStreetPlaybook && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setActiveSheet(null);
                  onOpenStreetPlaybook();
                }}
                data-testid="coach-open-street-playbook"
                style={{ width: '100%' }}
              >
                <BookOpen size={14} color="var(--accent-gold)" /> Read Full Street-by-Street Playbook →
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. ACTION HISTORY BOTTOM SHEET */}
      {activeSheet === 'history' && (
        <div
          className="bottom-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Hand Action History"
          onClick={() => setActiveSheet(null)}
        >
          <div className="bottom-sheet-card stack-md" onClick={(e) => e.stopPropagation()} data-testid="history-sheet">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>Action History (This Hand)</strong>
              <button
                type="button"
                className="btn btn-ghost touch-target"
                onClick={() => setActiveSheet(null)}
                aria-label="Close history"
              >
                <X size={20} />
              </button>
            </div>
            <div className="stack-sm" style={{ maxHeight: '50dvh', overflowY: 'auto' }}>
              {table.actions.length === 0 ? (
                <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  Blinds posted ({table.config.smallBlind}/{table.config.bigBlind}). No betting actions yet.
                </div>
              ) : (
                table.actions.map((a) => (
                  <div key={a.index} className="panel-subtle row-between" style={{ padding: '9px 12px', fontSize: 14 }}>
                    <span>
                      <span className="badge" style={{ fontSize: 10.5, marginRight: 7 }}>{a.street}</span>
                      <strong>{formatOpponentActionText(a)}</strong>
                    </span>
                    <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Pot {a.potAfter}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. TABLE SETUP & GUIDED SCENARIOS SHEET */}
      {activeSheet === 'setup' && (
        <div
          className="bottom-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Table Setup"
          onClick={() => setActiveSheet(null)}
        >
          <div className="bottom-sheet-card stack-md" onClick={(e) => e.stopPropagation()} data-testid="setup-sheet">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>Table & Lesson Hands</strong>
              <button
                type="button"
                className="btn btn-ghost touch-target"
                onClick={() => setActiveSheet(null)}
                aria-label="Close table setup"
              >
                <X size={20} />
              </button>
            </div>

            <div className="stack-sm">
              <strong style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Guided Lesson Hands</strong>
              {GUIDED_TABLE_SCENARIOS.map((sc, i) => (
                <button
                  key={sc.id}
                  type="button"
                  className={`btn touch-target ${table.meta?.scenarioId === sc.id ? 'btn-emerald' : ''}`}
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => handleStartGuidedScenario(sc.id)}
                  data-testid={`guided-scenario-${sc.id}`}
                >
                  <span>Lesson Hand {i + 1}: {sc.title}</span>
                  <span className="badge">{sc.seatCount}p</span>
                </button>
              ))}
            </div>

            <div className="stack-sm">
              <strong style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Cash Table Blinds (100 BB Stacks)</strong>
              <div className="row-wrap">
                {(['1/2', '2/5', '5/10'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={`btn touch-target ${setupBlinds === b ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setSetupBlinds(b);
                      handleStartIndependent(setupSeats, b);
                    }}
                  >
                    Blinds {b}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. OPTIONAL PRE-OUTCOME BELIEF CAPTURE SHEET (Duke Thinking in Bets!) */}
      {activeSheet === 'belief' && legal && (
        <div
          className="bottom-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Record pre-outcome estimate"
          onClick={() => setActiveSheet(null)}
        >
          <div className="bottom-sheet-card stack-md" onClick={(e) => e.stopPropagation()} data-testid="belief-sheet">
            <div className="row-between">
              <strong style={{ fontSize: 17 }}>Save Your View Before Acting</strong>
              <button
                type="button"
                className="btn btn-ghost touch-target"
                onClick={() => setActiveSheet(null)}
                aria-label="Close estimate sheet"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ fontSize: 14.5 }}>
              <strong>Out of 10 hands like this, how often do you think you win?</strong>
            </div>
            <div className="belief-ten-grid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn touch-target mono ${beliefOutOf10 === n ? 'btn-primary' : ''}`}
                  onClick={() => setBeliefOutOf10(n)}
                  data-testid={`belief-num-${n}`}
                >
                  {n}
                </button>
              ))}
            </div>

            <div className="stack-sm">
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Optional quick reason:</span>
              <div className="row-wrap" style={{ gap: 6 }}>
                {QUICK_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`btn btn-sm ${beliefReason === r ? 'btn-emerald' : ''}`}
                    onClick={() => setBeliefReason(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="mobile-action-pair">
              <button
                type="button"
                className="btn btn-danger touch-target-lg"
                onClick={() => handleSavePreOutcomeBelief('fold')}
              >
                Save & Fold
              </button>
              <button
                type="button"
                className="btn btn-emerald touch-target-lg"
                onClick={() => handleSavePreOutcomeBelief('call')}
                data-testid="belief-save-call-btn"
              >
                Save & Call {legal.callAmount}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
