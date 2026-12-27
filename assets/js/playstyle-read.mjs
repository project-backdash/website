// <!-- check-allow: ranked -->
// What a character's counts add up to: what the player leads with, how they mix it up and punish, what
// changes against each opponent, and what to practise. Counts in, words and numbers out: no page here. Every line is
// worked out from the counts, so it holds for every player, and none is said from too few.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { BREAKS, ENDS, named, without } from '/assets/js/playstyle-data.mjs?v=0f9a3d3fef';

const HANDFUL = 10;
const FEW = 30;
const FEW_GAMES = 10;
// A share this many standard errors from the usual one is a change; a pace also has to be a quarter off, over this many
// rounds. With a dozen things compared for ten opponents, anything looser would find a change by luck.
const SURE = 3;
const PACE = 0.25;
const ROUNDS = 40;

const add = (values) => values.reduce((sum, value) => sum + value, 0);
const total = (rows, key) => add(rows.map((row) => row[key]));
const share = (part, of) => (of ? part / of : 0);
const pct = (part, of) => `${Math.round(100 * share(part, of))}%`;
const count = (value) => new Intl.NumberFormat('en-US').format(value);
const signed = (value) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value);
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// Players say these names, not the command.
const CALLED = ['EWGF', 'WGF', 'TGF', 'Hell Sweep'];
export const called = (move) => (CALLED.includes(move.name) ? move.name : move.command);
const nameOf = (move) => move.name || move.command;

// ---- Whose turn it is ----

// How often the player presses on (attack, throw or wave dash) with frames in hand and without them. The ends of the
// scale are left out: at 10 frames someone has a free hit.
const presses = (steps) => ({
  presses: total(steps, 'attack') + total(steps, 'throw') + total(steps, 'waveDash'),
  chances: total(steps, 'chances'),
});
const sides = (steps) => ({
  plus: presses(steps.filter(({ frames }) => frames > 0 && frames < 10)),
  minus: presses(steps.filter(({ frames }) => frames < 0 && frames > -10)),
});
// After the player's own move was blocked, and after the player blocked one.
export const turns = ({ movement, afterBlocked, afterBlocking }) =>
  movement ? { blocked: sides(afterBlocked), blocking: sides(afterBlocking) } : null;

// What one choice after a block does with the turn. Nothing at 0, where it is nobody's.
export function turnOf(frames, choice) {
  if (!frames) return '';
  if (choice === 'throw' || choice === 'waveDash' || choice.startsWith('attack')) return frames > 0 ? 'Keeps the turn' : 'Out of turn';
  if (['backdash', 'block', 'duck'].includes(choice)) return frames > 0 ? 'Gives up the turn' : 'Backs off';
  return choice.startsWith('side') ? (frames > 0 ? 'Steps on own turn' : 'Steps out') : '';
}

// Each of the player's own moves that was blocked at −9 to +9: the frames it left, how often an attack or a throw
// followed, and what came of those attacks.
export function pressing(all, row) {
  const frames = new Map(all.moves.map((move) => [named(move), move.onBlock]));
  return row.movesOnBlock
    .map((move) => ({
      command: move.command,
      name: move.name,
      frames: frames.get(named(move)) ?? null,
      chances: move.chances,
      attacks: move.attack + move.throw,
      ...outcome(move.attacks),
    }))
    .filter(({ frames: left, chances }) => left !== null && Math.abs(left) < 10 && chances >= HANDFUL)
    .sort((a, b) => b.chances - a.chances);
}
const rate = ({ attacks, chances }) => attacks / chances;
// The attack stopped before it came out most often, after one blocked move: at least 1 time in 5. `open` is how slow an
// attack can be and still stop it, at the delay it usually has.
export function stopped(all, row) {
  let worst = null;
  for (const move of pressing(all, row))
    for (const { command, results, open } of row.movesOnBlock.find((each) => named(each) === named(move)).attacks) {
      const of = ended(results);
      if (of < FEW || results.interrupted < of * 0.2 || (worst && results.interrupted <= worst.part)) continue;
      worst = { move, command, open, part: results.interrupted, of };
    }
  return worst;
}

