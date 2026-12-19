import { BeginnerHud } from './coach.js';
import { ActionRecord, Street } from './table.js';
import { Card, formatCard, createDeck } from './cards.js';
import { compareHands, evaluateBestFive } from './evaluator.js';
import { classifyPreflopTier } from './streetThinking.js';

export type LiveSkill = 'Order' | 'Hand' | 'Price' | 'Draws' | 'Ranges' | 'Strategy' | 'Reading';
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
  const priceLine = odds
    ? `$${cost} ÷ $${odds.finalPot} = ${odds.requiredEquityPct}% break-even equity. Count your share of ties. This assumes no more bets or rake.`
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
    guide,
    priceLine: own ? priceLine : 'Wait for your turn to price a call. The amount can change.',
    rangeLine,
  };
  if (s.mode === 'off') return { ...info, checks: [] };

  // Before an opponent acts, practise following the table rather than solving a bet that does not exist yet.
  if (fresh && (street === 'preflop' || street === 'flop')) {
    const names = players.filter((p, i) => i !== actor && !p.folded && !p.allIn).map((p) => p.name);
    ask(
      'Order',
      street === 'preflop' ? 'Who acts first after the blinds?' : 'Who starts this betting round?',
      player.name,
      [...names, 'The last raiser regardless of seat', 'The biggest stack'],
      street === 'preflop'
        ? `${actor === 0 ? 'You are' : player.name + ' is'} first to the left of the big blind. The $1 and $2 blinds are forced bets. Follow the action clockwise and wait your turn.`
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
        'Nobody raised your big blind. What costs nothing?',
        'Check',
        ['Call $2', 'Raise to $4'],
        'You already posted $2. You can check and see the flop without adding chips.',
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
  // Freeze the selected checks for this moment in the session, so grading cannot change the question sequence.
  if (s.mode === 'always' || s.scripted) return { ...info, checks };
  const weak = checks.filter((q) => (s.skills[q.skill]?.streak ?? 0) < 2);
  if (weak.length) return { ...info, checks: weak.slice(0, 1) };
  const review = s.hand <= 3 || (s.hand % 4 === 0 && own && !onStreet.some((a) => a.seat === 0));
  const pick = checks.length ? checks[Math.floor(s.hand / 4) % checks.length] : undefined;
  return { ...info, checks: review && pick ? [pick] : [] };
}
