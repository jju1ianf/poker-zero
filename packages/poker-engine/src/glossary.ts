export interface GlossaryEntry {
  term: string;
  aliases?: string[];
  shortDefinition: string;
  example: string;
  category: 'cards' | 'hands' | 'table' | 'betting' | 'strategy' | 'live';
}

export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    term: 'rank',
    shortDefinition: 'The number or letter on a playing card (2 through 10, Jack, Queen, King, Ace).',
    example: 'On the 8♥, the rank is 8.',
    category: 'cards',
  },
  {
    term: 'suit',
    shortDefinition: 'One of the four card symbols: spades (♠), hearts (♥), diamonds (♦), and clubs (♣). All four suits are equal in Texas Hold’em.',
    example: 'On the 8♥, the suit is hearts.',
    category: 'cards',
  },
  {
    term: 'pair',
    aliases: ['one pair'],
    shortDefinition: 'Two cards that share the exact same rank (suits do not need to match).',
    example: '8♥ and 8♣ make a pair of eights.',
    category: 'hands',
  },
  {
    term: 'hand',
    shortDefinition: 'Has two meanings in poker: (1) the cards you hold or the 5-card combination you build; (2) one complete round from deal to awarding chips.',
    example: '“I have a strong hand” (your cards) vs “Let’s play another hand” (one round).',
    category: 'hands',
  },
  {
    term: 'community cards',
    aliases: ['shared cards', 'board'],
    shortDefinition: 'Up to five face-up cards dealt in the center of the table that every player shares to build their best five-card hand.',
    example: 'You combine your 2 private cards with the 5 community cards (7 total) and pick the best 5.',
    category: 'table',
  },
  {
    term: 'hole cards',
    aliases: ['private cards'],
    shortDefinition: 'The two face-down private cards dealt to you at the start of every round. Only you can see them.',
    example: 'Keep your hole cards hidden while making decisions.',
    category: 'table',
  },
  {
    term: 'kicker',
    shortDefinition: 'An unpaired side card used to break a tie when two players make the same main hand (such as the same pair or two pair).',
    example: 'Both players have a pair of Kings; the player with an Ace kicker beats the player with a Jack kicker.',
    category: 'hands',
  },
  {
    term: 'split pot',
    aliases: ['chop'],
    shortDefinition: 'When two or more players make the exact same best five-card hand value, they divide the pot evenly.',
    example: 'Both players play the same Ace-high straight on the board, so each gets half the pot.',
    category: 'hands',
  },
  {
    term: 'playing the board',
    shortDefinition: 'Using all five community cards and neither of your two private cards as your best five-card hand.',
    example: 'If the five shared cards are already a Flush higher than either of your private cards, you play the board.',
    category: 'hands',
  },
  {
    term: 'dealer button',
    aliases: ['button', 'btn'],
    shortDefinition: 'A round disk that moves one seat clockwise after each hand to show the nominal dealer and set the order of blinds and betting.',
    example: 'Acting on the dealer button is valuable because you act last after the flop.',
    category: 'table',
  },
  {
    term: 'blind',
    aliases: ['blinds'],
    shortDefinition: 'A forced starter bet posted by two players before any cards are dealt so there is always a pot worth playing for.',
    example: 'At a $1/$2 table, the small blind posts $1 and the big blind posts $2.',
    category: 'table',
  },
  {
    term: 'small blind',
    aliases: ['sb'],
    shortDefinition: 'The smaller forced bet, usually half the big blind. In 3–6 player games, posted by the seat left of the button; in heads-up (2 players), posted by the button.',
    example: 'In a 1/2 game, the small blind puts in 1 chip before cards are dealt.',
    category: 'table',
  },
  {
    term: 'big blind',
    aliases: ['bb'],
    shortDefinition: 'The larger forced bet that sets the minimum bet size for the table. The big blind acts last preflop and gets an option to check or raise if nobody raised.',
    example: 'In a 1/2 game, the big blind posts 2 chips.',
    category: 'table',
  },
  {
    term: 'stack',
    shortDefinition: 'The total number of chips a player currently has in front of them at the table.',
    example: 'A standard cash-game starting stack is 100 big blinds (200 chips in a 1/2 game).',
    category: 'table',
  },
  {
    term: 'pot',
    shortDefinition: 'All the chips bet by players in the center of the table during the current round, awarded to the winner(s).',
    example: 'If both players put in 20 chips, the pot is 40 chips.',
    category: 'table',
  },
  {
    term: 'preflop',
    shortDefinition: 'The first betting round, after everyone gets 2 private cards and before any shared cards are dealt.',
    example: 'Preflop is where you decide whether your two starting cards are worth playing.',
    category: 'table',
  },
  {
    term: 'flop',
    shortDefinition: 'The first three shared community cards dealt face up in the middle, followed by the second betting round.',
    example: 'After preflop betting finishes, the dealer turns over the 3-card flop.',
    category: 'table',
  },
  {
    term: 'turn',
    shortDefinition: 'The fourth shared community card dealt face up, followed by the third betting round.',
    example: 'With four shared cards on the turn, you can evaluate your best 5 of 6 cards.',
    category: 'table',
  },
  {
    term: 'river',
    shortDefinition: 'The fifth and final shared community card dealt face up, followed by the final betting round.',
    example: 'No more cards come after the river — if players still remain, they go to showdown.',
    category: 'table',
  },
  {
    term: 'check',
    shortDefinition: 'Pass the action to the next player without betting any chips. Only allowed when nobody has bet yet in the current betting round.',
    example: 'You check to see the next shared card for 0 chips.',
    category: 'betting',
  },
  {
    term: 'call',
    shortDefinition: 'Match the current highest bet to stay in the hand.',
    example: 'Your opponent bets 10; you add 10 chips to call.',
    category: 'betting',
  },
  {
    term: 'bet',
    shortDefinition: 'Put the first voluntary chips into the pot during a postflop betting round.',
    example: 'On the flop when no one has wagered yet, you bet 6 chips.',
    category: 'betting',
  },
  {
    term: 'raise',
    shortDefinition: 'Increase the current bet, forcing other players to put in more chips (or fold) to stay in the hand.',
    example: 'Your opponent bets 6; you raise to 18 (adding 18 total on this street).',
    category: 'betting',
  },
  {
    term: 'fold',
    shortDefinition: 'Give up your cards and forfeit any claim to the current pot. You do not lose any more chips from your stack.',
    example: 'You fold a weak hand when facing a huge bet.',
    category: 'betting',
  },
  {
    term: 'all-in',
    shortDefinition: 'Betting every remaining chip in your stack. You can still win the portion of the pot you contributed to, even if others bet more in a side pot.',
    example: 'With 30 chips left, calling a 50-chip bet puts you all-in for 30.',
    category: 'betting',
  },
  {
    term: 'side pot',
    shortDefinition: 'A separate pot created when one player is all-in with fewer chips while other players continue betting against each other.',
    example: 'The short-stacked player can win the main pot; the deeper players compete for the side pot.',
    category: 'betting',
  },
  {
    term: 'showdown',
    shortDefinition: 'The end of a hand when two or more players remain after river betting and turn over their cards to compare best five-card hands.',
    example: 'At showdown, each remaining player’s best 5-of-7 hand is compared.',
    category: 'table',
  },
  {
    term: 'position',
    shortDefinition: 'Where you sit relative to the dealer button, which determines whether you act early (with less info) or late (after seeing others act).',
    example: 'Acting on the button gives you late position after the flop.',
    category: 'strategy',
  },
  {
    term: 'suited',
    aliases: ['offsuit'],
    shortDefinition: 'Suited (marked "s", like AKs) means your two starting cards share the same suit. Offsuit (marked "o", like AKo) means they are different suits.',
    example: 'A♥ K♥ is AKs (suited); A♥ K♣ is AKo (offsuit).',
    category: 'strategy',
  },
  {
    term: 'outs',
    shortDefinition: 'Unseen cards still in the deck that will improve your hand to a likely winner (such as completing your flush or straight).',
    example: 'Holding four hearts leaves 9 unseen hearts in the deck — 9 flush outs.',
    category: 'strategy',
  },
  {
    term: 'pot odds',
    shortDefinition: 'The ratio between the chips you must call and the total final pot you could win, showing the minimum win rate needed to break even.',
    example: 'Calling 20 into 80 creates a 100-chip pot, so you need 20 ÷ 100 = 20% equity.',
    category: 'strategy',
  },
  {
    term: 'equity',
    shortDefinition: 'Your percentage chance of winning (or splitting) the pot if the remaining cards are dealt out.',
    example: 'If you win a spot 35% of the time on average, you have 35% equity.',
    category: 'strategy',
  },
  {
    term: 'expected value',
    aliases: ['ev'],
    shortDefinition: 'The average number of chips a decision wins (+EV) or loses (−EV) if repeated many times under the same assumptions.',
    example: 'Winning 80 chips 30% of the time and losing 20 chips 70% of the time is +10 chips EV.',
    category: 'strategy',
  },
  {
    term: 'value bet',
    shortDefinition: 'A bet made with a hand you think is strong, hoping a worse hand will call you.',
    example: 'Betting top pair on the river expecting a smaller pair to call.',
    category: 'strategy',
  },
  {
    term: 'bluff',
    shortDefinition: 'A bet made with a weak hand that probably cannot win at showdown, hoping a better hand will fold.',
    example: 'Betting a missed draw on the river to get a medium pair to fold.',
    category: 'strategy',
  },
  {
    term: 'semi-bluff',
    shortDefinition: 'A bet made with a drawing hand that can win right away if the opponent folds, OR improve to a strong hand if called.',
    example: 'Betting a flush draw on the flop gives you two ways to win.',
    category: 'strategy',
  },
  {
    term: 'range',
    shortDefinition: 'The full set of plausible two-card hands an opponent could realistically hold given the actions they have taken so far.',
    example: 'Instead of guessing one exact hand, think of a range of hands that fits their preflop raise and flop bet.',
    category: 'strategy',
  },
  {
    term: 'string bet',
    shortDefinition: 'In live poker, reaching back to your stack multiple times to add chips without announcing a raise first. Not allowed — always state “Raise” or push all chips in one motion.',
    example: 'Say “Raise to twenty” clearly before moving chips.',
    category: 'live',
  },
  {
    term: 'under the gun',
    aliases: ['utg'],
    shortDefinition: 'The seat immediately left of the big blind in 4–6+ player games, which must act first preflop before seeing anyone else act.',
    example: 'Under the gun is the earliest preflop position, so beginners play tighter there.',
    category: 'table',
  },
];

const GLOSSARY_INDEX = new Map<string, GlossaryEntry>();
for (const entry of GLOSSARY) {
  GLOSSARY_INDEX.set(entry.term.toLowerCase(), entry);
  for (const alias of entry.aliases ?? []) {
    GLOSSARY_INDEX.set(alias.toLowerCase(), entry);
  }
}

export function lookupGlossaryTerm(term: string): GlossaryEntry | null {
  return GLOSSARY_INDEX.get(term.trim().toLowerCase()) ?? null;
}
