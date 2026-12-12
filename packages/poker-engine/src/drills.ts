import { Card, parseCards, rankCapitalized, rankDisplay } from './cards.js';
import { calculatePotOdds } from './coach.js';
import {
  HAND_CATEGORY_LABELS,
  HandCategory,
  compareHands,
  evaluateBestFive,
  evaluateFiveCardHand,
  explainComparison,
} from './evaluator.js';
import { createRng, shuffleDeck } from './prng.js';
import { createHand, applyAction, getLegalActions } from './table.js';

export type DrillCategory =
  | 'hand_recognition'
  | 'which_wins'
  | 'best_five'
  | 'whose_turn'
  | 'legal_actions'
  | 'bet_sizes'
  | 'pot_odds'
  | 'common_decisions';

export interface DrillCategoryMeta {
  id: DrillCategory;
  title: string;
  skillKey: string;
  description: string;
  estimatedMinutes: number;
}

export const DRILL_CATEGORIES: readonly DrillCategoryMeta[] = [
  {
    id: 'hand_recognition',
    title: 'Hand Recognition',
    skillKey: 'hand_recognition',
    description: 'Name the exact five-card poker hand (including tricky near-misses like same-color mixed suits).',
    estimatedMinutes: 4,
  },
  {
    id: 'which_wins',
    title: 'Which Hand Wins?',
    skillKey: 'hand_comparison',
    description: 'Compare two five-card hands, including tie-breakers, kickers, and split pots.',
    estimatedMinutes: 5,
  },
  {
    id: 'best_five',
    title: 'Select the Best Five',
    skillKey: 'best_five',
    description: 'Pick your strongest 5 cards from 2 private + 5 shared cards (accepts equivalent ties).',
    estimatedMinutes: 5,
  },
  {
    id: 'whose_turn',
    title: 'Whose Turn Is It?',
    skillKey: 'table_flow',
    description: 'Master preflop and postflop action order for both 2-player heads-up and 6-player tables.',
    estimatedMinutes: 3,
  },
  {
    id: 'legal_actions',
    title: 'Legal Actions',
    skillKey: 'betting_rules',
    description: 'Spot valid checks, calls, minimum raises, big blind option, and short all-in rules.',
    estimatedMinutes: 4,
  },
  {
    id: 'bet_sizes',
    title: 'Reading Bet Sizes',
    skillKey: 'betting_rules',
    description: 'Read how many chips it costs to call, what the new pot becomes, and the minimum legal raise.',
    estimatedMinutes: 4,
  },
  {
    id: 'pot_odds',
    title: 'Pot Odds & Outs',
    skillKey: 'poker_math',
    description: 'Compute break-even equity with visible chips and compare against drawing outs.',
    estimatedMinutes: 5,
  },
  {
    id: 'common_decisions',
    title: 'Common Table Decisions',
    skillKey: 'strategic_decisions',
    description: 'Apply hand reading, position, and pot odds to realistic table spots (with assumptions explained).',
    estimatedMinutes: 5,
  },
];

export interface DrillOption {
  id: string;
  label: string;
}

export interface DrillQuestion {
  id: string;
  category: DrillCategory;
  skillKey: string;
  questionType: 'multiple_choice' | 'best_five_picker';
  prompt: string;
  hint: string;
  /** Optional display cards */
  cards?: Card[];
  /** Optional comparison second hand */
  cardsB?: Card[];
  /** For best_five_picker */
  holeCards?: Card[];
  boardCards?: Card[];
  /** Optional pot/chip context badge */
  contextBadges?: { label: string; value: string }[];
  options?: DrillOption[];
  correctOptionId?: string;
  /** Some strategic spots accept multiple reasonable options */
  acceptableOptionIds?: string[];
  explanation: string;
  /** Distinguishes definite rules answers from assumption-dependent strategy */
  isObjectiveRule: boolean;
  /** Specific mistake pattern tag recorded when missed */
  mistakeTag: string;
  /** Human-readable focus tag for targeted weakness drills */
  focusTag?: string;
}