// How many of an attack's uses the file knows the end of.
export const ended = (results) => (results ? ENDS.reduce((sum, end) => sum + results[end], 0) : 0);
// How often an attack landed, and how often it was stopped before it came out.
export const landed = (results) => results.counter + results.hit + results.traded;
// Some attacks, added up.
const outcome = (attacks) => {
  const known = attacks.map(({ results }) => results).filter(Boolean);
  return {
    of: add(known.map(ended)),
    landed: add(known.map(landed)),
    blocked: total(known, 'blocked'),
    interrupted: total(known, 'interrupted'),
  };
};
// What attacking without the turn comes to: for all of it, and for each blocked move, most interrupted first.
export function gambles(all, row) {
  const frames = new Map(all.moves.map((move) => [named(move), move.onBlock]));
  const moves = row.movesOnBlock
    .map((move) => ({ command: move.command, name: move.name, frames: frames.get(named(move)) ?? null, ...outcome(move.attacks) }))
    .filter(({ frames: left, of }) => left !== null && left < 0 && left > -10 && of)
    .sort((a, b) => b.interrupted - a.interrupted);
  return { moves, of: total(moves, 'of'), landed: total(moves, 'landed'), interrupted: total(moves, 'interrupted') };
}

// Two jabs of the same speed, where one leaves more frames: the plain one first, then the better one.
const JABS = { devil_jin: ['1', 'f+1'] };
// The single jabs that were blocked: how many were the better one. Null for a character without two, or from too few.
export function jabs(all, row) {
  const [plain, better] = (JABS[all.character] ?? []).map((command) => {
    const own = (list) => list.find((move) => move.command === command && !move.name);
    return { command, frames: own(all.moves)?.onBlock ?? null, blocked: own(row.movesOnBlock)?.chances ?? 0, move: own(row.movesOnBlock) };
  });
  if (!plain || plain.frames === null || better.frames === null || plain.blocked + better.blocked < HANDFUL) return null;
  return { plain, better, all: plain.blocked + better.blocked };
}

// ---- After a blocked move ----

// A move is followed by an attack as a habit where that is at least every second time.
const isHabit = (move) => rate(move) >= 0.5;
// What the player does next, as one of three plans. Being hit first is no plan.
const PLANS = [
  ['Attacks', ['attack', 'throw']],
  ['Moves', ['sidestepLeft', 'sidestepRight', 'sidewalkLeft', 'sidewalkRight', 'backdash', 'waveDash']],
  ['Guards', ['block', 'duck']],
];
// The two blocked moves that give the next action away most: the same plan at least 7 times in 10.
function tells(row, moves) {
  const found = moves
    .filter(({ chances }) => chances >= FEW)
    .map((move) => {
      const step = row.movesOnBlock.find((each) => named(each) === named(move));
      const plans = PLANS.map(([, keys]) => add(keys.map((key) => step[key])));
      return { move, plans, of: add(plans), plan: plans.indexOf(Math.max(...plans)) };
    });
  // How often each plan comes over all of them: the further a move is from that, the more it tells.
  const usual = PLANS.map((_, at) => share(add(found.map(({ plans }) => plans[at])), total(found, 'of')));
  return found
    .filter(({ plans, of, plan }) => plans[plan] >= of * 0.7)
    .map((each) => ({ ...each, more: each.plans[each.plan] - each.of * usual[each.plan] }))
    .sort((a, b) => b.more - a.more)
    .slice(0, 2);
}
// The three moves that show it: those that tell the most, then what an attack follows least and most.
function showing(told, moves) {
  const enough = moves.filter(({ chances, of }) => chances >= FEW && of >= HANDFUL);
  const [least] = enough.filter((move) => !isHabit(move)).sort((a, b) => rate(a) - rate(b));
  const picked = new Set(told.map(({ move }) => move).filter((move) => enough.includes(move)));
  if (least && ![...picked].some((move) => !isHabit(move))) picked.add(least);
  for (const move of enough) if (picked.size < 3 && isHabit(move)) picked.add(move);
  return [...picked].slice(0, 3).sort((a, b) => rate(b) - rate(a));
}

// ---- Can one answer cover it? ----

