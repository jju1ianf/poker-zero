import type { Scenario } from './liveSchool.js';
import { BeginnerHud } from './coach.js';
import { ActionRecord, Street } from './table.js';
import { Card, formatCard, createDeck } from './cards.js';
import { compareHands, evaluateBestFive } from './evaluator.js';
import { classifyPreflopTier } from './streetThinking.js';

export type LiveSkill =
  | 'Order'
  | 'Hand'
  | 'Price'
  | 'Draws'
  | 'Ranges'
  | 'Strategy'
  | 'Reading'
  | 'Basics'
  | 'Position'
  | 'Theory'
  | 'Etiquette'
  | 'EV'
  | 'Watch';
export type InstructorMode = 'auto' | 'always' | 'off';
export type SkillLog = Partial<Record<LiveSkill, { right: number; total: number; streak: number }>>;
export interface LiveCheck {
  skill: LiveSkill;
  prompt: string;
  options: string[];
  correct: number;
  why: string;
}

// Only the player's information set is available to the instructor.
interface Spot {
  players: { name: string; positionLabel: string; folded: boolean; allIn: boolean; streetBet: number }[];
  board: Card[];
  hero: [Card, Card];
  street: Street;
  actor: number;
  actions: ActionRecord[];
  hud: BeginnerHud;
  pot: number;
  hand: number;
  scripted: boolean;
  mode: InstructorMode;
  skills: SkillLog;
  level?: number;
  straddle?: number;
  scenario?: Scenario;
  etiquette?: boolean;
  watched?: boolean;
}