/** Generate a fresh, rules-engine-validated drill question */
export function generateDrillQuestion(
  category: DrillCategory,
  seed: string,
  focusTag?: string,
): DrillQuestion {
  const rng = createRng(seed);

  switch (category) {
    case 'hand_recognition': {
      // Targeted mistake drills or balanced mix including tricky near-misses
      const templates: Array<{
        cards: string[];
        hint: string;
        mistakeTag: string;
        focus: string;
      }> = [
        // Same-color mixed suits (NOT a flush!)
        {
          cards: ['Ah', 'Qh', '9h', '5d', '2d'],
          hint: 'Look carefully at the suit SHAPES — are hearts and diamonds the same suit?',
          mistakeTag: 'flush_same_color_mixed_suits',
          focus: 'flush_same_color_mixed_suits',
        },
        {
          cards: ['Ks', 'Js', '8c', '4s', '2c'],
          hint: 'Spades and clubs are both black, but check whether all five share ONE single suit.',
          mistakeTag: 'flush_same_color_mixed_suits',
          focus: 'flush_same_color_mixed_suits',
        },
        // True flush with gaps
        {
          cards: ['Kd', 'Td', '7d', '4d', '2d'],
          hint: 'Check the suit symbol on all five cards — gaps in rank do not stop a flush.',
          mistakeTag: 'missed_flush',
          focus: 'flush_same_color_mixed_suits',
        },
        // Ace-low straight
        {
          cards: ['As', '2h', '3d', '4c', '5s'],
          hint: 'Remember: Ace can act as 1 at the bottom of a 5-card sequence!',
          mistakeTag: 'ace_low_straight',
          focus: 'ace_wrap_straight',
        },
        // Wrap-around K-A-2-3-4 (NOT a straight!)
        {
          cards: ['Kh', 'As', '2d', '3c', '4h'],
          hint: 'Does a straight wrap around from King through Ace to Two?',
          mistakeTag: 'ace_wrap_straight',
          focus: 'ace_wrap_straight',
        },
        // Two pair
        {
          cards: ['Qs', 'Qd', '7c', '7h', 'As'],
          hint: 'Count how many separate matching pairs you see.',
          mistakeTag: 'two_pair_recognition',
          focus: 'general',
        },
        // Three of a kind
        {
          cards: ['8s', '8d', '8c', 'Kh', '3s'],
          hint: 'Count how many eights appear, and check if the other two cards pair.',
          mistakeTag: 'trips_vs_full_house',
          focus: 'general',
        },
        // Full house
        {
          cards: ['6s', '6h', '6d', 'Jc', 'Js'],
          hint: 'Look for three of one rank AND a pair of another rank.',
          mistakeTag: 'full_house_recognition',
          focus: 'general',
        },
        // Four of a kind
        {
          cards: ['9s', '9h', '9d', '9c', '4d'],
          hint: 'Count how many Nines appear.',
          mistakeTag: 'quads_recognition',
          focus: 'general',
        },
        // Straight flush
        {
          cards: ['6h', '7h', '8h', '9h', 'Th'],
          hint: 'Check BOTH rank order AND suit matching!',
          mistakeTag: 'straight_flush_recognition',
          focus: 'general',
        },
        // Royal flush
        {
          cards: ['Tc', 'Jc', 'Qc', 'Kc', 'Ac'],
          hint: 'Consecutive 10-J-Q-K-A AND all the same suit — what is the special name?',
          mistakeTag: 'royal_flush_recognition',
          focus: 'general',
        },
        // One pair
        {
          cards: ['Ts', 'Td', 'Ah', '6c', '2d'],
          hint: 'Look for two matching ranks.',
          mistakeTag: 'one_pair_recognition',
          focus: 'general',
        },
      ];

      const filtered =
        focusTag && templates.some((t) => t.focus === focusTag)
          ? templates.filter((t) => t.focus === focusTag)
          : templates;
      const picked = rng.pick(filtered);
      const cards = parseCards(picked.cards);
      const ev = evaluateFiveCardHand(cards);
      const correctId = ev.isRoyalFlush ? 'royal_flush' : ev.category;

      // Build 4 plausible choices including the exact answer
      const allChoices: Array<{ id: string; label: string }> = [
        { id: 'high_card', label: 'High Card' },
        { id: 'one_pair', label: 'One Pair' },
        { id: 'two_pair', label: 'Two Pair' },
        { id: 'three_of_a_kind', label: 'Three of a Kind' },
        { id: 'straight', label: 'Straight' },
        { id: 'flush', label: 'Flush' },
        { id: 'full_house', label: 'Full House' },
        { id: 'four_of_a_kind', label: 'Four of a Kind' },
        { id: 'straight_flush', label: 'Straight Flush' },
        { id: 'royal_flush', label: 'Royal Flush' },
      ];
      const distractors = allChoices.filter((c) => c.id !== correctId);
      const chosenDistractors: Array<{ id: string; label: string }> = [];
      // Always include Flush as distractor for same-color trap, Straight for wrap trap
      if (picked.mistakeTag === 'flush_same_color_mixed_suits') {
        chosenDistractors.push({ id: 'flush', label: 'Flush' });
      } else if (picked.mistakeTag === 'ace_wrap_straight') {
        chosenDistractors.push({ id: 'straight', label: 'Straight' });
      }
      while (chosenDistractors.length < 3) {
        const cand = rng.pick(distractors);
        if (!chosenDistractors.some((d) => d.id === cand.id)) {
          chosenDistractors.push(cand);
        }
      }
      const correctChoice = allChoices.find((c) => c.id === correctId)!;
      const options = [correctChoice, ...chosenDistractors].sort((a, b) =>
        a.label.localeCompare(b.label),
      );

      let extraNote = '';
      if (picked.mistakeTag === 'flush_same_color_mixed_suits' && ev.category !== 'flush') {
        extraNote = ' Remember: five cards of the same COLOR split across two suits is NOT a flush.';
      } else if (picked.mistakeTag === 'ace_wrap_straight' && ev.category !== 'straight') {
        extraNote = ' Remember: K-A-2-3-4 does NOT wrap around into a straight.';
      }

      return {
        id: `drill-rec-${seed}`,
        category,
        skillKey: 'hand_recognition',
        questionType: 'multiple_choice',
        prompt: 'What is the exact five-card poker hand shown below?',
        hint: picked.hint,
        cards,
        options,
        correctOptionId: correctId,
        explanation: `This hand is ${ev.label}: ${ev.shortDescription}.${extraNote}`,
        isObjectiveRule: true,
        mistakeTag: picked.mistakeTag,
        focusTag,
      };
    }

    case 'which_wins': {
      const matchups: Array<{
        a: string[];
        b: string[];
        hint: string;
        mistakeTag: string;
      }> = [
        {
          a: ['4s', '4d', '2c', '2h', '7s'],
          b: ['As', 'Ah', 'Kd', 'Qc', 'Js'],
          hint: 'Count how many pairs each hand has before looking at the card ranks.',
          mistakeTag: 'two_pair_vs_high_pair',
        },
        {
          a: ['Ks', 'Kd', '8c', '8h', 'Qs'],
          b: ['Kh', 'Kc', '8d', '8s', 'Ad'],
          hint: 'Both hands have Kings and Eights — compare the fifth card (the kicker)!',
          mistakeTag: 'kicker_tiebreak',
        },
        {
          a: ['Qs', 'Qh', '5d', '5c', 'As'],
          b: ['Ks', 'Kd', '3c', '3h', '2s'],
          hint: 'For Two Pair vs Two Pair, compare the HIGHER pair first.',
          mistakeTag: 'two_pair_comparison',
        },
        {
          a: ['As', 'Kd', 'Qc', 'Jh', 'Ts'],
          b: ['Ac', 'Kh', 'Qd', 'Js', 'Tc'],
          hint: 'Compare the ranks of both hands. Do suits break ties in Texas Hold’em?',
          mistakeTag: 'suit_tiebreak_myth',
        },
        {
          a: ['As', '2d', '3h', '4c', '5s'],
          b: ['Kh', 'Kd', 'Kc', 'Qs', '9h'],
          hint: 'Check if Hand A forms a 5-card sequence with Ace playing low.',
          mistakeTag: 'ace_low_straight',
        },
        {
          a: ['9h', '7h', '5h', '3h', '2h'],
          b: ['As', 'Kd', 'Qc', 'Jh', 'Ts'],
          hint: 'Compare Flush vs Straight on the hand-ranking order.',
          mistakeTag: 'flush_vs_straight',
        },
        {
          a: ['7s', '7h', '7d', '2c', '2s'],
          b: ['6s', '6h', '6d', 'Ac', 'As'],
          hint: 'In a Full House, compare the three-of-a-kind part first!',
          mistakeTag: 'full_house_tiebreak',
        },
        {
          a: ['Js', 'Jd', 'Ac', '6h', '3s'],
          b: ['Jh', 'Jc', 'Kd', 'Qs', '9h'],
          hint: 'Both hands hold a Pair of Jacks. Look at the highest unpaired card (kicker).',
          mistakeTag: 'kicker_tiebreak',
        },
      ];

      const filtered =
        focusTag && matchups.some((m) => m.mistakeTag === focusTag)
          ? matchups.filter((m) => m.mistakeTag === focusTag)
          : matchups;
      const m = rng.pick(filtered);
      const swap = rng.next() > 0.5;
      const cardsA = parseCards(swap ? m.b : m.a);
      const cardsB = parseCards(swap ? m.a : m.b);
      const evA = evaluateFiveCardHand(cardsA);
      const evB = evaluateFiveCardHand(cardsB);
      const cmp = explainComparison(evA, evB, 'Hand A', 'Hand B');

      return {
        id: `drill-win-${seed}`,
        category,
        skillKey: 'hand_comparison',
        questionType: 'multiple_choice',
        prompt: 'Which five-card hand wins the pot?',
        hint: m.hint,
        cards: cardsA,
        cardsB,
        options: [
          { id: 'a', label: 'Hand A wins' },
          { id: 'b', label: 'Hand B wins' },
          { id: 'tie', label: 'Exact tie (Split pot)' },
        ],
        correctOptionId: cmp.winner,
        explanation: `${cmp.headline}. ${cmp.detail}`,
        isObjectiveRule: true,
        mistakeTag: m.mistakeTag,
        focusTag,
      };
    }

    case 'best_five': {
      const deck = shuffleDeck(`best5-${seed}`);
      let holeCards: [Card, Card] = [deck[0], deck[1]];
      let boardCards: Card[] = [deck[2], deck[3], deck[4], deck[5], deck[6]];

      // If targeting playing-the-board, construct a board-play spot
      if (focusTag === 'best_five_playing_board') {
        holeCards = parseCards(['2c', '4d']) as [Card, Card];
        boardCards = parseCards(['9s', 'Ts', 'Jd', 'Qc', 'Kh']);
      }

      const bestRes = evaluateBestFive([...holeCards, ...boardCards]);
      const holeIds = new Set(holeCards.map((c) => c.id));
      const usedHole = bestRes.best.cards.filter((c) => holeIds.has(c.id)).length;

      return {
        id: `drill-bf-${seed}`,
        category,
        skillKey: 'best_five',
        questionType: 'best_five_picker',
        prompt:
          'Click 5 cards (from your 2 private cards + 5 shared community cards) to build your strongest possible poker hand.',
        hint: `Look for ${bestRes.best.label} (${usedHole === 0 ? 'all 5 cards are on the board!' : `uses ${usedHole} private card${usedHole === 1 ? '' : 's'}`}).`,
        holeCards,
        boardCards,
        explanation: `Your best five-card hand is ${bestRes.best.shortDescription} (${bestRes.best.cards.map((c) => `${rankDisplay(c.rank)}${c.suit[0].toUpperCase()}`).join(' ')}).`,
        isObjectiveRule: true,
        mistakeTag: usedHole === 0 ? 'best_five_playing_board' : 'best_five_selection',
        focusTag,
      };
    }

    case 'whose_turn': {
      const spots = [
        {
          prompt:
            'Heads-Up (2 players): You have the Dealer Button (and posted the Small Blind of 1). Opponent is Big Blind (2). Cards were just dealt (preflop). Who acts FIRST?',
          badges: [
            { label: 'Table', value: '2 Players (Heads-Up)' },
            { label: 'Street', value: 'Preflop' },
            { label: 'Your Seat', value: 'Dealer Button / SB' },
          ],
          options: [
            { id: 'hero', label: 'You (Dealer Button / Small Blind)' },
            { id: 'opp', label: 'Opponent (Big Blind)' },
          ],
          correct: 'hero',
          hint: 'In heads-up poker, the Dealer Button is ALSO the Small Blind and speaks first before the flop.',
          explanation:
            'In 2-player heads-up, the Button/Small Blind acts FIRST preflop (with the option to fold, call to 2, or raise), and acts LAST after the flop.',
          tag: 'heads_up_turn_order',
        },
        {
          prompt:
            'Heads-Up (2 players): You are on the Dealer Button (SB). Preflop betting finished and the 3-card Flop just landed. Who acts FIRST on the flop?',
          badges: [
            { label: 'Table', value: '2 Players (Heads-Up)' },
            { label: 'Street', value: 'Flop' },
            { label: 'Your Seat', value: 'Dealer Button / SB' },
          ],
          options: [
            { id: 'opp', label: 'Opponent (Big Blind)' },
            { id: 'hero', label: 'You (Dealer Button / Small Blind)' },
          ],
          correct: 'opp',
          hint: 'After the flop, the Dealer Button ALWAYS gets to act last!',
          explanation:
            'Postflop (flop, turn, river), action always starts left of the Dealer Button. In heads-up, that means the Big Blind acts first and the Button acts last.',
          tag: 'heads_up_turn_order',
        },
        {
          prompt:
            '6-Player Table: Seat 1 is Button, Seat 2 is Small Blind, Seat 3 is Big Blind, Seat 4 is Under the Gun (UTG). Preflop cards were just dealt. Who acts FIRST?',
          badges: [
            { label: 'Table', value: '6 Players' },
            { label: 'Street', value: 'Preflop' },
          ],
          options: [
            { id: 'utg', label: 'Seat 4 — Under the Gun (left of Big Blind)' },
            { id: 'sb', label: 'Seat 2 — Small Blind' },
            { id: 'btn', label: 'Seat 1 — Dealer Button' },
          ],
          correct: 'utg',
          hint: 'Before the flop with 3+ players, action starts immediately left of the Big Blind.',
          explanation:
            'On a 6-player table, the blinds already posted forced bets, so Under the Gun (Seat 4, immediately left of BB) acts first preflop.',
          tag: 'six_max_turn_order',
        },
        {
          prompt:
            '6-Player Table: Small Blind folded preflop. Remaining players on the Flop are Button (Seat 1), Big Blind (Seat 3), and Cutoff (Seat 6). Who acts FIRST on the flop?',
          badges: [
            { label: 'Table', value: '6 Players' },
            { label: 'Street', value: 'Flop' },
          ],
          options: [
            { id: 'bb', label: 'Seat 3 — Big Blind (first active player left of Button)' },
            { id: 'co', label: 'Seat 6 — Cutoff' },
            { id: 'btn', label: 'Seat 1 — Button' },
          ],
          correct: 'bb',
          hint: 'Move clockwise starting left of the Dealer Button until you hit a player still in the hand.',
          explanation:
            'Since the Small Blind (Seat 2) folded, the first active seat clockwise from the Button (Seat 1) is the Big Blind (Seat 3).',
          tag: 'six_max_turn_order',
        },
      ];
      const s = rng.pick(spots);
      return {
        id: `drill-turn-${seed}`,
        category,
        skillKey: 'table_flow',
        questionType: 'multiple_choice',
        prompt: s.prompt,
        hint: s.hint,
        contextBadges: s.badges,
        options: s.options,
        correctOptionId: s.correct,
        explanation: s.explanation,
        isObjectiveRule: true,
        mistakeTag: s.tag,
        focusTag,
      };
    }

    case 'legal_actions': {
      // Build real engine states so legal actions are verified directly by getLegalActions!
      const variant = rng.nextInt(3);
      if (variant === 0) {
        // Big blind option
        let st = createHand({
          handId: `legal-${seed}`,
          seed,
          config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
          buttonSeat: 0,
          players: [
            { seat: 0, id: 'p0', name: 'Opponent', isHuman: false, stack: 200 },
            { seat: 1, id: 'p1', name: 'You', isHuman: true, stack: 200 },
          ],
        });
        st = applyAction(st, { type: 'call' });
        const legal = getLegalActions(st)!;
        return {
          id: `drill-legal-${seed}`,
          category,
          skillKey: 'betting_rules',
          questionType: 'multiple_choice',
          prompt:
            'Preflop (Blinds 1/2): You are the Big Blind (already posted 2). Your opponent simply calls to 2. What are your legal choices?',
          hint: 'Because nobody raised above your Big Blind, it costs 0 more chips to stay in — and you STILL get your Big Blind option!',
          contextBadges: [
            { label: 'Your Blind Posted', value: '2' },
            { label: 'Current Bet', value: '2' },
            { label: 'Cost to Stay In', value: `${legal.toCall}` },
          ],
          options: [
            {
              id: 'check_raise',
              label: `Check (0 chips) OR Raise to at least ${legal.minRaiseTo}`,
            },
            { id: 'only_check', label: 'You can only Check — action automatically moves to the flop' },
            { id: 'must_call', label: 'You must Call 2 more chips to see the flop' },
          ],
          correctOptionId: 'check_raise',
          explanation: `This is the Big Blind’s option! Because you already have 2 chips in matching the current bet, you may Check for 0 chips OR Raise to at least ${legal.minRaiseTo}.`,
          isObjectiveRule: true,
          mistakeTag: 'bb_option_rule',
          focusTag,
        };
      }
      if (variant === 1) {
        // Minimum raise rule
        let st = createHand({
          handId: `legal-${seed}`,
          seed,
          config: { smallBlind: 1, bigBlind: 2, seatCount: 2 },
          buttonSeat: 0,
          players: [
            { seat: 0, id: 'p0', name: 'Opponent', isHuman: false, stack: 200 },
            { seat: 1, id: 'p1', name: 'You', isHuman: true, stack: 200 },
          ],
        });
        st = applyAction(st, { type: 'raise', amount: 8 });
        const legal = getLegalActions(st)!;
        return {
          id: `drill-legal-${seed}`,
          category,
          skillKey: 'betting_rules',
          questionType: 'multiple_choice',
          prompt:
            'Preflop (Blinds 1/2): Opponent raises from 2 to 8 (a raise increase of +6). You have 198 chips behind. What is the MINIMUM total bet you can re-raise to?',
          hint: 'A legal minimum raise must add at least the size of the previous raise (+6) on top of the current bet (8).',
          contextBadges: [
            { label: 'Blinds', value: '1 / 2' },
            { label: 'Opponent Raised To', value: '8 (+6)' },
          ],
          options: [
            { id: 'min14', label: `${legal.minRaiseTo} (8 + 6 = 14)` },
            { id: 'min10', label: '10 (8 + 2 big blind)' },
            { id: 'min16', label: '16 (double the 8)' },
          ],
          correctOptionId: 'min14',
          explanation: `The previous raise increased the bet by 6 (from 2 to 8), so the minimum re-raise adds at least 6 more: 8 + 6 = ${legal.minRaiseTo}.`,
          isObjectiveRule: true,
          mistakeTag: 'min_raise_math',
          focusTag,
        };
      }
      // Short all-in non-reopening rule (3 players)
      let st = createHand({
        handId: `legal-${seed}`,
        seed,
        config: { smallBlind: 1, bigBlind: 2, seatCount: 3 },
        buttonSeat: 0,
        players: [
          { seat: 0, id: 'p0', name: 'You', isHuman: true, stack: 200 },
          { seat: 1, id: 'p1', name: 'Short Stack', isHuman: false, stack: 13 },
          { seat: 2, id: 'p2', name: 'Big Blind', isHuman: false, stack: 200 },
        ],
      });
      // Preflop: BTN (You) raises to 10 (+8 raise). SB goes all-in for 13 total (only +3 more, less than +8!). BB calls 13. Back to You!
      st = applyAction(st, { type: 'raise', amount: 10 });
      st = applyAction(st, { type: 'raise', amount: 13 });
      st = applyAction(st, { type: 'call' });
      const legal = getLegalActions(st)!;
      return {
        id: `drill-legal-${seed}`,
        category,
        skillKey: 'betting_rules',
        questionType: 'multiple_choice',
        prompt:
          'You raised to 10 (a +8 raise). A short-stacked player shoved all-in for 13 total (only +3 more — less than a full raise), and the Big Blind called 13. Action is back on you. Can you re-raise again?',
        hint: 'When a short all-in is smaller than a full minimum raise, does it reopen raising for players who already acted?',
        contextBadges: [
          { label: 'Your Prior Bet', value: '10' },
          { label: 'Short All-In', value: '13 (+3)' },
          { label: 'Call Cost', value: `${legal.callAmount}` },
        ],
        options: [
          {
            id: 'call_fold_only',
            label: 'No — you may only Call 3 more or Fold (raising is closed)',
          },
          { id: 'can_reraise', label: 'Yes — you can re-raise to 21 or go all-in' },
        ],
        correctOptionId: legal.canRaise ? 'can_reraise' : 'call_fold_only',
        explanation:
          'Because the short all-in (+3) was smaller than the previous full raise (+8), it does NOT reopen raising for players who already acted at 10. You can only Call 3 or Fold.',
        isObjectiveRule: true,
        mistakeTag: 'short_all_in_rules',
        focusTag,
      };
    }

    case 'bet_sizes': {
      const potBefore = rng.pick([20, 30, 40, 50, 60]);
      const alreadyIn = rng.pick([0, 4, 6]);
      const oppBet = alreadyIn + rng.pick([10, 15, 20, 25]);
      const toCall = oppBet - alreadyIn;
      const potNow = potBefore + oppBet + alreadyIn;
      const minRaiseTo = oppBet + (oppBet - alreadyIn);

      return {
        id: `drill-bet-${seed}`,
        category,
        skillKey: 'betting_rules',
        questionType: 'multiple_choice',
        prompt:
          alreadyIn === 0
            ? `The pot was ${potBefore}. Your opponent bets ${oppBet} on the flop. How many chips must you add to call, and what is the minimum legal raise-to total?`
            : `The pot before this street was ${potBefore}. You bet ${alreadyIn}, and your opponent raises to ${oppBet} (+${toCall}). How many EXTRA chips must you add to call, and what is the minimum legal re-raise total?`,
        hint: `Extra chips to call = opponent's total bet (${oppBet}) minus what you already put in on this street (${alreadyIn}).`,
        contextBadges: [
          { label: 'Your Bet This Street', value: `${alreadyIn}` },
          { label: 'Opponent Total Bet', value: `${oppBet}` },
          { label: 'Pot Right Now', value: `${potNow}` },
        ],
        options: [
          { id: 'correct', label: `Call ${toCall} more · Min raise to ${minRaiseTo}` },
          { id: 'wrong1', label: `Call ${oppBet + alreadyIn} more · Min raise to ${oppBet + 2}` },
          { id: 'wrong2', label: `Call ${toCall} more · Min raise to ${oppBet + 2}` },
        ],
        correctOptionId: 'correct',
        explanation: `You need ${oppBet} − ${alreadyIn} = ${toCall} extra chips to call. Because the last bet/raise increment was ${toCall}, a minimum raise adds at least ${toCall} more on top of ${oppBet}, making ${minRaiseTo}.`,
        isObjectiveRule: true,
        mistakeTag: 'bet_size_reading',
        focusTag,
      };
    }

    case 'pot_odds': {
      const combos = [
        { potBefore: 60, bet: 20 }, // 20 / 100 = 20%
        { potBefore: 40, bet: 20 }, // 20 / 80 = 25%
        { potBefore: 60, bet: 60 }, // 60 / 180 = 33.3%
        { potBefore: 90, bet: 30 }, // 30 / 150 = 20%
        { potBefore: 50, bet: 25 }, // 25 / 100 = 25%
        { potBefore: 80, bet: 20 }, // 20 / 120 = 16.7%
      ];
      const pick = rng.pick(combos);
      const math = calculatePotOdds(pick.potBefore, pick.bet);
      const wrongNaive = Math.round((pick.bet / math.potAfterBet) * 1000) / 10; // forgot to add own call!
      const wrongLow = Math.max(5, Math.round((math.requiredEquityPct - 8) * 10) / 10);

      const options = [
        { id: 'exact', label: `${math.requiredEquityPct}% (${math.callCost} ÷ ${math.finalPot})` },
        { id: 'naive', label: `${wrongNaive}% (${math.callCost} ÷ ${math.potAfterBet})` },
        { id: 'low', label: `${wrongLow}%` },
      ].sort((a, b) => a.label.localeCompare(b.label));

      return {
        id: `drill-odds-${seed}`,
        category,
        skillKey: 'poker_math',
        questionType: 'multiple_choice',
        prompt: `On the river, the pot was ${pick.potBefore} chips and your opponent bets ${pick.bet}. There are now ${math.potAfterBet} chips in the middle. With no rake or further betting, what minimum win rate (equity) do you need to break even on a call?`,
        hint: `Remember: Final Pot = ${math.potAfterBet} + your ${math.callCost}-chip call = ${math.finalPot}. Then divide ${math.callCost} ÷ ${math.finalPot}.`,
        contextBadges: [
          { label: 'Pot Before Bet', value: `${pick.potBefore}` },
          { label: 'Opponent Bet', value: `${pick.bet}` },
          { label: 'In Middle Now', value: `${math.potAfterBet}` },
        ],
        options,
        correctOptionId: 'exact',
        explanation: math.explanation,
        isObjectiveRule: true,
        mistakeTag: 'pot_odds_denominator',
        focusTag,
      };
    }

    case 'common_decisions': {
      const spots = [
        {
          prompt:
            'River: Board is K♠ 9♦ 4♣ 2♥ 7♠. You hold K♥ Q♥ (Top Pair, Queen kicker). Pot is 60, opponent bets 20 (you need 20% equity to call). Opponent is a loose player who bets many medium Kings and missed draws. What is the best baseline decision?',
          cards: parseCards(['Kh', 'Qh']),
          boardCards: parseCards(['Ks', '9d', '4c', '2h', '7s']),
          badges: [
            { label: 'Pot Before Bet', value: '60' },
            { label: 'Bet Facing You', value: '20' },
            { label: 'Break-Even Need', value: '20%' },
          ],
          options: [
            { id: 'call', label: 'Call 20 (great pot odds with strong top pair)' },
            { id: 'fold', label: 'Fold (they might have Ace-King or Two Pair)' },
            { id: 'raise', label: 'Raise all-in as a bluff' },
          ],
          correct: 'call',
          acceptable: ['call'],
          hint: 'Compare your strong Top Pair (K-Q) against the tiny 20% equity needed against a loose opponent.',
          explanation:
            'Strategic judgment: Calling 20 only requires winning 20% of the time. Against a loose opponent who bets worse Kings (K-J, K-T) and bluffs, K-Q wins far more than 20%. (Assumption: if your opponent literally ONLY ever bets Two Pair or better, folding could be considered — always check your assumptions!)',
          tag: 'river_pot_odds_call',
        },
        {
          prompt:
            'Turn: Board is J♥ 8♥ 3♣ 2♦. You hold A♥ 5♥ (Ace-high + 9-out Nut Flush Draw, ~19.6% to hit on river). Pot was 30, and a tight opponent shoves 90 chips into the pot (calling 90 to win a final pot of 210 requires 42.9% equity). What makes the most sense?',
          cards: parseCards(['Ah', '5h']),
          boardCards: parseCards(['Jh', '8h', '3c', '2d']),
          badges: [
            { label: 'Your Outs', value: '9 hearts (~19.6%)' },
            { label: 'Price Needed', value: '42.9%' },
          ],
          options: [
            { id: 'fold', label: 'Fold — 19.6% draw equity is far below the 42.9% price' },
            { id: 'call', label: 'Call — never fold the Ace-high flush draw' },
          ],
          correct: 'fold',
          acceptable: ['fold'],
          hint: 'Compare your ~19.6% chance to complete the flush against the 42.9% pot-odds requirement.',
          explanation:
            'Strategic judgment: Even a Nut Flush Draw is not an automatic call when the price is huge! Needing 42.9% with only ~19.6% drawing equity (and no further chips left to win if all-in) makes folding clear against a tight range.',
          tag: 'overpaying_for_draws',
        },
        {
          prompt:
            'Flop: Board is Q♦ 6♦ 3♣. You hold K♦ T♦ on the Dealer Button (Flush Draw + two overcard/backdoor equity). Opponent checks to you in a 16-chip pot. Which line makes sense?',
          cards: parseCards(['Kd', 'Td']),
          boardCards: parseCards(['Qd', '6d', '3c']),
          badges: [
            { label: 'Position', value: 'Button (Last to act)' },
            { label: 'Pot', value: '16' },
          ],
          options: [
            { id: 'bet', label: 'Bet 8–10 as a semi-bluff (win now OR hit flush/pair)' },
            { id: 'check', label: 'Check back to take a guaranteed free turn card' },
            { id: 'fold', label: 'Fold right away' },
          ],
          correct: 'bet',
          acceptable: ['bet', 'check'],
          hint: 'Notice that BOTH betting as a semi-bluff and checking for a free card have clear advantages!',
          explanation:
            'Strategic judgment: More than one action makes sense here! Betting 8–10 semi-bluffs profitably when your opponent folds missed hands, while checking guarantees a free card to realize your 9 flush outs without getting check-raised. Only folding (when checking is free!) is clearly a mistake.',
          tag: 'flop_semi_bluff_spot',
        },
      ];
      const s = rng.pick(spots);
      return {
        id: `drill-dec-${seed}`,
        category,
        skillKey: 'strategic_decisions',
        questionType: 'multiple_choice',
        prompt: s.prompt,
        hint: s.hint,
        cards: s.cards,
        boardCards: s.boardCards,
        contextBadges: s.badges,
        options: s.options,
        correctOptionId: s.correct,
        acceptableOptionIds: s.acceptable,
        explanation: s.explanation,
        isObjectiveRule: false,
        mistakeTag: s.tag,
        focusTag,
      };
    }
  }
}