// The lows of each character met so far, from public move lists: beside throws, all that a standing guard does not stop.
const LOWS = {
  devil_jin: 'd+4|d+3|d/b+2|d/b+3|d/b+4|FC 3|FC 4|FC d/f+4|Hell Sweep|f,n,d,d/f+4|f,n,d,d/f+4,4|f,n,d,d/f+3|u+4,4|1+4,2,d+4|f,n,d,d/f+1,4|d/f+1+2,2|f,F+3,1,3',
  nina_williams: 'd+4|d+3|d/b+3|d/b+4|FC 3|FC 4|FC d/f+4|SS+4|d,d/f+4|d+3,2|d+3,4|d+4,1|d/b+4,3|3,3|3,3,2|4,3|4,3,2|1,4,3|1,2,1,4|d/f+1,2,1,4|d/f+3,2,1,4|d/f+3,2,d+3|u/f+4,3|b+3,4,4|u/f,d+3',
  heihachi_mishima: 'd+4|d+3|d/b+2|d/b+3|d/b+4|FC 3|FC 4|FC d/f+4|d,d/f+4|d/f+2+3|Hell Sweep|f,n,d,d/f+3|f,n,d,d/f+4|f,n,d,d/f+4,4|f,n,d,d/f+4,n,4|f,n,d,d/f+4,n,1|f,n,d,d/f+4,4,4',
  kazuya_mishima: 'd+4|d+3|d/b+3|d/b+4|FC 3|FC 4|FC d/f+4|Hell Sweep|f,n,d,d/f+4|f,n,d,d/f+4,4|f,n,d,d/f+4,1|1,2,4|u+4,4|b,b+2,2|f,n,d,d/f+1,4|b+3,1,4',
  ganryu: 'd/f+3|d+2|d+3|d/b+2|d/b+3|d/b+4|d/f+2+3|FC d+1|FC 3|FC 4|FC 1+2|FC d/f+3|d+2,2',
  paul_phoenix: 'd+4|d+3|d/b+3|d/b+4|FC 3|FC 4|FC d/f+1+2|SS+3|b+4|qcf+1+2|1,4|2,d+3|f+2,d+3|d+1,4|d+4,2|f,F+2,2|qcb+3',
};
// Tells whether an attack is a low, by its command or its name; null for a character without a list.
export function lowsOf(character) {
  const lows = LOWS[character]?.split('|');
  return lows ? (attack) => lows.includes(attack) : null;
}
// The attacks on the player's own turn, at +1 to +9 after a block either way: lows, throws and the rest, and how often
// they landed. What comes out of a wave dash is not known. Beside it, the same shares while the opponent is down.
export function covers(all, row) {
  const low = lowsOf(all.character);
  if (!low || !row.movement) return null;
  const own = [...row.afterBlocked, ...row.afterBlocking].filter(({ frames }) => frames > 0 && frames < 10);
  const attacks = own.flatMap((step) => step.attacks);
  const [lows, rest] = [true, false].map((want) => {
    const some = attacks.filter(({ command }) => low(command) === want);
    return { uses: total(some, 'uses'), ...outcome(some) };
  });
  // Each low added up, for the one that lands most.
  const each = [...new Set(attacks.map(({ command }) => command).filter(low))].map((command) => ({
    command,
    ...outcome(attacks.filter((attack) => attack.command === command)),
  }));
  const throws = total(own, 'throw');
  const thrown = new Set(row.throws.map(named));
  const over = row.moves.filter((move) => thrown.has(named(move)) || low(move.command) || low(move.name));
  return {
    lows,
    rest,
    throws,
    of: lows.uses + rest.uses + throws,
    best: each.filter(({ of }) => of >= HANDFUL).sort((a, b) => b.landed / b.of - a.landed / a.of)[0] ?? null,
    okizeme: { open: total(over, 'okizeme'), of: total(row.moves, 'okizeme') },
  };
}

// ---- Does being wrong cost? ----

// Both ways: the free punishes taken, big and small, and how often a block of the player's own move at −10 or worse got
// them hit back.
export function costs(row) {
  const free = punishes(row);
  const worst = row.afterBlocked?.at(-1);
  if (!free) return null;
  const { launch } = free;
  return {
    big: { part: launch.taken, of: launch.chances },
    small: { part: free.taken - launch.taken, of: free.chances - launch.chances },
    given: { part: worst?.hit ?? 0, of: worst?.chances ?? 0 },
  };
}

// ---- The gap ----

// The fastest attack from standing, in frames.
const JAB = 10;
// What the opponent needs to stop an attack that came as late as it usually did: "i13 stops it", and so does anything
// faster. '' where nothing is fast enough or the file does not say. It is about time alone: range decides the rest.
export const gap = (open) => (open >= JAB ? `i${open} stops it` : '');

// ---- Strings ----

