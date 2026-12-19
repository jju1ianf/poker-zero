/**
 * In-depth 6-Module Subway Poker Study Guide:
 * Specifically addresses beginner gaps:
 * - Position & Turn Order (where you sit & why acting last is a massive edge)
 * - The 4-Step Decision Framework (Fold vs. Call vs. Raise)
 * - Outs, Drawing Probabilities & the Rule of 4 and 2
 * - Pot Odds, Call EV, Value Bet Sizing & Bluff Fold Equity
 * - Board Texture & Street-by-Street Planning
 */

export interface PokerStudyTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface PokerStudyCheck {
  prompt: string;
  options: { id: string; label: string }[];
  correctOptionId: string;
  explanation: string;
  mistakeTag: string;
}

export interface PokerStudyLesson {
  id: string;
  moduleId: string;
  title: string;
  readMinutes: number;
  summary: string;
  keyTakeaways: string[];
  sections: {
    heading: string;
    body: string;
    formula?: string;
  }[];
  table?: PokerStudyTable;
  tableInsight: string;
  visualType?: 'position_wheel' | 'decision_tree' | 'street_roadmap';
  quickCheck: PokerStudyCheck;
}

export interface PokerStudyModule {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  recommendedLabTab: 'draws' | 'call_ev' | 'bet_ev' | 'position_fcr';
  lessons: PokerStudyLesson[];
}