export interface MistakePatternSummary {
  tag: string;
  skillKey: string;
  recommendedDrillCategory: DrillCategory;
  focusTag: string;
  totalAttempts: number;
  correctCount: number;
  missedCount: number;
  message: string;
}

const MISTAKE_DESCRIPTIONS: Record<
  string,
  { drillCategory: DrillCategory; skillKey: string; describe: (correct: number, total: number, missed: number) => string }
> = {
  pair_suit_confusion: {
    drillCategory: 'hand_recognition',
    skillKey: 'card_reading',
    describe: (c, t, m) =>
      `You got ${c} of ${t} pair checks right (${m} missed where two cards shared a suit instead of a rank). Remember: a pair always means matching ranks.`,
  },
  low_pair_vs_ace_high: {
    drillCategory: 'which_wins',
    skillKey: 'hand_comparison',
    describe: (c, t, m) =>
      `You got ${c} of ${t} pair vs. high-card comparisons right (${m} missed). Even the lowest pair beats any Ace-high hand with no pair.`,
  },
  flush_same_color_mixed_suits: {
    drillCategory: 'hand_recognition',
    skillKey: 'hand_recognition',
    describe: (c, t, m) =>
      `You got ${c} of ${t} flush-check examples right, and ${m} miss${m === 1 ? '' : 'es'} involved five cards of the same color split across two different suits (like hearts and diamonds).`,
  },
  ace_wrap_straight: {
    drillCategory: 'hand_recognition',
    skillKey: 'hand_recognition',
    describe: (c, t, m) =>
      `You got ${c} of ${t} Ace-straight questions right (${m} missed). Remember: Ace works low (A-2-3-4-5) or high (10-J-Q-K-A), never wrapping K-A-2-3-4.`,
  },
  two_pair_vs_high_pair: {
    drillCategory: 'which_wins',
    skillKey: 'hand_comparison',
    describe: (c, t, m) =>
      `You missed ${m} of ${t} Two Pair vs One Pair comparisons — remember that ANY Two Pair beats ANY One Pair, even a pair of Aces.`,
  },
  kicker_tiebreak: {
    drillCategory: 'which_wins',
    skillKey: 'hand_comparison',
    describe: (c, t, m) =>
      `You got ${c} of ${t} kicker tie-breaker questions right (${m} missed). When pairs match, compare the unpaired side cards (kickers) from highest to lowest.`,
  },
  suit_tiebreak_myth: {
    drillCategory: 'which_wins',
    skillKey: 'hand_comparison',
    describe: (c, t, m) =>
      `You missed ${m} of ${t} split-pot questions. Suits never break ties in Texas Hold’em — identical hand ranks split the pot evenly.`,
  },
  best_five_playing_board: {
    drillCategory: 'best_five',
    skillKey: 'best_five',
    describe: (c, t, m) =>
      `You missed ${m} of ${t} "playing the board" best-five puzzles. You are allowed to use 0, 1, or 2 of your private cards!`,
  },
  pot_odds_denominator: {
    drillCategory: 'pot_odds',
    skillKey: 'poker_math',
    describe: (c, t, m) =>
      `You got ${c} of ${t} pot-odds checks right (${m} missed). Always add YOUR OWN call to the pot before dividing (call ÷ final pot).`,
  },
  short_all_in_rules: {
    drillCategory: 'legal_actions',
    skillKey: 'betting_rules',
    describe: (c, t, m) =>
      `You missed ${m} of ${t} short all-in rule checks. A short all-in smaller than a full raise does not reopen raising for players who already acted.`,
  },
  heads_up_turn_order: {
    drillCategory: 'whose_turn',
    skillKey: 'table_flow',
    describe: (c, t, m) =>
      `You got ${c} of ${t} heads-up action-order checks right (${m} missed). In 2-player games, the Button/SB acts first preflop and last postflop.`,
  },
};