// A command with more than one attack in it. Its last hit is counted as a combo whenever the ones before it land, so its
// uses outside combos are only the times it did not, and say nothing of how it does.
const isString = ({ command }) => command.split(',').filter((part) => /\d/.test(part)).length > 1;
// The same string without its last attack: "d/f+4" for "d/f+4,4".
function stemOf(command) {
  const parts = command.split(',').slice(0, -1);
  while (parts.length && !/\d/.test(parts.at(-1))) parts.pop();
  return parts.join(',');
}
// Strings that end at −10 or worse where stopping a hit earlier does not: how many of the blocked ones were finished,
// and how often that got hit back. Most hit back first.
export function finishes(all, row) {
  const known = (command) => all.moves.find((move) => move.command === command);
  return row.movesOnBlock
    .filter(isString)
    .map((move) => {
      const stem = stemOf(move.command);
      const through = row.movesOnBlock.filter(({ command }) => command === stem || command.startsWith(`${stem},`));
      return {
        command: move.command,
        stem,
        frames: known(move.command)?.onBlock ?? null,
        stop: known(stem)?.onBlock ?? null,
        uses: known(move.command)?.all ?? 0,
        finished: move.chances,
        hit: move.hit,
        // Every time the string got as far as the hit before, however it went on, and the times it ended there.
        through: total(through, 'chances'),
        stopped: total(through.filter(({ command }) => command === stem), 'chances'),
      };
    })
    .filter(({ frames, stop }) => frames !== null && frames <= -10 && stop !== null && stop > -10)
    .sort((a, b) => b.hit - a.hit || b.finished - a.finished);
}

// ---- What a blocked move costs ----

// Each of the player's moves that was blocked: its frames, how often it was blocked and hit back, and its uses outside
// combos, null for a string. Most hit back first.
export function prices(row, all = row) {
  const frames = new Map(all.moves.map((move) => [named(move), move.onBlock]));
  const uses = new Map(row.moves.map((move) => [named(move), move.all - move.combo]));
  return row.movesOnBlock
    .map((move) => ({
      command: move.command,
      name: move.name,
      frames: frames.get(named(move)) ?? null,
      uses: isString(move) ? null : uses.get(named(move)) ?? 0,
      blocked: move.chances,
      hit: move.hit,
    }))
    .sort((a, b) => b.hit - a.hit || b.blocked - a.blocked);
}

// ---- Punishes ----

// The moves blocked at −10 or worse that a punish could reach in time: how many were punished, and the same for the
// ones at −15 or worse.
export function punishes({ blockPunishes, afterBlocking }) {
  if (!blockPunishes?.games) return null;
  const taken = total(blockPunishes.rows, 'punished');
  const launch = blockPunishes.rows.at(-1);
  const free = afterBlocking?.find(({ frames }) => frames === 10);
  return {
    games: blockPunishes.games,
    taken,
    chances: taken + total(blockPunishes.rows, 'missed'),
    launch: { taken: launch.punished, chances: launch.punished + launch.missed },
    // How often an attack follows such a block at all, in time or not.
    answers: free?.chances >= FEW ? (free.attack + free.throw) / free.chances : null,
  };
}

// What launches from a block, by character. For one without a list a punish is only a punish.
const LAUNCHERS = { devil_jin: ['EWGF', 'WGF', 'TGF', 'ws+2', 'd+3+4'] };
export const launches = (character) => character in LAUNCHERS;
// From here on a launcher is fast enough, as in the last row of the block punishes.
const LAUNCH_FROM = -15;

// The opponents' moves at `from` or worse that the player blocked, and what came back: a launcher that landed in time,
// any other punish, an attack that was too late or did not reach, or none.
export function punishBook(all, row, from = LAUNCH_FROM) {
  const launch = LAUNCHERS[all.character] ?? [];
  return (row === all ? all.opponents : [row])
    .flatMap(({ character, movesBlocked }) =>
      movesBlocked.filter(({ outOfReach }) => !outOfReach).map((move) => {
        const landed = (attacks) => add(attacks.map(({ results }) => results?.punish ?? 0));
        const launched = landed(move.attacks.filter(({ command }) => launch.includes(command)));
        const punished = landed(move.attacks);
        return {
          character,
          command: move.command,
          name: move.name,
          frames: move.onBlock,
          blocked: move.chances,
          punished,
          launched,
          lighter: punished - launched,
          failed: move.attack + move.throw - punished,
          nothing: move.chances - move.attack - move.throw,
          usual: move.attacks.filter(({ results }) => results?.punish).sort((a, b) => b.results.punish - a.results.punish)[0] ?? null,
        };
      }),
    )
    .filter(({ frames, blocked }) => frames !== null && frames <= from && blocked >= 5)
    .sort((a, b) => b.blocked - a.blocked);
}