export const POKER_STUDY_MODULES: readonly PokerStudyModule[] = [
  {
    id: 'pmod_position',
    number: 1,
    title: 'Position & Turn Order (Where You Sit)',
    subtitle: 'Why acting LAST is poker’s biggest edge, how preflop and postflop order differ, and which hands to play from each seat.',
    recommendedLabTab: 'position_fcr',
    lessons: [
      {
        id: 'pl_pos_why',
        moduleId: 'pmod_position',
        title: 'Why Acting Last Changes Everything',
        readMinutes: 4,
        summary: 'In poker, information is money. The seat that acts last gets to see what everyone else did before risking a single chip.',
        keyTakeaways: [
          'The Dealer Button (BTN) is the BEST seat at the table — you act LAST on the Flop, Turn, and River.',
          'Under the Gun (UTG, left of Big Blind) is the hardest preflop seat — 5 players still act behind you.',
          'After the flop, start with the first player left of the button who can act. Skip folded and all-in players. A raise may bring the action back around.',
        ],
        visualType: 'position_wheel',
        sections: [
          {
            heading: 'Two Different Orders: Preflop vs. Postflop',
            body: 'Beginners often lose track because turn order shifts once the flop hits! Preflop, the Small Blind (SB) and Big Blind (BB) already posted forced bets, so action begins with the player immediately left of the Big Blind (UTG) and moves clockwise, ending with the Big Blind. Once the Flop arrives, forced blinds are over — action starts at the Small Blind and moves clockwise, ending on the Dealer Button (BTN) for the Flop, Turn, and River.',
          },
          {
            heading: 'The 4 Superpowers of Being “In Position” (Acting Last)',
            body: '1) Free Information: You see whether opponents check (usually weak/cautious) or bet before you decide. 2) Free Cards: When you have a draw and your opponent checks, you can check back to see the next card for 0 chips. 3) Pot Control: With a medium pair, you keep the pot small by checking back. 4) Cleaner Value & Bluffs: When everyone checks to you on the Button, a small bet often wins the pot immediately.',
          },
        ],
        table: {
          caption: '6-Player Table Seats (Weakest Position → Best Position)',
          headers: ['Seat', 'Preflop Turn', 'Postflop Turn', 'How Tight to Play'],
          rows: [
            ['UTG (Under the Gun)', '1st to act', '3rd', 'Very tight — top ~15% (strong pairs, AK/AQ/KQs)'],
            ['HJ (Hijack)', '2nd', '4th', 'Tight — top ~20%'],
            ['CO (Cutoff)', '3rd', '5th', 'Medium-wide — top ~28%'],
            ['BTN (Button)', '4th (great!)', 'LAST (Best!)', 'Widest — ~40–45% when folded to you'],
            ['SB (Small Blind)', '5th (already in 0.5 BB)', '1st (Worst postflop!)', 'Careful — you act FIRST on every postflop street'],
            ['BB (Big Blind)', 'LAST preflop', '2nd postflop', 'Defend vs. small raises because you already paid 1 BB'],
          ],
        },
        tableInsight:
          'At the Table: Ask yourself one question before every preflop call: “If I play this hand, will I act BEFORE or AFTER my opponent on the Flop?” Hands like K-J offsuit or 9-8 suited are easy folds UTG, yet profitable raises on the Button!',
        quickCheck: {
          prompt:
            'You are playing 6-handed. Everyone folds to you on the Button (BTN) with K♠ J♦, and only the Small Blind and Big Blind remain. Why can you play K-J profitably here even though you would fold it Under the Gun (UTG)?',
          options: [
            { id: 'btn_edge', label: 'Only 2 players remain to wake up with a big hand, AND you will act LAST on the Flop, Turn, and River.' },
            { id: 'cards_stronger', label: 'K-J actually makes stronger pairs on the Button.' },
            { id: 'forced_play', label: 'The Button is legally required to bet every hand.' },
          ],
          correctOptionId: 'btn_edge',
          explanation:
            'Two massive edges stack on the Button: far fewer players behind you can hold Aces/Kings preflop, AND you hold guaranteed last-to-act position on every postflop street.',
          mistakeTag: 'position_advantage_confusion',
        },
      },
      {
        id: 'pl_pos_blinds',
        moduleId: 'pmod_position',
        title: 'Heads-Up vs. 6-Player Turn Order',
        readMinutes: 3,
        summary: 'Why the Dealer Button acts FIRST preflop in a 2-player game, then flips to acting LAST after the flop.',
        keyTakeaways: [
          'In 2-player (Heads-Up) poker, the Dealer Button posts the Small Blind (1) and acts FIRST preflop.',
          'Once the Flop is dealt in Heads-Up, the Big Blind acts FIRST and the Dealer Button acts LAST.',
          'In 6-player games, the Button does NOT post a blind — SB and BB sit to the Button’s left.',
        ],
        sections: [
          {
            heading: 'Why Heads-Up Has That One Special Rule',
            body: 'With only 2 players, if the Button posted the Big Blind, they would act last preflop AND last postflop on every single hand. To keep the game fair, Heads-Up gives the Button the Small Blind (acting first preflop) and gives the non-Button the Big Blind (acting last preflop, first postflop).',
          },
        ],
        tableInsight:
          'At the Table: In a 6-player game, watch the white “D” dealer puck move clockwise one seat after every hand. Whenever the puck sits in front of you, lean in — this is your highest-profit seat of the orbit.',
        quickCheck: {
          prompt:
            'In a 2-player Heads-Up hand, you have the Dealer Button (SB). The Flop is dealt. Who acts first on the Flop?',
          options: [
            { id: 'bb_first', label: 'Your opponent (the Big Blind) acts first — you act LAST on the Flop, Turn, and River.' },
            { id: 'btn_first', label: 'You act first because you acted first preflop.' },
            { id: 'whoever_bet', label: 'Whoever bet last preflop must act first.' },
          ],
          correctOptionId: 'bb_first',
          explanation:
            'After the flop, action always begins with the first player left of the Dealer Button — which in Heads-Up is the Big Blind! You enjoy last-to-act position on every postflop street.',
          mistakeTag: 'heads_up_turn_order',
        },
      },
    ],
  },
  {
    id: 'pmod_decision_process',
    number: 2,
    title: 'How to Decide: Fold, Call, or Raise',
    subtitle: 'A repeatable 4-step thought process for every turn so you never guess blindly.',
    recommendedLabTab: 'position_fcr',
    lessons: [
      {
        id: 'pl_fcr_4step',
        moduleId: 'pmod_decision_process',
        title: 'The 4-Step Decision Framework',
        readMinutes: 5,
        summary: 'Replace guesswork with a calm 4-question checklist: Hand/Outs → Position → Price → Reason to Bet.',
        keyTakeaways: [
          'Every poker decision comes down to comparing your chance to win (equity) against the price offered (pot odds) — adjusted for position.',
          'FOLD when your hand + draw cannot beat the price and you have no realistic bluff.',
          'CALL with medium-strength “bluff-catchers” or draws getting the right pot odds.',
          'RAISE / BET for exactly ONE of two reasons: Value (worse hands call) or Bluff/Semi-Bluff (better hands fold).',
        ],
        visualType: 'decision_tree',
        sections: [
          {
            heading: 'Step 1: Categorize Your Hand (Made vs. Draw vs. Nothing)',
            body: 'Before touching any button, classify what you hold right now: (A) Strong Made Hand (Top pair strong kicker, Two Pair+), (B) Medium / Marginal Hand (Middle pair, weak top pair — wants a cheap showdown), (C) Drawing Hand (4 to a flush or straight — weak now, strong if it hits), or (D) Air (no pair, no draw).',
          },
          {
            heading: 'Step 2: Check Position & Opponent’s Story',
            body: 'Did an opponent bet big on a scary board, or check passively? Are you acting last (so a check guarantees a free card) or first? Never evaluate your cards in a vacuum — top pair facing a check is very different from top pair facing a massive river raise from a tight player.',
          },
          {
            heading: 'Step 3: Check the Price (Pot Odds)',
            body: 'Divide what it costs to call by the FINAL pot after you call: Call ÷ (Current Pot + Call). That gives your break-even win percentage. If your hand or draw beats that percentage, calling is profitable (+EV)!',
            formula: 'Required Win % = Call Cost ÷ (Pot Before Your Call + Call Cost)',
          },
          {
            heading: 'Step 4: Choose Fold, Call, or Raise With Purpose',
            body: 'Don’t raise “just to see where you’re at.” Raise for VALUE when worse hands can call you (e.g., Top Pair Top Kicker on a wet board). Raise as a SEMI-BLUFF when you have a strong draw (flush/straight) so you win either when they fold OR when you hit. CALL when raising would only make worse hands fold and better hands crush you. FOLD when your odds are worse than the price.',
          },
        ],
        table: {
          caption: 'Quick Action Guide · Fold vs. Call vs. Raise',
          headers: ['Your Spot', 'Best Default Action', 'Why'],
          rows: [
            ['Strong Hand (Two Pair+, Top Pair Good Kicker)', 'BET / RAISE (Value)', 'Build the pot while worse pairs & draws will pay you'],
            ['Medium Hand (2nd Pair / Weak Top Pair)', 'CHECK / CALL', 'Keep pot manageable; raising folds out bluffs & isolates stronger hands'],
            ['Strong Draw (9+ outs) vs. Small Bet', 'CALL (or Semi-Bluff Raise)', 'Your hit % easily beats the cheap pot-odds price'],
            ['Weak Draw (4-out gutshot) vs. Pot-Sized Bet', 'FOLD', 'Need 33% to call, but a gutshot only hits ~9% next card'],
            ['Missed Air on River vs. Tight Player’s Bet', 'FOLD', '0% showdown value; save chips for +EV spots'],
          ],
        },
        tableInsight:
          'At the Table: The #1 beginner leak is calling too often with weak hands because “it’s only 6 more chips,” and the #2 leak is raising medium pairs that turn into bluffs because only better hands call!',
        quickCheck: {
          prompt:
            'You hold Middle Pair (8♥ 7♥ on a K♠ 8♦ 3♣ board). Your opponent bets half-pot. What is usually the smartest reason to CALL rather than RAISE here?',
          options: [
            { id: 'call_medium', label: 'Raising makes their bluffs & worse hands fold while stronger Kings call — calling keeps their bluffs in and controls the pot.' },
            { id: 'raise_info', label: 'Always raise with any pair to find out if they have a King.' },
            { id: 'fold_always', label: 'Always fold anything weaker than Top Pair.' },
          ],
          correctOptionId: 'call_medium',
          explanation:
            'Middle pair is a classic medium-strength hand (“bluff-catcher”). Calling beats their bluffs and keeps the pot small, whereas raising bloats the pot against hands that dominate you (like K-Q or K-J).',
          mistakeTag: 'medium_hand_overplay',
        },
      },
    ],
  },
  {
    id: 'pmod_probabilities',
    number: 3,
    title: 'Outs, Hit Probabilities & Rule of 4 and 2',
    subtitle: 'Calculate the exact chance your draw completes on the next card or by the river — in 3 seconds at the table.',
    recommendedLabTab: 'draws',
    lessons: [
      {
        id: 'pl_outs_4_2',
        moduleId: 'pmod_probabilities',
        title: 'Counting Outs & The Rule of 4 and 2',
        readMinutes: 4,
        summary: 'Know how many unseen cards improve your hand, then multiply by 2 (one card left) or 4 (two cards left) for instant table math.',
        keyTakeaways: [
          'On the Flop, 5 cards are visible (2 yours + 3 board) → 47 unseen cards remain.',
          'On the Turn, 6 cards are visible (2 yours + 4 board) → 46 unseen cards remain.',
          'Rule of 2 (Turn → River, 1 card left): Hit % ≈ Outs × 2. Rule of 4 (Flop → River, 2 cards left): Hit % ≈ Outs × 4.',
        ],
        sections: [
          {
            heading: 'Exact Math vs. Fast Table Shortcut',
            body: 'If you have a Flush Draw on the Turn (4 hearts visible out of 13 in the deck), exactly 9 hearts remain among 46 unseen cards: 9 ÷ 46 = 19.6%. Using the Rule of 2: 9 × 2 = 18% — close enough to make fast, accurate decisions under pressure! On the Flop with TWO cards left (if going all-in), 9 × 4 = 36% (exact probability: 35.0%).',
            formula: 'Exact Next-Card Hit % = Outs ÷ Unseen Cards (47 on Flop · 46 on Turn)',
          },
          {
            heading: 'Watch Out for “Dirty Outs”',
            body: 'An out only counts if it actually WINS the hand! If completing your straight also puts 3 or 4 cards of the same suit on the board (completing your opponent’s flush), or pairs the board (giving them a full house), discount those 1–2 “dirty” outs.',
          },
        ],
        table: {
          caption: 'Essential Texas Hold’em Drawing Odds Cheat Sheet',
          headers: ['Draw Type', 'Outs', 'Next Card (Turn→River)', 'By River (Flop→River)', 'Rule of 2 / 4'],
          rows: [
            ['Flush + Open-Ended Straight (Combo)', '15', '32.6%', '54.1%', '30% / 60%*'],
            ['Flush Draw (4 of a suit)', '9', '19.6%', '35.0%', '18% / 36%'],
            ['Open-Ended Straight Draw (e.g. 7-8-9-T)', '8', '17.4%', '31.5%', '16% / 32%'],
            ['Two Overcards (e.g. A-K on 9-6-2)', '6', '13.0%', '24.1%', '12% / 24%'],
            ['Gutshot / Inside Straight (e.g. 6-7-_-9-T)', '4', '8.7%', '16.5%', '8% / 16%'],
            ['Two Pair → Full House', '4', '8.7%', '16.5%', '8% / 16%'],
            ['Pocket Pair → Set (Three of a Kind)', '2', '4.3%', '8.4%', '4% / 8%'],
          ],
        },
        tableInsight:
          'At the Table: Careful! Only use the Rule of 4 (Flop → River) when facing an ALL-IN (no more bets). If your opponent can bet again on the Turn, compare the Flop bet against your ONE-CARD odds (Rule of 2) plus any implied extra chips you’ll win when you hit!',
        quickCheck: {
          prompt:
            'On the Turn (4 board cards out), you hold 9♠ 8♠ on a J♦ 7♣ 2♥ K♣ board (an Open-Ended Straight Draw — any 6 or Ten completes your straight). Roughly what is your chance to hit on the River?',
          options: [
            { id: '17_4', label: 'About 17.4% (8 outs ÷ 46 unseen cards; Rule of 2 gives ~16%)' },
            { id: '32', label: 'About 32% (multiply by 4 on the Turn)' },
            { id: '9', label: 'About 9% (only 4 outs)' },
          ],
          correctOptionId: '17_4',
          explanation:
            'Four 6s + four Tens = 8 outs. On the Turn, only ONE card remains among 46 unseen cards: 8 ÷ 46 = 17.4% (Rule of 2: 8 × 2 = 16%).',
          mistakeTag: 'draw_outs_counting_error',
        },
      },
    ],
  },
  {
    id: 'pmod_ev_sizing',
    number: 4,
    title: 'Pot Odds, Call EV & Bet-Sizing EV',
    subtitle: 'Price every call and every bet like a trader: break-even thresholds, value sizing, and bluff fold equity.',
    recommendedLabTab: 'call_ev',
    lessons: [
      {
        id: 'pl_call_ev_sizing',
        moduleId: 'pmod_ev_sizing',
        title: 'Call EV & Bluff Break-Even Fold Equity',
        readMinutes: 5,
        summary: 'Two twin formulas govern nearly all poker pricing: what equity you need to CALL, and how many folds you need to BLUFF.',
        keyTakeaways: [
          'Call Break-Even Equity = Call ÷ (Pot Before Call + Call). Half-pot bet needs 25%; Pot-sized bet needs 33.3%.',
          'Bluff Break-Even Fold % = Bet ÷ (Pot Before Bet + Bet). Half-pot bluff needs 33.3% folds; Pot-sized bluff needs 50% folds.',
          'Value Bet Sizing balances two forces: bigger bets win more when called, while smaller bets get called by more marginal hands.',
        ],
        sections: [
          {
            heading: 'Formula 1: Pricing a Call (Expected Value)',
            body: 'Suppose the pot is 60 and your opponent bets 30 (half-pot). There are now 90 chips in the middle, and calling costs 30 to compete for a 120-chip final pot. Break-even equity = 30 ÷ 120 = 25%. Calling EV = (Win% × 90) − (Lose% × 30). Any win rate above 25% makes calling +EV!',
            formula: 'Call EV = (Win% × Pot Before Call) − (Lose% × Call Cost)',
          },
          {
            heading: 'Formula 2: Pricing a Bluff (Fold Equity)',
            body: 'When you bluff on the river with zero showdown value, you risk your bet B to win the existing pot P. Your bluff breaks even when opponents fold B ÷ (P + B) of the time. Notice why smaller bluffs are cheaper: a 33% pot bluff only needs folds 25% of the time, while a full pot bluff needs folds 50% of the time!',
            formula: 'Bluff Break-Even Fold % = Your Bet ÷ (Pot Before Bet + Your Bet)',
          },
        ],
        table: {
          caption: 'Trader’s Pricing Table · Common Bet Sizes',
          headers: ['Bet Size (% of Pot)', 'Opponent Needs (Call BE%)', 'Bettor Needs (Pure Bluff Fold%)'],
          rows: [
            ['25% Pot (e.g. 25 into 100)', '16.7%', '20.0%'],
            ['33% Pot (e.g. 33 into 100)', '20.0%', '25.0%'],
            ['50% Pot (e.g. 50 into 100)', '25.0%', '33.3%'],
            ['67% Pot (e.g. 67 into 100)', '28.6%', '40.0%'],
            ['100% Pot (e.g. 100 into 100)', '33.3%', '50.0%'],
          ],
        },
        tableInsight:
          'At the Table: This mirrors binary option pricing! Calling a half-pot bet is buying a $1 payout for $0.25 (break-even 25%). Making a half-pot bluff is risking $0.50 to win $1.00 (break-even 33.3% folds).',
        quickCheck: {
          prompt:
            'The pot on the river is 100 chips. You have a missed draw (0% chance at showdown) and consider a pure bluff of 50 chips (half-pot). How often must your opponent fold for this bluff to break even?',
          options: [
            { id: '33_3', label: '33.3% of the time (50 ÷ 150)' },
            { id: '50', label: '50.0% of the time (50 ÷ 100)' },
            { id: '25', label: '25.0% of the time (50 ÷ 200)' },
          ],
          correctOptionId: '33_3',
          explanation:
            'You risk 50 to win 100: break-even fold frequency = 50 ÷ (100 + 50) = 50 ÷ 150 = 33.3%. If they fold more than 1 in 3 times, the bluff is +EV!',
          mistakeTag: 'bluff_fold_equity_error',
        },
      },
    ],
  },
  {
    id: 'pmod_street_flow',
    number: 5,
    title: 'How to Think on Each Street (Game Theory)',
    subtitle: 'Exact mental model for Preflop → Flop → Turn → River, and when to switch between position, outs, and bluff-catch probabilities.',
    recommendedLabTab: 'position_fcr',
    lessons: [
      {
        id: 'pl_street_game_theory',
        moduleId: 'pmod_street_flow',
        title: 'Street-by-Street Game Theory & When Probabilities Matter',
        readMinutes: 5,
        summary: 'A beginner mistake is trying to do the same math on every street. Good poker shifts gears from Preflop (Position & Tier) → Flop (Buckets & Texture) → Turn (Polarization & Exact 1-Card Odds) → River (Pure Value vs. Bluff-Catching).',
        keyTakeaways: [
          'Preflop: Do NOT count draw outs — think Starting Hand Tier + Seat Position + Initiative (raising beats limping).',
          'Flop (47 unseen): Bucket your hand (Strong Made / Medium / Draw / Miss) and read Dry vs. Wet board texture; use Rule of 2/4 only when drawing.',
          'Turn (46 unseen): Ranges polarize (big value OR semi-bluffs). Exact 1-card probabilities (Outs ÷ 46) vs. Pot Odds peak here.',
          'River (0 cards to come): Zero draws exist! Probabilities switch from "will I hit?" to "what % of their betting range do I beat vs. my Pot Odds?"',
        ],
        visualType: 'street_roadmap',
        sections: [
          {
            heading: 'Why Game Theory Changes Across the Four Streets',
            body: 'Early in a hand (Preflop & Flop), there are many cards left to come and wide ranges of possible holdings, so Position, Initiative (who raised last), and Board Texture dominate. Late in a hand (Turn & River), the pot is large relative to stacks and uncertainty collapses — game theory shifts sharply toward Polarization (betting your strongest hands + bluffs while checking medium hands) and exact Pot Odds pricing.',
          },
          {
            heading: 'When Should You Think About Probabilities?',
            body: 'Think of poker probabilities in three distinct modes rather than one formula: (1) Preflop: rough starting-hand equity & domination (don’t calculate outs yet). (2) Flop & Turn with a draw: card-counting probabilities (Outs ÷ 47 or Outs ÷ 46) vs. Pot Odds. (3) River (or made hand facing a bet): range probabilities — estimating how many bluffs vs. value hands are in your opponent’s bet and comparing against Call ÷ (Pot + Call).',
            formula: 'Flop/Turn Draw → Hit % (Outs ÷ Unseen) vs Pot Odds  |  River Call → Beat-Range % vs Pot Odds',
          },
        ],
        table: {
          caption: 'Master Street-by-Street Thinking & Probability Map',
          headers: ['Street', 'Core Question', 'Game Theory Idea', 'Probabilities to Use'],
          rows: [
            ['Preflop', 'Is my 2-card tier strong enough for my seat?', 'Position & Initiative (Raise > Limp)', 'Hand tier & # players left (skip outs math)'],
            ['Flop (3 cards)', 'Strong Made, Medium, Draw, or Miss? Dry or Wet?', 'Value/Protection vs. Pot Control', '47 unseen · Rule of 2 (next) / Rule of 4 (all-in)'],
            ['Turn (4th card)', 'Is my hand strong enough to play a big pot?', 'Polarization (Big Value + Semi-Bluffs)', '46 unseen · Exact Outs ÷ 46 vs. Pot Odds'],
            ['River (5th card)', 'Can worse call my bet, or do I beat enough bluffs?', 'Pure Value vs. Pure Bluff / Bluff-Catching', '0 outs! Beat-Range % vs. Call ÷ Final Pot'],
          ],
        },
        tableInsight:
          'At the Table: As a trader, notice the exact parallel — Preflop/Flop is thesis formation and sizing your position; Turn is pricing a catalyst with known odds; River is settlement pricing where no new information arrives and only counterparty range vs. price matters.',
        quickCheck: {
          prompt:
            'You reach the River (all 5 shared cards are out) holding Second Pair, and your opponent bets half-pot (you need 25% to break even). Which probability should you be thinking about right now?',
          options: [
            { id: 'river_range', label: 'Range probability: whether my pair beats at least 25% of the hands they would bet here (their bluffs + worse bets) — there are 0 outs left.' },
            { id: 'river_outs', label: 'Rule of 2: count how many cards in the deck could give me Trips or Two Pair.' },
            { id: 'river_preflop', label: 'Preflop starting-hand strength of my two hole cards.' },
          ],
          correctOptionId: 'river_range',
          explanation:
            'On the River, zero cards remain to be dealt — outs are finished! Probabilities now mean comparing the share of their betting range you beat (bluffs + worse value) against your 25% pot-odds break-even price.',
          mistakeTag: 'river_probability_shift_error',
        },
      },
    ],
  },
];

export function getAllPokerStudyLessons(): PokerStudyLesson[] {
  return POKER_STUDY_MODULES.flatMap((m) => m.lessons);
}