export function summarizeMistakePatterns(
  attempts: readonly {
    mistakeTag: string | null;
    skillKey: string;
    isCorrect: boolean;
  }[],
): MistakePatternSummary[] {
  const grouped = new Map<string, { skillKey: string; total: number; correct: number; missed: number }>();
  for (const a of attempts) {
    if (!a.mistakeTag) continue;
    const entry = grouped.get(a.mistakeTag) ?? {
      skillKey: a.skillKey,
      total: 0,
      correct: 0,
      missed: 0,
    };
    entry.total += 1;
    if (a.isCorrect) entry.correct += 1;
    else entry.missed += 1;
    grouped.set(a.mistakeTag, entry);
  }

  const summaries: MistakePatternSummary[] = [];
  for (const [tag, stats] of grouped.entries()) {
    if (stats.missed === 0) continue;
    const meta = MISTAKE_DESCRIPTIONS[tag];
    const message = meta
      ? meta.describe(stats.correct, stats.total, stats.missed)
      : `You got ${stats.correct} of ${stats.total} attempts right on "${tag.replace(/_/g, ' ')}" (${stats.missed} missed).`;
    summaries.push({
      tag,
      skillKey: meta?.skillKey ?? stats.skillKey,
      recommendedDrillCategory: meta?.drillCategory ?? 'hand_recognition',
      focusTag: tag,
      totalAttempts: stats.total,
      correctCount: stats.correct,
      missedCount: stats.missed,
      message,
    });
  }

  return summaries.sort((a, b) => b.missedCount - a.missedCount);
}