// ---- Sidesteps by opponent ----

const steps = ({ sidesteps }) => sidesteps.left + sidesteps.right;
// The side most often taken, and how often.
export function sideOf(right, of) {
  const toRight = right * 2 >= of;
  return { side: toRight ? 'right' : 'left', part: toRight ? right : of - right };
}

// ---- What changes against one opponent ----

// How one-sided the sidesteps are against each opponent, from the most to the right to the most to the left.
export const sidesByOpponent = (all) =>
  all.opponents
    .filter(({ movement, games }) => movement && games.counted >= FEW_GAMES && steps(movement) >= FEW)
    .map(({ character, movement }) => ({ character, right: movement.sidesteps.right, of: steps(movement) }))
    .sort((a, b) => b.right / b.of - a.right / a.of);

const PACES = [
  ['Backdashes a round', (moved) => moved.backdashes],
  ['Wave dashes a round', (moved) => moved.waveDashes],
  ['Sidesteps a round', steps],
];
function apart(a, of, b, from) {
  if (of < FEW || from < FEW) return 0;
  const p = (a + b) / (of + from);
  return p > 0 && p < 1 ? (a / of - b / from) / Math.sqrt(p * (1 - p) * (1 / of + 1 / from)) : 0;
}
// The clear differences from everyone else, clearest first: `here` and `usual` as written, `a` and `b` as bars.
export function changes(all, row) {
  const rest = without(all, row);
  const found = [];
  const put = (label, a, of, b, from) => {
    const z = Math.abs(apart(a, of, b, from));
    if (z >= SURE && Math.abs(a / of - b / from) >= 0.05)
      found.push({ label, here: pct(a, of), usual: pct(b, from), a: a / of, b: b / from, z });
  };
  if (row.movement && rest.movement) {
    const [now, usual] = [row.movement, rest.movement];
    const { side } = sideOf(now.sidesteps.right, steps(now));
    put(`Sidesteps ${side}`, now.sidesteps[side], steps(now), usual.sidesteps[side], steps(usual));
    if (now.rounds >= ROUNDS && usual.rounds >= ROUNDS)
      for (const [label, read] of PACES) {
        const [a, b] = [read(now) / now.rounds, read(usual) / usual.rounds];
        // The spread of a count is about its square root.
        const z = b ? Math.abs(a - b) / Math.sqrt(b / now.rounds + b / usual.rounds) : 0;
        if (b >= 0.5 && Math.abs(a / b - 1) >= PACE && z >= SURE)
          found.push({ label, here: a.toFixed(1), usual: b.toFixed(1), a: a / Math.max(a, b), b: b / Math.max(a, b), z });
      }
    const [t, u] = [turns(row).blocked, turns(rest).blocked];
    put('Attacks at minus', t.minus.presses, t.minus.chances, u.minus.presses, u.minus.chances);
    put('Attacks at plus', t.plus.presses, t.plus.chances, u.plus.presses, u.plus.chances);
    const [mine, others] = [row.afterBlocked.at(-1), rest.afterBlocked.at(-1)];
    put('Punished at −10 or worse', mine.hit, mine.chances, others.hit, others.chances);
  }
  const [p, q] = [punishes(row), punishes(rest)];
  if (p && q) put('Punishes taken', p.taken, p.chances, q.taken, q.chances);
  const broken = ({ throwBreaks }) => [total(Object.values(throwBreaks), 'broke'), total(Object.values(throwBreaks), 'chances')];
  put('Throws broken', ...broken(row), ...broken(rest));
  const [of, from] = [total(row.moves, 'neutral'), total(rest.moves, 'neutral')];
  const others = new Map(rest.moves.map((move) => [named(move), move.neutral]));
  for (const move of [...row.moves].sort((a, b) => b.neutral - a.neutral).slice(0, 8))
    put(`${called(move)} in neutral`, move.neutral, of, others.get(named(move)) ?? 0, from);
  return found.sort((a, b) => b.z - a.z);
}

