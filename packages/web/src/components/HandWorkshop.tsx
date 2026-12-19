import React, { useMemo, useState } from 'react';
import {
  BEST_FIVE_EXERCISES,
  Card,
  HAND_WORKSHOP_ITEMS,
  HandWorkshopItem,
  RANKS,
  SUITS,
  TIEBREAKER_CASES,
  WORKSHOP_GROUPS,
  WorkshopGroupId,
  checkBestFiveSelection,
  evaluateBestFive,
  evaluateFiveCardHand,
  explainComparison,
  makeCard,
  parseCards,
} from '@poker-zero/poker-engine';
import { CheckCircle2, Layers, Scale, Sparkles, Swords } from 'lucide-react';
import { LessonProgressRow, api } from '../api';
import { Term } from './GlossaryTerm';
import { PlayingCard } from './PlayingCard';

interface HandWorkshopProps {
  initialSelection?: Record<string, unknown>;
  lessonProgress: LessonProgressRow[];
  fourColor: boolean;
  speakCards: boolean;
  onProgressSaved: (row: LessonProgressRow) => void;
  onStartGuidedRound: () => void;
}

type WorkshopTab = WorkshopGroupId | 'tiebreakers' | 'best_five';

export const HandWorkshop: React.FC<HandWorkshopProps> = ({
  initialSelection,
  lessonProgress,
  fourColor,
  speakCards,
  onProgressSaved,
  onStartGuidedRound,
}) => {
  const [activeTab, setActiveTab] = useState<WorkshopTab>((initialSelection?.tab as WorkshopTab) ?? 'basics');
  const [selectedItemId, setSelectedItemId] = useState<string>(() =>
    HAND_WORKSHOP_ITEMS.find(it => it.id === initialSelection?.item && it.group === activeTab)?.id ??
    HAND_WORKSHOP_ITEMS.find(it => it.group === activeTab)?.id ?? 'high_card');

  const completedSet = useMemo(
    () => new Set(lessonProgress.filter((l) => l.status === 'completed').map((l) => l.lessonId)),
    [lessonProgress],
  );

  const groupItems = useMemo(
    () => HAND_WORKSHOP_ITEMS.filter((it) => it.group === activeTab),
    [activeTab],
  );

  const activeItem: HandWorkshopItem =
    HAND_WORKSHOP_ITEMS.find((it) => it.id === selectedItemId) ?? HAND_WORKSHOP_ITEMS[0];

  const handleSelectGroup = (tab: WorkshopTab) => {
    setActiveTab(tab);
    if (tab !== 'tiebreakers' && tab !== 'best_five') {
      const first = HAND_WORKSHOP_ITEMS.find((it) => it.group === tab);
      if (first) setSelectedItemId(first.id);
    }
  };

  React.useEffect(() => {
    api.updateResume({
      hasStarted:true, section:'learn', routeKey:'hand_workshop',
      label: `Hands · ${groupItems.length ? activeItem.name : activeTab.replace('_',' ')}`,
      stateJson:{tab:activeTab,item:selectedItemId},
    }).catch(()=>{});
  }, [activeTab,selectedItemId]);

  return (
    <div className="stack-md" style={{ maxWidth: 1120, margin: '0 auto' }}>
      <div className="panel-subtle stack-sm">
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: 24 }}>Interactive Hand Workshop</h2>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Learn every poker combination in small groups — from High Card up to Royal Flush —
              then practice tie-breakers and Texas Hold’em’s “best five” rule.
            </div>
          </div>
          <button type="button" className="btn btn-emerald btn-sm" onClick={onStartGuidedRound}>
            Jump to Guided Table
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {WORKSHOP_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`btn btn-sm ${activeTab === g.id ? 'btn-primary' : ''}`}
              onClick={() => handleSelectGroup(g.id)}
              data-testid={`workshop-tab-${g.id}`}
            >
              {g.title}
            </button>
          ))}
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'tiebreakers' ? 'btn-primary' : ''}`}
            onClick={() => handleSelectGroup('tiebreakers')}
            data-testid="workshop-tab-tiebreakers"
          >
            <Scale size={14} /> Tie-Breakers & Kickers
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'best_five' ? 'btn-primary' : ''}`}
            onClick={() => handleSelectGroup('best_five')}
            data-testid="workshop-tab-best_five"
          >
            <Layers size={14} /> Best 5 of 7 Rule
          </button>
        </div>
      </div>

      {/* Group 3 Special Side-by-Side: Straight vs Flush + Ace Rules */}
      {activeTab === 'sequences_suits' && (
        <div className="panel stack-md" style={{ borderColor: 'rgba(235, 178, 68, 0.35)' }}>
          <h3 style={{ fontSize: 19 }}>
            Side by Side: Straight (Consecutive Ranks) vs. Flush (Matching Suits)
          </h3>
          <div className="grid-2">
            <div className="callout callout-blue stack-sm">
              <strong>Straight = 5 consecutive ranks (suits MAY mix!)</strong>
              <div className="card-row" style={{ gap: 6 }}>
                {parseCards(['5s', '6d', '7h', '8c', '9s']).map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
                ))}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Ace works <strong>low</strong> (A-2-3-4-5) OR <strong>high</strong> (10-J-Q-K-A),
                but <strong>cannot wrap</strong> (K-A-2-3-4 is NOT a straight!).
              </div>
            </div>
            <div className="callout callout-emerald stack-sm">
              <strong>Flush = 5 matching suits (ranks MAY have gaps!)</strong>
              <div className="card-row" style={{ gap: 6 }}>
                {parseCards(['Ah', 'Jh', '8h', '5h', '2h']).map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} highlighted />
                ))}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                All five cards must share the <strong>exact same suit</strong> (all hearts, or all
                spades). Five red cards split across hearts and diamonds is NOT a flush.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Combination Workshop Panel */}
      {activeTab !== 'tiebreakers' && activeTab !== 'best_five' && (
        <>
          <div className="row-wrap" style={{ gap: 8 }}>
            {groupItems.map((it) => {
              const done = completedSet.has(`workshop_${it.id}`);
              return (
                <button
                  key={it.id}
                  type="button"
                  className={`btn ${activeItem.id === it.id ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedItemId(it.id)}
                  data-testid={`workshop-item-${it.id}`}
                >
                  #{it.orderRank} {it.name} {done ? '✓' : ''}
                </button>
              );
            })}
          </div>

          <CombinationLab
            key={activeItem.id}
            item={activeItem}
            fourColor={fourColor}
            speakCards={speakCards}
            onComplete={() => {
              api
                .saveLessonProgress(`workshop_${activeItem.id}`, {
                  status: 'completed',
                  stepIndex: 6,
                  completedIndependently: true,
                })
                .then(onProgressSaved)
                .catch(() => {});
            }}
          />
        </>
      )}

      {/* Tie-Breakers & Kickers Lab */}
      {activeTab === 'tiebreakers' && <TieBreakersLab fourColor={fourColor} />}

      {/* Best Five of 7 Lab */}
      {activeTab === 'best_five' && (
        <BestFiveLab
          fourColor={fourColor}
          onCompleteAll={() => {
            api
              .saveLessonProgress('workshop_best_five', {
                status: 'completed',
                stepIndex: BEST_FIVE_EXERCISES.length,
                completedIndependently: true,
              })
              .then(onProgressSaved)
              .catch(() => {});
          }}
        />
      )}
    </div>
  );
};

const CombinationLab: React.FC<{
  item: HandWorkshopItem;
  fourColor: boolean;
  speakCards: boolean;
  onComplete: () => void;
}> = ({ item, fourColor, speakCards, onComplete }) => {
  const exampleCards = useMemo(() => parseCards(item.exampleCardIds), [item.exampleCardIds]);
  const exampleEval = useMemo(() => evaluateFiveCardHand(exampleCards), [exampleCards]);
  const nearMissCards = useMemo(() => parseCards(item.nearMissCardIds), [item.nearMissCardIds]);
  const nearMissEval = useMemo(() => evaluateFiveCardHand(nearMissCards), [nearMissCards]);

  // Build-one-yourself interactive state
  const [buildCards, setBuildCards] = useState<Card[]>(() => parseCards(item.buildStartCardIds));
  const [replacingSlot, setReplacingSlot] = useState<number | null>(null);
  const buildEval = useMemo(() => evaluateFiveCardHand(buildCards), [buildCards]);
  const buildSolved =
    buildEval.category === item.category && buildEval.isRoyalFlush === item.isRoyalFlush;

  // Comparison state
  const cmpA = useMemo(() => parseCards(item.comparisonHandAIds), [item.comparisonHandAIds]);
  const cmpB = useMemo(() => parseCards(item.comparisonHandBIds), [item.comparisonHandBIds]);
  const [cmpPick, setCmpPick] = useState<'a' | 'b' | null>(null);

  // Fresh check state
  const freshCards = useMemo(() => parseCards(item.freshCheckHandIds), [item.freshCheckHandIds]);
  const [freshPick, setFreshPick] = useState<'yes' | 'no' | null>(null);

  const usedIds = new Set(buildCards.map((c) => c.id));

  const replaceCardAt = (slot: number, newCard: Card) => {
    const next = [...buildCards];
    next[slot] = newCard;
    setBuildCards(next);
    setReplacingSlot(null);
    const ev = evaluateFiveCardHand(next);
    if (ev.category === item.category && ev.isRoyalFlush === item.isRoyalFlush) {
      api.recordAttempt({
        skillKey: 'hand_recognition',
        source: 'workshop',
        category: item.id,
        isCorrect: true,
        usedHint: false,
      });
    }
  };

  const handleCmp = (pick: 'a' | 'b') => {
    setCmpPick(pick);
    api.recordAttempt({
      skillKey: 'hand_comparison',
      source: 'workshop',
      category: item.id,
      isCorrect: pick === item.comparisonExpectedWinner,
      usedHint: false,
      mistakeTag: item.id === 'two_pair' ? 'two_pair_vs_high_pair' : undefined,
    });
  };

  const handleFresh = (pick: 'yes' | 'no') => {
    setFreshPick(pick);
    const expected = item.freshCheckIsTarget ? 'yes' : 'no';
    const isCorrect = pick === expected;
    api.recordAttempt({
      skillKey: 'hand_recognition',
      source: 'workshop',
      category: item.id,
      isCorrect,
      usedHint: false,
      mistakeTag: item.nearMissMistakeTag,
    });
    if (isCorrect) onComplete();
  };

  const makingSet = new Set(exampleEval.makingCardIds);

  return (
    <div className="panel stack-lg">
      {/* 1. Definition + 2. Real Example */}
      <div className="stack-sm">
        <div className="row-between">
          <h3 style={{ fontSize: 24 }}>
            #{item.orderRank} · {item.name}
          </h3>
          {item.isRoyalFlush && (
            <span className="badge badge-gold">Ace-high Straight Flush (Top of Chart)</span>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 16, color: 'var(--text-primary)' }}>
          {item.oneSentenceDefinition}
        </p>
      </div>

      <div className="grid-2">
        {/* Real 5-card example */}
        <div className="panel-subtle stack-sm">
          <div className="row-between">
            <strong>Real Example (making cards highlighted)</strong>
            <span className="badge badge-emerald">{exampleEval.shortDescription}</span>
          </div>
          <div className="card-row" style={{ gap: 7 }}>
            {exampleEval.cards.map((c) => (
              <PlayingCard
                key={c.id}
                card={c}
                size="sm"
                fourColor={fourColor}
                speakOnTap={speakCards}
                highlighted={makingSet.has(c.id)}
                dimmed={!makingSet.has(c.id)}
              />
            ))}
          </div>
        </div>

        {/* 3. Near Miss */}
        <div className="panel-subtle stack-sm" style={{ borderColor: 'rgba(229, 99, 83, 0.35)' }}>
          <div className="row-between">
            <strong>Near Miss: {item.nearMissTitle}</strong>
            <span className="badge badge-coral">Actually: {nearMissEval.label}</span>
          </div>
          <div className="card-row" style={{ gap: 7 }}>
            {nearMissCards.map((c) => (
              <PlayingCard
                key={c.id}
                card={c}
                size="sm"
                fourColor={fourColor}
                speakOnTap={speakCards}
              />
            ))}
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {item.nearMissExplanation}
          </p>
        </div>
      </div>

      {/* 4. Build one yourself */}
      <div className="callout callout-gold stack-md">
        <div className="row-between">
          <strong>Build a {item.name} Yourself</strong>
          <span className={`badge ${buildSolved ? 'badge-emerald' : 'badge-gold'}`}>
            Current: {buildEval.shortDescription}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
          {item.buildPrompt} Click any card below to swap it with another card from the deck.
        </p>

        <div className="card-row" style={{ gap: 10 }}>
          {buildCards.map((c, idx) => (
            <PlayingCard
              key={`${c.id}-${idx}`}
              card={c}
              size="md"
              fourColor={fourColor}
              selected={replacingSlot === idx}
              highlighted={buildSolved && buildEval.makingCardIds.includes(c.id)}
              badge={replacingSlot === idx ? 'REPLACING' : undefined}
              onClick={() => setReplacingSlot(replacingSlot === idx ? null : idx)}
            />
          ))}
        </div>

        {replacingSlot !== null && (
          <div className="panel-subtle stack-sm">
            <div className="row-between">
              <strong style={{ fontSize: 13.5 }}>
                Pick a replacement for card #{replacingSlot + 1}:
              </strong>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setReplacingSlot(null)}
              >
                Cancel
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SUITS.map((suit) => (
                <div key={suit} className="row-wrap" style={{ gap: 4 }}>
                  {RANKS.map((rank) => {
                    const card = makeCard(rank, suit);
                    const disabled = usedIds.has(card.id);
                    return (
                      <button
                        key={card.id}
                        type="button"
                        className="btn btn-sm mono"
                        disabled={disabled}
                        style={{ padding: '4px 7px', minWidth: 38, fontSize: 12 }}
                        onClick={() => replaceCardAt(replacingSlot, card)}
                      >
                        {rank === 14
                          ? 'A'
                          : rank === 13
                            ? 'K'
                            : rank === 12
                              ? 'Q'
                              : rank === 11
                                ? 'J'
                                : rank}
                        {suit === 'spades'
                          ? '♠'
                          : suit === 'hearts'
                            ? '♥'
                            : suit === 'diamonds'
                              ? '♦'
                              : '♣'}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {buildSolved && (
          <div className="row-wrap" style={{ color: '#6ee7b7', fontSize: 14.5 }}>
            <CheckCircle2 size={18} />
            <strong>Nailed it! You built {buildEval.shortDescription}.</strong>
          </div>
        )}
      </div>

      {/* 5. Comparison against a known combination & 6. Fresh Example Check */}
      <div className="grid-2">
        <div className="panel-subtle stack-sm">
          <div className="row-wrap">
            <Swords size={16} color="var(--accent-gold)" />
            <strong>Compare Against a Hand You Know</strong>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {item.comparisonPrompt}
          </p>
          <div className="stack-sm">
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>Hand A</div>
              <div className="card-row" style={{ gap: 5 }}>
                {cmpA.map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>Hand B</div>
              <div className="card-row" style={{ gap: 5 }}>
                {cmpB.map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" fourColor={fourColor} />
                ))}
              </div>
            </div>
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-sm ${cmpPick === 'a' ? 'btn-primary' : ''}`}
              onClick={() => handleCmp('a')}
            >
              Hand A wins
            </button>
            <button
              type="button"
              className={`btn btn-sm ${cmpPick === 'b' ? 'btn-primary' : ''}`}
              onClick={() => handleCmp('b')}
            >
              Hand B wins
            </button>
          </div>
          {cmpPick && (
            <div
              className={`callout ${
                cmpPick === item.comparisonExpectedWinner ? 'callout-emerald' : 'callout-coral'
              }`}
              style={{ fontSize: 13.5 }}
            >
              {item.comparisonExplanation}
            </div>
          )}
        </div>

        <div className="panel-subtle stack-sm">
          <div className="row-wrap">
            <Sparkles size={16} color="var(--accent-emerald)" />
            <strong>Fresh Pattern Check</strong>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Does this fresh five-card hand make a <strong>{item.name}</strong>?
          </p>
          <div className="card-row" style={{ gap: 6 }}>
            {freshCards.map((c) => (
              <PlayingCard key={c.id} card={c} size="sm" fourColor={fourColor} />
            ))}
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-sm ${freshPick === 'yes' ? 'btn-emerald' : ''}`}
              onClick={() => handleFresh('yes')}
            >
              Yes, it is {item.name}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${freshPick === 'no' ? 'btn-danger' : ''}`}
              onClick={() => handleFresh('no')}
            >
              No, different hand
            </button>
          </div>
          {freshPick && (
            <div
              className={`callout ${
                (freshPick === 'yes') === item.freshCheckIsTarget
                  ? 'callout-emerald'
                  : 'callout-coral'
              }`}
              style={{ fontSize: 13.5 }}
            >
              {item.freshCheckExplanation}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const TieBreakersLab: React.FC<{ fourColor: boolean }> = ({ fourColor }) => {
  const [idx, setIdx] = useState(0);
  const [pick, setPick] = useState<'a' | 'b' | 'tie' | null>(null);
  const tc = TIEBREAKER_CASES[idx];
  const cardsA = useMemo(() => parseCards(tc.handAIds), [tc.handAIds]);
  const cardsB = useMemo(() => parseCards(tc.handBIds), [tc.handBIds]);
  const evA = useMemo(() => evaluateFiveCardHand(cardsA), [cardsA]);
  const evB = useMemo(() => evaluateFiveCardHand(cardsB), [cardsB]);
  const explanation = useMemo(() => explainComparison(evA, evB, 'Hand A', 'Hand B'), [evA, evB]);

  const handlePick = (choice: 'a' | 'b' | 'tie') => {
    setPick(choice);
    api.recordAttempt({
      skillKey: 'hand_comparison',
      source: 'workshop',
      category: tc.id,
      isCorrect: choice === tc.expectedWinner,
      usedHint: false,
      mistakeTag: tc.mistakeTag,
    });
  };

  return (
    <div className="panel stack-lg">
      <div className="row-between">
        <div>
          <span className="badge badge-gold">
            Tie-Breaker Case {idx + 1} of {TIEBREAKER_CASES.length}
          </span>
          <h3 style={{ fontSize: 22, marginTop: 4 }}>{tc.title}</h3>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {TIEBREAKER_CASES.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={`btn btn-sm ${i === idx ? 'btn-primary' : ''}`}
              onClick={() => {
                setIdx(i);
                setPick(null);
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      {tc.introducesTerm && (
        <div className="callout callout-blue" style={{ fontSize: 14.5 }}>
          <strong>New Term:</strong> <Term word={tc.introducesTerm} /> — click the highlighted term
          anytime for its full definition!
        </div>
      )}

      <p style={{ margin: 0, fontSize: 15.5 }}>{tc.prompt}</p>

      <div className="grid-2">
        <div className="panel-subtle stack-sm">
          <div className="row-between">
            <strong>Hand A</strong>
            {pick && <span className="badge">{evA.shortDescription}</span>}
          </div>
          <div className="card-row" style={{ gap: 7 }}>
            {evA.cards.map((c) => (
              <PlayingCard
                key={c.id}
                card={c}
                size="sm"
                fourColor={fourColor}
                highlighted={pick !== null && evA.kickerCardIds.includes(c.id) && explanation.decidingFactor === 'kicker'}
                badge={pick !== null && evA.kickerCardIds[0] === c.id && explanation.decidingFactor === 'kicker' ? 'KICKER' : undefined}
              />
            ))}
          </div>
        </div>
        <div className="panel-subtle stack-sm">
          <div className="row-between">
            <strong>Hand B</strong>
            {pick && <span className="badge">{evB.shortDescription}</span>}
          </div>
          <div className="card-row" style={{ gap: 7 }}>
            {evB.cards.map((c) => (
              <PlayingCard
                key={c.id}
                card={c}
                size="sm"
                fourColor={fourColor}
                highlighted={pick !== null && evB.kickerCardIds.includes(c.id) && explanation.decidingFactor === 'kicker'}
                badge={pick !== null && evB.kickerCardIds[0] === c.id && explanation.decidingFactor === 'kicker' ? 'KICKER' : undefined}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="row-wrap">
        <button type="button" className={`btn ${pick === 'a' ? 'btn-primary' : ''}`} onClick={() => handlePick('a')}>
          Hand A wins
        </button>
        <button type="button" className={`btn ${pick === 'b' ? 'btn-primary' : ''}`} onClick={() => handlePick('b')}>
          Hand B wins
        </button>
        <button type="button" className={`btn ${pick === 'tie' ? 'btn-primary' : ''}`} onClick={() => handlePick('tie')}>
          Exact tie (Split pot{tc.potChips ? ` · ${tc.potChips / 2} each` : ''})
        </button>
      </div>

      {pick && (
        <div className={`callout ${pick === tc.expectedWinner ? 'callout-emerald' : 'callout-gold'} stack-sm`}>
          <strong>
            {pick === tc.expectedWinner ? 'Correct! ' : 'Not quite — '}
            {explanation.headline}
          </strong>
          <p style={{ margin: 0, fontSize: 14.5 }}>{tc.explanation}</p>
        </div>
      )}
    </div>
  );
};

const BestFiveLab: React.FC<{ fourColor: boolean; onCompleteAll: () => void }> = ({
  fourColor,
  onCompleteAll,
}) => {
  const [idx, setIdx] = useState(0);
  const ex = BEST_FIVE_EXERCISES[idx];
  const hole = useMemo(() => parseCards(ex.holeCardIds), [ex.holeCardIds]);
  const board = useMemo(() => parseCards(ex.boardCardIds), [ex.boardCardIds]);
  const all = useMemo(() => [...hole, ...board], [hole, board]);
  const bestRes = useMemo(() => evaluateBestFive(all), [all]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    ex.guidedSuggestion ? bestRes.best.cards.map((c) => c.id) : [],
  );
  const [result, setResult] = useState<ReturnType<typeof checkBestFiveSelection> | null>(null);

  const switchExercise = (newIdx: number) => {
    const nextEx = BEST_FIVE_EXERCISES[newIdx];
    const nextAll = [...parseCards(nextEx.holeCardIds), ...parseCards(nextEx.boardCardIds)];
    const nextBest = evaluateBestFive(nextAll).best;
    setIdx(newIdx);
    setSelectedIds(nextEx.guidedSuggestion ? nextBest.cards.map((c) => c.id) : []);
    setResult(null);
  };

  const toggle = (id: string) => {
    setResult(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev,
    );
  };

  const verify = () => {
    if (selectedIds.length !== 5) return;
    const chosen = all.filter((c) => selectedIds.includes(c.id));
    const check = checkBestFiveSelection(hole, board, chosen);
    setResult(check);
    api.recordAttempt({
      skillKey: 'best_five',
      source: 'workshop',
      category: ex.id,
      isCorrect: check.isBest,
      usedHint: ex.guidedSuggestion,
      mistakeTag: ex.holeCardsUsageType === 'none' ? 'best_five_playing_board' : 'best_five_selection',
    });
    if (check.isBest && idx === BEST_FIVE_EXERCISES.length - 1) {
      onCompleteAll();
    }
  };

  return (
    <div className="panel stack-lg">
      <div className="row-between">
        <div>
          <span className="badge badge-gold">
            Best-Five Exercise {idx + 1} of {BEST_FIVE_EXERCISES.length}
          </span>
          <h3 style={{ fontSize: 22, marginTop: 4 }}>{ex.title}</h3>
        </div>
        <div className="row-wrap" style={{ gap: 6 }}>
          {BEST_FIVE_EXERCISES.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={`btn btn-sm ${i === idx ? 'btn-primary' : ''}`}
              onClick={() => switchExercise(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 15 }}>{ex.prompt}</p>

      <div className="felt-table-outer">
        <div className="felt-table-inner" style={{ minHeight: 300 }}>
          <div className="board-center-zone">
            <span className="badge badge-gold">5 Shared Community Cards</span>
            <div className="card-row" style={{ justifyContent: 'center' }}>
              {board.map((c) => (
                <PlayingCard
                  key={c.id}
                  card={c}
                  size="md"
                  fourColor={fourColor}
                  selected={selectedIds.includes(c.id)}
                  badge={selectedIds.includes(c.id) ? 'IN 5' : undefined}
                  onClick={() => toggle(c.id)}
                />
              ))}
            </div>
          </div>

          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            <div className="seat-pod hero-pod">
              <div className="row-between">
                <strong>Your 2 Private Cards</strong>
                <span className="badge badge-emerald mono">{selectedIds.length} / 5 selected</span>
              </div>
              <div className="card-row">
                {hole.map((c) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    size="md"
                    fourColor={fourColor}
                    selected={selectedIds.includes(c.id)}
                    badge={selectedIds.includes(c.id) ? 'IN 5' : undefined}
                    onClick={() => toggle(c.id)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="row-between">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setSelectedIds(bestRes.best.cards.map((c) => c.id));
            setResult(null);
          }}
        >
          <Sparkles size={15} /> Highlight suggested 5
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={selectedIds.length !== 5}
          onClick={verify}
        >
          Check my 5-card hand
        </button>
      </div>

      {result && (
        <div className={`callout ${result.isBest ? 'callout-emerald' : 'callout-coral'} stack-sm`}>
          <strong>{result.feedback}</strong>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>{ex.explanation}</p>
        </div>
      )}
    </div>
  );
};