export function liveLesson(s: Spot) {
  const { hud, street, actor, actions, players } = s;
  const hero = players[0],
    own = actor === 0,
    player = players[actor];
  const cost = hud.legalActions?.callAmount ?? 0,
    odds = hud.potOddsWhenFacingBet;
  const onStreet = actions.filter((a) => a.street === street);
  const lead = [...onStreet].reverse().find((a) => a.type === 'bet' || a.type === 'raise');
  const fresh = onStreet.length === 0;
  const draws = hud.draws;
  const outs = draws?.combinedDrawOuts.length ?? 0;
  const best = hud.evaluatedBestFive;
  const bettingEnds = !!hud.legalActions?.callIsAllIn || players.slice(1).every((p) => p.folded || p.allIn);
  const tier = classifyPreflopTier(s.hero);
  const checks: LiveCheck[] = [];
  function ask(skill: LiveSkill, prompt: string, answer: string, other: string[], why: string) {
    const options = [...new Set(other.filter((x) => x !== answer))].slice(0, 2);
    const correct = (actions.length * 7 + s.hand + skill.length + checks.length) % (options.length + 1);
    options.splice(correct, 0, answer);
    checks.push({ skill, prompt, options, correct, why });
  }
  const teachingLine = s.scripted && !actions.some((a) => a.seat === 0 && a.type === 'raise');
  const rangeLine =
    teachingLine && lead && street === 'river'
      ? 'Maya raised before the flop and kept betting. Consider strong pairs, sets and missed heart draws. You hold the ace of hearts, so she cannot have that card.'
      : lead
        ? `${lead.playerName} ${lead.type === 'raise' ? 'raised to' : 'bet'} $${lead.totalBet}. Which strong hands and bluffs take this line?${street === 'river' ? ' Missed draws can bluff.' : ''}`
        : fresh
          ? 'Start with the hands that could reach this round. Watch who bets and who checks.'
          : 'A check can be weak or a trap. Wait for more evidence before ruling out a strong hand.';
  const topic = hero.folded
    ? 'Watch the board and the bets. No call to price.'
    : !own
      ? 'Watch the action. No math needed yet.'
      : odds
        ? street === 'river'
          ? 'Price the call. Count bluffs and weaker bets you beat. No outs left.'
          : street === 'preflop'
            ? 'Check the call price and players behind. No board outs yet.'
            : outs
              ? bettingEnds && street === 'flop'
                ? 'All-in. Compare the price with two-card odds.'
                : 'Compare call price with next-card odds. A hit may lose.'
              : 'Price the call against their range. No direct straight or flush draw.'
        : 'Checking is free. Bet for value or test how often a bluff must work.';
  const priceLine = odds
    ? `$${cost} ÷ $${odds.finalPot} = ${odds.requiredEquityPct}% break-even equity. Count your share of ties. Assumes no more bets. ${odds.fees ? `Includes $${odds.fees} in table costs.` : 'No table costs.'}`
    : 'You can check for free. Before betting, name a worse hand that calls or a better hand that folds.';
  const outType =
    draws?.hasFlushDraw && draws.flushOuts.length === outs
      ? 'flush'
      : !draws?.hasFlushDraw
        ? 'straight'
        : 'straight or flush';
  const count = draws?.hasFlushDraw ? `You see 4 of 13 ${draws.flushDrawSuit}. ` : '';
  const drawLine =
    draws && outs
      ? `${count}${outs} ${outType} outs from ${draws.unseenCardsCount} unseen cards. ${draws.nextCardHitPct}% on the next card. ${street === 'flop' ? `${draws.byRiverHitPct}% to hit one by the river. ${bettingEnds ? 'No further payment for you.' : 'You may have to pay again on the turn.'} ` : ''}A hit can still lose.`
      : street === 'river'
        ? 'No cards left. Compare your best five to hands they could bet for value and bluffs.'
        : 'No immediate straight or flush draw. Consider pairs, stronger made hands and draws your opponents can have.';
  const guide =
    street === 'preflop'
      ? `${tier.label}. ${tier.guidance} No board yet. Focus on position and the cost to enter.`
      : `${best?.shortDescription}. ${drawLine}`;
  const cue = hero.folded
    ? 'Watch who bets, who calls and which hands eventually show.'
    : !own
      ? fresh
        ? 'Find the first active seat. Watch the action go clockwise.'
        : 'Track the bet size and who has continued. Keep several possible hands in mind.'
      : street === 'preflop'
        ? `You’re ${hero.positionLabel}. ${lead ? 'Who raised, and who can still act?' : 'Check your seat and the action behind you.'}`
        : street === 'river'
          ? cost
            ? 'No cards left. Compare the price with how often you beat their bets.'
            : 'No cards left. What worse hands would call?'
          : cost
            ? outs
              ? 'Compare the price to your chance of winning. Your draw is only part of it.'
              : 'Which hands would bet this much? Check the price before calling.'
            : 'A check is free. What would a bet accomplish?';
  const info = {
    cue,
    topic,
    guide,
    priceLine: own ? priceLine : 'Wait for your turn to price a call. The amount can change.',
    rangeLine,
  };
  if (s.mode === 'off') return { ...info, checks: [] };

  // Before an opponent acts, practise following the table rather than solving a bet that does not exist yet.
  if (
    hero.folded &&
    !s.watched &&
    (fresh || actions.at(-1)?.seat === 0 || lead?.index === actions.at(-1)?.index) &&
    street !== 'preflop'
  ) {
    const names = players.filter((p) => !p.folded).map((p) => p.name);
    const changed =
      street === 'flop'
        ? 'What connected with this flop?'
        : street === 'turn'
          ? 'What changed on the turn?'
          : 'Which draws missed?';
    const idx = (s.hand + s.board.length) % 3;
    const latest = s.board.at(-1)!;
    const countSuit = s.board.filter((c) => c.suit === latest.suit).length;
    const texture = s.board.some((c) => c !== latest && c.rank === latest.rank)
      ? 'The board paired. Which hands made trips or a full house?'
      : countSuit >= 3
        ? `There are ${countSuit} ${latest.suit} on the board. Consider flushes.`
        : `The latest card is ${formatCard(latest)}. Who might pair it or complete a straight?`;
    const prompt =
      idx === 0
        ? `${changed} Whose range looks strongest?`
        : idx === 1
          ? `${changed} Who do you expect to win?`
          : `Imagine ${player.name} has one pair. How would you play it?`;
    checks.push({
      skill: 'Watch',
      prompt,
      options:
        idx === 2
          ? lead && lead.totalBet > player.streetBet
            ? ['Fold', 'Call', 'Consider raising']
            : ['Check', 'Bet small', 'Bet big']
          : [...names, 'Too close'],
      correct: -1,
      why: texture + ' Watch the next action. One deal cannot prove a range.',
    });
    return { ...info, checks };
  }
  if (fresh && (street === 'preflop' || street === 'flop')) {
    const names = players.filter((p, i) => i !== actor && !p.folded && !p.allIn).map((p) => p.name);
    ask(
      'Order',
      street === 'preflop'
        ? s.straddle
          ? 'Who acts first after the $4 straddle?'
          : 'Who acts first after the blinds?'
        : 'Who starts this betting round?',
      player.name,
      [...names, 'The last raiser regardless of seat', 'The biggest stack'],
      street === 'preflop'
        ? s.straddle
          ? `${player.name} acts first after the live $4. The straddler acts after the big blind and can raise. Postflop order stays the same.`
          : `${actor === 0 ? 'You are' : player.name + ' is'} first to the left of the big blind. The $1 and $2 blinds are forced bets. Follow the action clockwise and wait your turn.`
        : `${actor === 0 ? 'You start' : player.name + ' starts'}. After the flop start left of the dealer button, skipping folds and all-ins. The preflop raiser has no special priority.`,
    );
  }
  if (
    !own &&
    !fresh &&
    lead &&
    lead.index === actions[actions.length - 1]?.index &&
    !onStreet.slice(0, -1).some((a) => a.type === 'bet' || a.type === 'raise') &&
    (street === 'preflop' || hero.folded)
  ) {
    ask(
      'Ranges',
      `${lead.playerName} ${lead.type === 'raise' ? 'raised to' : 'bet'} $${lead.totalBet}. What changes?`,
      'Reweight possible hands',
      ['They must have a pair', 'Their cards are now obvious'],
      'A range is a set of possible hands. Give more weight to hands likely to bet this size from this seat. A single bet cannot tell you their cards.',
    );
  }
  if (own && street === 'preflop') {
    if (!onStreet.some((a) => a.seat === 0)) {
      if (s.scripted)
        ask(
          'Strategy',
          'What matters most before the flop?',
          'Cards, seat and action',
          ['Count flush outs', 'Guess one exact hand'],
          'With two suited cards you still need three of that suit on the board. Start with who raised and who can raise behind you.',
        );
      else
        ask(
          'Hand',
          'What do your two private cards give you?',
          s.hero[0].rank === s.hero[1].rank
            ? 'Pocket pair'
            : s.hero[0].suit === s.hero[1].suit
              ? 'Suited, unpaired'
              : 'Offsuit, unpaired',
          ['Pocket pair', 'Suited, unpaired', 'Offsuit, unpaired'],
          `${s.hero.map(formatCard).join(' ')}. Pairs match in rank. Suited cards share a suit. ${tier.guidance}`,
        );
    }
    if (cost)
      ask(
        'Price',
        'How much more would you put in to call?',
        `$${cost}`,
        [`$${hero.streetBet + cost}`, `$${s.pot}`, `$${cost + 2}`, '$0'],
        `You have $${hero.streetBet} in this round. Add $${cost} to ${hud.legalActions?.callIsAllIn ? 'go all-in' : 'match the bet'}. A raise is quoted as a total, including chips already in.`,
      );
    else
      ask(
        'Price',
        'You already match the live bet. What costs nothing?',
        'Check',
        ['Call $2', 'Raise to $4'],
        'You can check without adding chips because you already match the bet.',
      );
  }
  if (own && street !== 'preflop' && best) {
    if (!onStreet.some((a) => a.seat === 0) && (street !== 'turn' || !outs)) {
      ask(
        'Hand',
        'What is your made hand right now?',
        best.label,
        [outs && draws?.hasFlushDraw ? 'Flush' : 'One Pair', 'High Card', 'Two Pair', 'Straight'],
        `${best.shortDescription}. Your best five are ${best.cards.map(formatCard).join(' ')}. ${street === 'river' ? 'There are no more cards to come.' : 'A draw is a possibility, not a made hand.'}`,
      );
    }
    if (draws && outs) {
      if (street === 'flop' && !bettingEnds && cost > 0)
        ask(
          'Draws',
          'If you call, which draw odds should you check first?',
          'Next card',
          ['Both cards for free', 'Your preflop odds'],
          drawLine,
        );
      else
        ask(
          'Draws',
          `Chance to hit one of ${outs} ${outType} outs ${street === 'turn' ? 'on the river' : 'by the river'}?`,
          `${street === 'turn' ? draws.nextCardHitPct : draws.byRiverHitPct}%`,
          [
            `${Math.round(((outs * 100) / 52) * 10) / 10}%`,
            `${street === 'turn' ? Math.min(100, outs * 4) : draws.nextCardHitPct}%`,
            '50%',
            '0%',
          ],
          drawLine,
        );
    }
    if (!teachingLine && (street === 'turn' || street === 'river') && !onStreet.some((a) => a.seat === 0)) {
      // Construct a hypothetical holding using only visible cards. Never sample a seat's actual hand.
      const visible = new Set([...s.hero, ...s.board].map((c) => c.id));
      const unknown = createDeck().filter((c) => !visible.has(c.id));
      const first = unknown[(s.hand * 17 + actions.length) % unknown.length];
      const rank = s.hand % 2 === 0 ? first.rank : s.board[actions.length % s.board.length].rank;
      const second = unknown.find((c) => c !== first && c.rank === rank) ?? unknown.find((c) => c !== first)!;
      const possible = [first, second];
      const other = evaluateBestFive([...possible, ...s.board]).best;
      const cmp = compareHands(best, other);
      const options = ['You', 'Opponent', 'Tie'];
      ask(
        'Reading',
        `Suppose one opponent has ${possible.map(formatCard).join(' ')}. Who is ahead right now?`,
        options[cmp === 1 ? 0 : cmp === -1 ? 1 : 2],
        options,
        `You have ${best.shortDescription}. They have ${other.shortDescription}. Compare the best five on each side. This is one possible holding. Ask how often they play it this way.`,
      );
    }
    if (odds) {
      ask(
        'Price',
        `$${odds.potAfterBet} available, $${cost} to call. Break-even equity if betting ends here?`,
        `${odds.requiredEquityPct}%`,
        [
          `${Math.round((1000 * cost) / odds.potAfterBet) / 10}%`,
          `${Math.round((1000 * cost) / (odds.finalPot + cost)) / 10}%`,
          '50%',
          '0%',
        ],
        `Add your call to the pot first. ${priceLine} ${street === 'river' ? 'Estimate how often you beat the hands they bet.' : 'More bets can change what you realize.'}`,
      );
      if (teachingLine && street === 'turn')
        ask(
          'Strategy',
          'Both numbers round to 19.6%. Why keep thinking?',
          'Hits and wins differ',
          ['A flush always wins', 'Two cards remain'],
          '9 of 46 cards make a flush (19.57%). $10 into a final $51 needs 19.61%. You might also win by pairing, lose even after improving, or face another bet.',
        );
      if (teachingLine && street === 'river')
        ask(
          'Reading',
          'Which of Maya’s hands do your queens beat?',
          'A-J or a missed 10♥ 9♥',
          ['A set of jacks', 'A pair of kings'],
          'A-J makes a pair of jacks. The hearts missed. Both lose to your queens. Kings and three jacks beat you. Holding A♥ rules out her bluffing with that card.',
        );
      if (street === 'river')
        ask(
          'Ranges',
          'What should you estimate on the river?',
          'My share vs their betting range',
          ['Outs to improve', 'My chance vs any two cards'],
          'Start with hands that took this line. Count worse value bets and plausible bluffs you beat. Include split pots. Compare that share with the call price.',
        );
      if (teachingLine && street === 'river')
        ask(
          'Strategy',
          'If you beat only bluffs, what rate breaks even?',
          '20.7% of her bets',
          ['Half her bets', 'All her bets'],
          'You risk $18 to win $69. If all bluffs lose and all value bets win, 18 ÷ 87 makes you indifferent between calling and folding. That is a game theory benchmark. Estimate her actual mix separately.',
        );
    } else {
      ask(
        'Strategy',
        'You can check. What makes a bet a value bet?',
        'Worse hands call',
        ['Better hands fold', 'The pot is large'],
        'Worse hands calling is the reason to bet for value. Getting a better hand to fold is a bluff. A draw can sometimes do both jobs by winning now or improving later.',
      );
    }
  }
  if (!own && fresh && street === 'preflop' && (s.etiquette || s.level === 6)) {
    ask(
      'Etiquette',
      'You already know you want to fold. What comes first?',
      'Wait for my turn',
      ['Announce now', 'Show a neighbor'],
      'Wait for the action to reach you. An early fold can give away information. Keep both cards protected and in view.',
    );
  }
  if (own && (s.mode === 'auto' || s.scenario || s.etiquette)) {
    const l = hud.legalActions!;
    if (cost && street === 'flop')
      ask(
        'Basics',
        'Can you check after someone bets?',
        'No, I face a bet',
        ['Yes, it’s free', 'Only on the button'],
        `You can fold or call $${cost}${l.canRaise ? ' or raise' : ''}. Checking is only available when you owe nothing.`,
      );
    else if (cost && street === 'turn')
      ask(
        'Basics',
        'If you fold now, which chips can you keep?',
        'The chips still in my stack',
        ['All my earlier bets', 'Half the pot'],
        'Chips already committed stay in the pot. Consider only the new risk.',
      );
    else if (cost && street === 'river')
      ask(
        'Basics',
        'How many more cards can improve your hand?',
        'None',
        ['One', 'Two'],
        'The river is the last card. Compare your best five with the hands that would bet.',
      );
    else if (cost)
      ask(
        'Basics',
        'Which action matches the bet without raising?',
        'Call',
        ['Fold', 'Check'],
        `A call adds $${cost} from your stack. Folding ends your claim on this pot.`,
      );
    else
      ask(
        'Basics',
        'How can you stay in for free?',
        'Check',
        ['Fold', 'Call'],
        'No chips are due. A check passes the action.',
      );
    if (street === 'preflop')
      ask(
        'Position',
        'Where is the dealer button?',
        players.find((p) => p.positionLabel === 'BTN')!.name,
        players.map((p) => p.name),
        'The dealer button moves one seat each cash hand. The first live seat to its left starts after the flop.',
      );
    if (odds) {
      const ev = odds.finalPot * 0.25 - cost;
      ask(
        'EV',
        'Suppose your pot share is 25%. What is call EV if betting ends?',
        `$${ev.toFixed(2)}`,
        [`$${(0.25 * odds.finalPot).toFixed(2)}`, `$${(-cost).toFixed(2)}`, '$0.00'],
        `Your share of the final pot less the call is 0.25 × $${odds.finalPot} − $${cost}. The 25% is an example.`,
      );
    }
    if (!checks.some((q) => q.skill === 'Ranges'))
      ask(
        'Ranges',
        players.filter((p) => !p.folded).length > 2
          ? 'How does a multiway pot change a call?'
          : 'What should you use to update their range?',
        players.filter((p) => !p.folded).length > 2
          ? 'Include every live opponent'
          : 'Position, board and bets',
        ['Only my two cards', 'Only the last bettor matters'],
        'Consider how each remaining player reached this point. A raise gives more weight to strong hands and plausible bluffs. Revisit your seat reads.',
      );
    if (!checks.some((q) => q.skill === 'Strategy'))
      ask(
        'Strategy',
        'What makes a raise a bluff?',
        'Better hands can fold',
        ['Worse hands call', 'A large pot'],
        'Name at least one better hand that might fold. If worse hands call, that supports raising for value.',
      );
    if (s.level === 5 && street === 'turn') {
      const i = checks.findIndex((q) => q.skill === 'Strategy');
      if (i >= 0) checks.splice(i, 1);
      ask(
        'Strategy',
        'Why check your blockers before bluffing?',
        'They remove possible calls or folds',
        ['They guarantee a fold', 'They change the pot size'],
        'Your cards remove combinations they might hold. Blocking strong calls can help a bluff. Blocking missed draws can hurt.',
      );
    }
    if (s.level === 6 || s.etiquette || s.scenario === 'straddle') {
      const n = l.canRaise ? l.minRaiseTo : l.minBet;
      if (l.canRaise || l.canBet)
        ask(
          'Etiquette',
          'How do you put in the minimum aggressive action clearly?',
          l.canRaise ? `Raise to $${n}` : `Bet $${n}`,
          ['Call, then raise', 'Add chips in two trips'],
          'State the total before moving chips. Saying call first can bind you to a call. Avoid a second reach for chips.',
        );
      else
        ask(
          'Etiquette',
          'A player before you is thinking. When do you act?',
          'Wait for my turn',
          ['Show my cards now', 'Announce early'],
          'Wait until the action reaches you. Keep live cards protected and visible.',
        );
    }
    if (street === 'river' && odds && players.filter((p) => !p.folded).length === 2)
      ask(
        'Theory',
        'You beat only bluffs. What bluff rate makes a call break even?',
        `${odds.requiredEquityPct}%`,
        ['Always half', 'Always zero'],
        `At ${odds.requiredEquityPct}% you are indifferent between calling and folding. Against fewer bluffs, fold more often. This assumes no ties.`,
      );
    else if (street === 'turn' || street === 'river')
      ask(
        'Theory',
        'What does holding the ace of a suit rule out?',
        'Their ace of that suit',
        ['Every flush', 'Every bluff'],
        'A blocker removes combinations. Removing a missed draw can leave fewer bluffs in their range.',
      );
    else if (street === 'flop')
      ask(
        'Theory',
        'They fold too often to small bets. Which adjustment attacks that tendency?',
        'Bluff more selectively into those folds',
        ['Never bluff', 'Only bet the nuts'],
        'Balance can make your strategy harder to exploit. Against a reliable overfold, more low-cost bluffs can profit. Recheck the evidence.',
      );
    else
      ask(
        'Theory',
        'What if you only ever bet very strong hands?',
        'They can fold weaker hands',
        ['They must call more', 'You cannot be exploited'],
        'A mix of bluffs and value can make bluff-catching difficult. Adjust only when you have evidence of a pattern.',
      );
  }
  if (s.scenario && own && !onStreet.some((a) => a.seat === 0)) {
    const replace = (skill: LiveSkill, prompt: string, answer: string, wrong: string[], why: string) => {
      const i = checks.findIndex((q) => q.skill === skill);
      if (i >= 0) checks.splice(i, 1);
      ask(skill, prompt, answer, wrong, why);
    };
    if (s.scenario === 'kicker' && street === 'flop')
      replace(
        'Reading',
        'Which king beats your K-6 on K-8-3?',
        'K-Q',
        ['K-5', 'K-4'],
        'You share a pair of kings. K-Q plays Q, 8 and 3 as kickers. You play 8, 6 and 3. The queen decides it.',
      );
    if (s.scenario === 'turn' && street === 'turn')
      replace(
        'Reading',
        'What did the 10♥ change?',
        'Flushes and straights arrived',
        ['My aces improved', 'Only pairs improved'],
        'Two hearts can now make a flush. Q-J makes a straight. Reconsider which hands bet $20 here.',
      );
    if (s.scenario === 'release' && street === 'river')
      replace(
        'Reading',
        'Your aces face four clubs. What beats them?',
        'Any hand with a club',
        ['Only two clubs', 'Only a set'],
        'One club completes a flush. Money already committed is sunk. Compare the price with how often they bet without a club or a straight.',
      );
    if (s.scenario === 'fade' && street === 'river')
      replace(
        'Reading',
        'What happened to your kings?',
        'An ace now beats them',
        ['Still an overpair', 'Now two pair'],
        'Any ace pairs the board’s highest card. The turn also completed possible flushes and straights. Reassess before continuing.',
      );
    if (s.scenario === 'bluff' && street === 'river')
      replace(
        'Strategy',
        'A $35 bluff into $71 never wins if called. Required folds?',
        '33.0%',
        ['49.3%', '66.0%'],
        'Risk $35 to win $71. Divide 35 by 106. You hold two hearts, so fewer missed heart draws can fold. Name a better hand that could fold.',
      );
    if (s.scenario === 'multi' && street === 'flop')
      replace(
        'Ranges',
        'You face five opponents. What should you consider?',
        'Calls and raises behind',
        ['Only Maya matters', 'I close the action'],
        'Players checked before Maya bet. They can still call or raise. Your price may change again.',
      );
  }
  // Freeze the selected checks for this moment in the session, so grading cannot change the question sequence.
  if (s.mode === 'always' && !s.scenario) return { ...info, checks };
  const targets: Record<Scenario, LiveSkill[]> = {
    open: ['Price', 'Basics'],
    draw: ['Draws', 'Price'],
    locked: ['Draws', 'EV'],
    kicker: ['Hand', 'Reading'],
    turn: ['Reading', 'Ranges'],
    multi: ['Ranges', 'Hand'],
    fade: ['Reading', 'Strategy'],
    release: ['Reading', 'Ranges'],
    overbet: ['Price', 'Theory'],
    straddle: ['Etiquette', 'Price'],
    bluff: ['Strategy', 'Theory'],
  };
  if (s.scenario && own) {
    const priority = targets[s.scenario].flatMap((k) => checks.filter((c) => c.skill === k));
    return { ...info, checks: priority.length ? priority : checks.slice(0, 1) };
  }
  if (s.etiquette && !own && checks.some((c) => c.skill === 'Etiquette'))
    return { ...info, checks: checks.filter((c) => c.skill === 'Etiquette') };
  const level = s.level ?? 1;
  const focus: LiveSkill[][] = [
    ['Order', 'Basics'],
    ['Hand', 'Position'],
    ['Draws', 'Price', 'EV'],
    ['Reading', 'Ranges'],
    ['Strategy'],
    ['Etiquette'],
    ['Theory'],
  ];
  const relevant = checks.filter((q) => focus[level - 1].includes(q.skill));
  if (relevant.length) {
    if (level === 6 && street !== 'preflop' && s.hand % 3 !== 0) return { ...info, checks: [] };
    const index = level === 3 && relevant.length > 1 && s.hand % 3 === 0 ? relevant.length - 1 : 0;
    if (
      level === 1 &&
      !own &&
      !s.scripted &&
      s.hand > 3 &&
      (s.skills.Order?.streak ?? 0) >= 2 &&
      s.hand % 4 !== 0
    )
      return { ...info, checks: [] };
    return { ...info, checks: [relevant[index]] };
  }
  if (level === 6) return { ...info, checks: [] };
  const reminders = checks.filter(
    (q) => focus.slice(0, level - 1).some((items) => items.includes(q.skill)) && s.skills[q.skill],
  );
  const weak = reminders.filter((q) => (s.skills[q.skill]?.streak ?? 0) < 2);
  if (weak.length) return { ...info, checks: weak.slice(0, 1) };
  const review = s.hand <= 3 || (s.hand % 4 === 0 && own && !onStreet.some((a) => a.seat === 0));
  const pick = reminders.length ? reminders[Math.floor(s.hand / 4) % reminders.length] : undefined;
  return { ...info, checks: review && pick ? [pick] : [] };
}