// ---- The figures ----

// The few numbers that say most about each part of the game: `part` of `of`, or `pace`, so many a round over `rounds`.
// `player` is whose they are, since one opponent's counts carry that opponent's name. Null where nothing was counted.
const FIGURES = [
  ['offense', 'electrics', 'Electrics', (row, player) => {
    if (player.character !== 'devil_jin') return null;
    const fists = (name) => total(row.moves.filter((move) => move.name === name), 'neutral');
    return { part: fists('EWGF'), of: fists('EWGF') + fists('WGF') };
  }],
  ['offense', 'landed', 'Attacks landed at plus', (row, player) => {
    const cover = covers(player, row);
    return cover && { part: (cover.lows.landed ?? 0) + (cover.rest.landed ?? 0), of: cover.lows.of + cover.rest.of };
  }],
  ['offense', 'open', 'Lows and throws at plus', (row, player) => {
    const cover = covers(player, row);
    return cover && { part: cover.lows.uses + cover.throws, of: cover.of };
  }],
  ['offense', 'given', 'Punished on block', (row) => costs(row)?.given],
  ['defense', 'big', 'Punishes at −15 or worse', (row) => costs(row)?.big],
  ['defense', 'small', 'Punishes at −10 to −14', (row) => costs(row)?.small],
  ['defense', 'broke', 'Throws broken', ({ throwBreaks }) => {
    const rows = Object.values(throwBreaks);
    return { part: total(rows, 'broke'), of: total(rows, 'chances') };
  }],
  ['movement', 'side', 'Sidesteps to the right', ({ movement }) => movement && { part: movement.sidesteps.right, of: steps(movement) }],
  ['movement', 'steps', 'Sidesteps a round', ({ movement }) => movement && { pace: steps(movement), rounds: movement.rounds }],
  ['movement', 'backdashes', 'Backdashes a round', ({ movement }) => movement && { pace: movement.backdashes, rounds: movement.rounds }],
  ['movement', 'waveDashes', 'Wave dashes a round', ({ movement }) => movement?.waveDashes ? { pace: movement.waveDashes, rounds: movement.rounds } : null],
];
export function figures(row, player = row) {
  return FIGURES.flatMap(([view, key, title, read]) => {
    const found = read(row, player);
    return found && (found.of >= HANDFUL || found.rounds) ? [{ view, key, title, ...found }] : [];
  });
}
// Whether two of the same figure are clearly apart, by the same rules as `changes`.
export function clearlyApart(a, b) {
  if (a.rounds) {
    const [x, y] = [a.pace / a.rounds, b.pace / b.rounds];
    if (a.rounds < ROUNDS || b.rounds < ROUNDS || y < 0.5 || Math.abs(x / y - 1) < PACE) return false;
    return Math.abs(x - y) / Math.sqrt(y / a.rounds + y / b.rounds) >= SURE;
  }
  return Math.abs(apart(a.part, a.of, b.part, b.of)) >= SURE && Math.abs(a.part / a.of - b.part / b.of) >= 0.05;
}

// Who the ranked games against a character were mostly against: what changes there may be about that player, and not
// about the character. Nothing where no one player makes up more than half.
export function mostlyAgainst({ wins, losses, rival }) {
  const games = wins + losses;
  if (!rival || rival.games * 2 <= games) return '';
  return `${rival.games >= games ? 'only' : 'mostly'} against ${rival.name}`;
}

// ---- What the player leads with, mixes up and punishes ----

// The five most used moves, for the picture of them.
export function lead(all) {
  const used = total(all.moves, 'neutral');
  const top = [...all.moves].sort((a, b) => b.neutral - a.neutral).slice(0, 5);
  if (used < FEW || top.length < 2) return null;
  const fists = (name) => total(all.moves.filter((move) => move.name === name), 'neutral');
  const [electric, both] = [fists('EWGF'), fists('EWGF') + fists('WGF')];
  return {
    view: 'offense',
    title: 'Most used moves',
    text: top.slice(0, 3).map((move) => `${called(move)} ${pct(move.neutral, used)}`).join(', '),
    // Only Devil Jin's two fists are told apart for certain.
    electrics: all.character === 'devil_jin' && both >= FEW ? { part: electric, of: both } : null,
    moves: top.map((move) => ({ label: called(move), uses: move.neutral, of: used, onBlock: move.onBlock })),
  };
}

