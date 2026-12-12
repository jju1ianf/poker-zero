export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: Rank;
  suit: Suit;
  /** Canonical 2-char id like "8h", "As", "Td", "Qc" */
  id: string;
}

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

const RANK_CHAR_TO_NUM: Record<string, Rank> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const RANK_NUM_TO_CHAR: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_DISPLAY: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_WORD: Record<Rank, string> = {
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
  6: 'six',
  7: 'seven',
  8: 'eight',
  9: 'nine',
  10: 'ten',
  11: 'jack',
  12: 'queen',
  13: 'king',
  14: 'ace',
};

const RANK_PLURAL: Record<Rank, string> = {
  2: 'twos',
  3: 'threes',
  4: 'fours',
  5: 'fives',
  6: 'sixes',
  7: 'sevens',
  8: 'eights',
  9: 'nines',
  10: 'tens',
  11: 'jacks',
  12: 'queens',
  13: 'kings',
  14: 'aces',
};

const SUIT_CHAR_TO_SUIT: Record<string, Suit> = {
  s: 'spades',
  h: 'hearts',
  d: 'diamonds',
  c: 'clubs',
  '♠': 'spades',
  '♥': 'hearts',
  '♦': 'diamonds',
  '♣': 'clubs',
};

const SUIT_TO_CHAR: Record<Suit, string> = {
  spades: 's',
  hearts: 'h',
  diamonds: 'd',
  clubs: 'c',
};

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export function makeCard(rank: Rank, suit: Suit): Card {
  return {
    rank,
    suit,
    id: `${RANK_NUM_TO_CHAR[rank]}${SUIT_TO_CHAR[suit]}`,
  };
}

export function parseCard(input: string): Card {
  const trimmed = input.trim();
  if (trimmed.length < 2 || trimmed.length > 3) {
    throw new Error(`Invalid card notation: "${input}"`);
  }
  const suitRaw = trimmed.slice(-1);
  const rankRaw = trimmed.slice(0, -1).toUpperCase();
  const rank = RANK_CHAR_TO_NUM[rankRaw];
  const suit = SUIT_CHAR_TO_SUIT[suitRaw.toLowerCase()] ?? SUIT_CHAR_TO_SUIT[suitRaw];
  if (!rank || !suit) {
    throw new Error(`Invalid card notation: "${input}"`);
  }
  return makeCard(rank, suit);
}

export function parseCards(inputs: readonly string[]): Card[] {
  const cards = inputs.map(parseCard);
  const seen = new Set<string>();
  for (const c of cards) {
    if (seen.has(c.id)) {
      throw new Error(`Duplicate card in set: ${c.id}`);
    }
    seen.add(c.id);
  }
  return cards;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(makeCard(rank, suit));
    }
  }
  return deck;
}

export function cardEqual(a: Card, b: Card): boolean {
  return a.id === b.id;
}

export function rankDisplay(rank: Rank): string {
  return RANK_DISPLAY[rank];
}

export function rankWord(rank: Rank): string {
  return RANK_WORD[rank];
}

export function rankCapitalized(rank: Rank): string {
  const w = RANK_WORD[rank];
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function rankPlural(rank: Rank): string {
  return RANK_PLURAL[rank];
}

export function rankPluralCapitalized(rank: Rank): string {
  const w = RANK_PLURAL[rank];
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function suitSymbol(suit: Suit): string {
  return SUIT_SYMBOL[suit];
}

export function suitColor(suit: Suit): 'red' | 'black' {
  return suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
}

export function formatCard(card: Card): string {
  return `${rankDisplay(card.rank)}${suitSymbol(card.suit)}`;
}

/** Plain-English description such as "queen of clubs" or "eight of hearts" */
export function describeCardPlain(card: Card): string {
  return `${rankWord(card.rank)} of ${card.suit}`;
}

/** Starting hand shorthand such as "AKs", "AKo", or "77" */
export function startingHandNotation(c1: Card, c2: Card): string {
  const [hi, lo] = c1.rank >= c2.rank ? [c1, c2] : [c2, c1];
  const r1 = RANK_NUM_TO_CHAR[hi.rank];
  const r2 = RANK_NUM_TO_CHAR[lo.rank];
  if (hi.rank === lo.rank) {
    return `${r1}${r2}`;
  }
  return `${r1}${r2}${hi.suit === lo.suit ? 's' : 'o'}`;
}