// How the player mixes it up and punishes: a title, its numbers in one line, the tab with the counts, and what its
// table shows. One is left out where there is too little to answer it.
export function questions(all, row = all) {
  const out = [];
  const moves = row.movesOnBlock ? pressing(all, row) : [];
  const told = tells(row, moves);
  const [blocked, tried] = [total(moves, 'blocked'), total(moves, 'of')];
  const see = showing(told, moves);
  if (see.length > 1 && tried >= 2 * FEW)
    out.push({
      view: 'offense',
      title: 'After blocked moves',
      text: `${pct(blocked, tried)} of attacks blocked`,
      see,
    });
  const cover = covers(all, row);
  if (cover && cover.of >= 2 * FEW) {
    const { lows, throws, of } = cover;
    out.push({
      view: 'offense',
      title: 'On plus frames',
      text: `Lows ${pct(lows.uses, of)}, throws ${pct(throws, of)}`,
      cover,
    });
  }
  const cost = costs(row);
  if (cost && cost.big.of + cost.small.of >= FEW) {
    out.push({
      view: 'defense',
      title: 'Block punishes',
      text: [['−15 or worse', cost.big], ['−10 to −14', cost.small]]
        .flatMap(([name, { part, of }]) => (of ? [`${pct(part, of)} at ${name}`] : []))
        .join(', '),
      cost,
    });
  }
  return out;
}
// The four for the strip on the Overview.
export const lines = (all) => [lead(all), ...questions(all)].filter(Boolean);

// ---- Weaknesses and strengths ----

const moveOf = (entry, one) => `${one ? '' : `${characterName(entry.character)}'s `}${nameOf(entry)}`;

// Each is a name, `part` of `of`, and the count behind it in a few words. Missed punishes and the player's own punished
// moves come first, then the rest. `row` can be one opponent's.
const MOST = 6;
export function practise(all, row) {
  return [freePunishes, ownPunishes, lateAttack, goLow, habit, outOfTurn, plainJabs, throwsIn]
    .map((find) => find(all, row))
    .filter(Boolean)
    .slice(0, MOST);
}

function freePunishes(all, row) {
  const free = punishes(row);
  if (!free || free.chances < FEW || free.taken / free.chances >= 0.7) return null;
  // The blocked move that goes unpunished most often.
  const [worst] = punishBook(all, row, -10)
    .filter(({ blocked, punished }) => blocked >= HANDFUL && punished / blocked < 0.5)
    .sort((a, b) => b.blocked - b.punished - (a.blocked - a.punished));
  return {
    view: 'defense',
    title: 'Missed punishes',
    part: free.chances - free.taken,
    of: free.chances,
    text: worst ? `${moveOf(worst, row !== all)} (${signed(worst.frames)}): ${count(worst.punished)} of ${count(worst.blocked)} punished` : '',
  };
}

function ownPunishes(all, row) {
  const given = costs(row)?.given;
  if (!given || given.part < HANDFUL) return null;
  return {
    view: 'offense',
    title: 'Punished on block',
    ...given,
    text: prices(row, all).filter(({ hit }) => hit >= 5).slice(0, 3).map(called).join(', '),
  };
}

// Lows on the player's own turn, where they are rare and land more than the rest.
function goLow(all, row) {
  const cover = covers(all, row);
  if (!cover || cover.of < 100 || cover.lows.of < HANDFUL) return null;
  const { lows, rest, throws, of } = cover;
  if (lows.uses + throws >= of * 0.1 || lows.landed / lows.of - share(rest.landed, rest.of) < 0.15) return null;
  return {
    view: 'offense',
    title: 'Lows on plus frames',
    part: lows.uses,
    of,
    text: `${count(lows.landed)} of ${count(lows.of)} landed`,
  };
}

// The blocked move after which an attack nearly always follows and many get blocked. Where the character's lows are
// known, how few of those attacks go past a standing guard.
function habit(all, row) {
  const [worst] = pressing(all, row)
    .filter((move) => move.of >= FEW && rate(move) >= 0.7 && move.blocked >= move.of * 0.35)
    .sort((x, y) => y.blocked - x.blocked);
  if (!worst) return null;
  const { attacks, throw: throws } = row.movesOnBlock.find((move) => named(move) === named(worst));
  const low = lowsOf(all.character);
  const lows = low ? total(attacks.filter(({ command }) => low(command)), 'uses') : 0;
  return {
    view: 'offense',
    title: `Attacks blocked after ${called(worst)}`,
    part: worst.blocked,
    of: worst.of,
    text: low ? `${count(lows + throws)} of ${count(worst.attacks)} were lows or throws` : '',
  };
}

// The attack that gets stopped most often after one blocked move.
function lateAttack(all, row) {
  const late = stopped(all, row);
  if (!late) return null;
  const slowest = gap(late.open);
  return {
    view: 'offense',
    part: late.part,
    of: late.of,
    title: `${nameOf(all.moves.find(({ command }) => command === late.command) ?? { command: late.command, name: '' })} interrupted after ${called(late.move)}`,
    text: slowest ? slowest : '',
  };
}

// Attacking at minus is only a problem where it is stopped more often than it lands.
function outOfTurn(all, row) {
  const risk = gambles(all, row);
  if (risk.interrupted < HANDFUL || risk.interrupted <= risk.landed) return null;
  const [worst] = risk.moves.filter(({ of }) => of >= HANDFUL);
  return {
    view: 'offense',
    title: 'Attacks interrupted at minus',
    part: risk.interrupted,
    of: risk.of,
    text: worst ? `${called(worst)} (${signed(worst.frames)}): ${count(worst.interrupted)} of ${count(worst.of)}` : '',
  };
}

function plainJabs(all, row) {
  const jab = jabs(all, row);
  if (!jab || jab.all < FEW || jab.plain.blocked < jab.all / 4) return null;
  const { plain, better } = jab;
  return {
    view: 'offense',
    title: `Blocked jabs that were ${plain.command}, not ${better.command}`,
    part: plain.blocked,
    of: jab.all,
    text: `${plain.command} is ${signed(plain.frames)}, ${better.command} is ${signed(better.frames)}`,
  };
}

function throwsIn(all, row) {
  const [grabbed, broke, late, wrong] = ['chances', 'broke', 'late', 'wrong'].map((key) => total(Object.values(row.throwBreaks), key));
  if (grabbed < HANDFUL || broke / grabbed >= 0.7) return null;
  return {
    view: 'defense',
    title: 'Throws not broken',
    part: grabbed - broke,
    of: grabbed,
    text: `Too late ${count(late)}, wrong button ${count(wrong)}`,
  };
}

export function works(all, row, book) {
  const out = [];
  const one = row !== all;
  const put = (view, title, part, of, text) => out.push({ view, title, part, of, text });
  // An unsafe move that opponents hardly ever answer.
  const [safe] = prices(row, all)
    .filter(({ frames, blocked, hit }) => frames !== null && frames <= -10 && blocked >= FEW && hit / blocked < 0.1)
    .sort((a, b) => b.blocked - a.blocked);
  if (safe) put('offense', `${nameOf(safe)} punished on block`, safe.hit, safe.blocked, `${signed(safe.frames)} on block`);
  // A string the player does finish, but hardly ever once it is blocked.
  const [stops] = finishes(all, row)
    .filter(({ uses, stopped, hit, through }) => uses >= FEW && through >= FEW && stopped >= through * 0.85 && hit < 5)
    .sort((a, b) => b.through - a.through);
  if (stops)
    put('offense', `${stops.command} stopped at ${stops.stem} on block`, stops.stopped, stops.through, `${stops.command} is ${signed(stops.frames)}`);
  // The punish that comes out most surely.
  const [best] = book
    .filter(({ blocked, launched }) => blocked >= HANDFUL && launched / blocked >= 0.6)
    .sort((a, b) => b.launched / b.blocked - a.launched / a.blocked || b.blocked - a.blocked);
  if (best) put('defense', `${moveOf(best, one)} launched on block`, best.launched, best.blocked, best.usual.command);
  const [[button, held]] = BREAKS.map((key) => [key, row.throwBreaks[key]]).sort(
    (a, b) => share(b[1].broke, b[1].chances) - share(a[1].broke, a[1].chances),
  );
  if (held.chances >= HANDFUL && held.broke / held.chances >= 0.5)
    put('defense', `Throw breaks: ${button}`, held.broke, held.chances, '');
  // Lows and throws over a downed opponent.
  const over = one ? null : covers(all, row)?.okizeme;
  if (over && over.of >= 100 && over.open >= over.of * 0.15)
    put('offense', 'Lows and throws in okizeme', over.open, over.of, '');
  return out;
}
