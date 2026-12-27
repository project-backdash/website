// <!-- check-allow: ranked -->
// What a character's counts add up to: what the player leads with, the three questions every guess has to pass, what
// changes against each opponent, and what to practise. Counts in, words and numbers out: no page here. Every line is
// worked out from the counts, so it holds for every player, and none is said from too few.
//
// The three questions: a guess is only real when they can't see it in time, no single answer covers it, and being wrong
// costs them. /guess/ is the long version.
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
// Two moves that leave the same frames and are followed in the least alike way, or null where none stand out.
export function twins(moves) {
  let best = null;
  const enough = moves.filter(({ chances }) => chances >= FEW);
  for (const [at, a] of enough.entries())
    for (const b of enough.slice(at + 1)) {
      if (a.frames !== b.frames) continue;
      const off = Math.abs(rate(a) - rate(b));
      if (off < 0.3 || Math.abs(apart(a.attacks, a.chances, b.attacks, b.chances)) < SURE) continue;
      if (!best || off > best.off) best = { off, pair: rate(a) >= rate(b) ? [a, b] : [b, a] };
    }
  return best?.pair ?? null;
}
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

// ---- Can they see it? ----

// A guess they expect gets blocked. A move is followed by an attack as a habit where that is at least every second time.
// `tells` is whether those attacks clearly get blocked more than the rest: not every player's do.
const isHabit = (move) => rate(move) >= 0.5;
export function expected(moves) {
  const [habit, rest] = [true, false].map((want) => {
    const some = moves.filter((move) => isHabit(move) === want);
    return { blocked: total(some, 'blocked'), of: total(some, 'of') };
  });
  if (habit.of < FEW || rest.of < FEW) return null;
  return { habit, rest, tells: apart(habit.blocked, habit.of, rest.blocked, rest.of) >= SURE };
}
export const blockedBy = ({ habit, rest, tells }) =>
  tells
    ? `Where an attack is the habit, ${pct(habit.blocked, habit.of)} get blocked. Where it isn’t, ${pct(rest.blocked, rest.of)}.`
    : `${pct(habit.blocked + rest.blocked, habit.of + rest.of)} of attacks after a blocked move get blocked.`;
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
// "Attacks after f+1, moves after 1,1".
const habitsIn = (told) =>
  PLANS.map(([name], at) => [name, told.filter(({ plan }) => plan === at).map(({ move }) => called(move))])
    .filter(([, after]) => after.length)
    .map(([name, after], at) => `${at ? name.toLowerCase() : name} after ${list(after)}`)
    .join(', ');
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
    put('Presses on at minus', t.minus.presses, t.minus.chances, u.minus.presses, u.minus.chances);
    put('Presses on at plus', t.plus.presses, t.plus.chances, u.plus.presses, u.plus.chances);
    const [mine, others] = [row.afterBlocked.at(-1), rest.afterBlocked.at(-1)];
    put('Hit back at −10 or worse', mine.hit, mine.chances, others.hit, others.chances);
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

// Who the ranked games against a character were mostly against: what changes there may be about that player, and not
// about the character. Nothing where no one player makes up more than half.
export function mostlyAgainst({ wins, losses, rival }) {
  const games = wins + losses;
  if (!rival || rival.games * 2 <= games) return '';
  return `${rival.games >= games ? 'only' : 'mostly'} against ${rival.name}`;
}

// ---- What the player leads with, and the three questions ----

// The five most used moves, for the picture of them.
export function lead(all) {
  const used = total(all.moves, 'neutral');
  const top = [...all.moves].sort((a, b) => b.neutral - a.neutral).slice(0, 5);
  if (used < FEW || top.length < 2) return null;
  const fists = (name) => total(all.moves.filter((move) => move.name === name), 'neutral');
  const [electric, both] = [fists('EWGF'), fists('EWGF') + fists('WGF')];
  const first = called(top[0]);
  // Only Devil Jin's two fists are told apart for certain.
  const sure = all.character === 'devil_jin' && both >= FEW;
  const name = first === 'EWGF' ? (sure ? 'electrics' : 'wind god fists') : ['1', '2'].includes(first) ? 'jabs' : nameOf(top[0]);
  return {
    view: 'offense',
    title: `Leads with ${name}`,
    text: sure
      ? `${pct(electric, both)} of wind god fists come out electric.`
      : `${first} is ${pct(top[0].neutral, used)} of neutral moves, then ${called(top[1])} at ${pct(top[1].neutral, used)}.`,
    moves: top.map((move) => ({ label: called(move), uses: move.neutral, of: used, onBlock: move.onBlock })),
  };
}

// The answers to the three questions: a title, the sentence behind it, the tab with the counts, and what its
// picture shows. One is left out where there is too little to answer it.
export function questions(all, row = all) {
  const out = [];
  const moves = row.movesOnBlock ? pressing(all, row) : [];
  const [told, guard] = [tells(row, moves), expected(moves)];
  const see = showing(told, moves);
  if (see.length > 1 && guard)
    out.push({
      view: 'offense',
      title: habitsIn(told) || 'No plain habits',
      text: blockedBy(guard),
      see,
    });
  const cover = covers(all, row);
  if (cover && cover.of >= 2 * FEW) {
    const { lows, rest, throws, of } = cover;
    const often = (lows.uses + throws) / of;
    out.push({
      view: 'offense',
      title: often < 0.1 ? 'Rarely goes low on own turn' : often < 0.2 ? 'Goes low now and then' : 'Mixes in lows and throws',
      text:
        lows.of >= HANDFUL && rest.of >= FEW
          ? `On own turn lows land ${pct(lows.landed, lows.of)}, highs and mids ${pct(rest.landed, rest.of)}.`
          : `${pct(rest.uses, of)} of attacks on own turn can be blocked standing.`,
      cover,
    });
  }
  const cost = costs(row);
  if (cost && cost.big.of + cost.small.of >= FEW) {
    const [big, small] = [cost.big, cost.small].map(({ part, of }) => share(part, of));
    out.push({
      view: 'defense',
      title:
        big >= 0.6 && small >= 0.6 ? 'Makes them pay' : big < 0.5 && small < 0.4 ? 'Lets punishes go' : small < 0.4 ? 'Lets small punishes go' : 'Takes some punishes',
      text: `Punishes ${pct(cost.big.part, cost.big.of)} of blocks at −15 or worse and ${pct(cost.small.part, cost.small.of)} at −10 to −14.`,
      cost,
    });
  }
  return out;
}
// The four for the strip on the Overview.
export const lines = (all) => [lead(all), ...questions(all)].filter(Boolean);

// ---- What to practise, and what already works ----

const moveOf = (entry, one) => `${one ? '' : `${characterName(entry.character)}'s `}${nameOf(entry)}`;

// Free damage first, since it needs no read, and the most frequent of it on top. Then the attack that gets stopped, what a
// standing guard covers and the habit that gets blocked. Then the rest by times a game. Each has `often`, times a game, or `part` of
// `of`. `row` can be one opponent's.
const MOST = 6;
export function practise(all, row) {
  const byGame = (items) => items.filter(Boolean).sort((a, b) => b.often - a.often);
  return [
    ...byGame([freePunishes(all, row), ownPunishes(all, row)]),
    ...[lateAttack(all, row), goLow(all, row), habit(all, row)].filter(Boolean),
    ...byGame([outOfTurn(all, row), plainJabs(all, row), throwsIn(row)]),
  ].slice(0, MOST);
}

function freePunishes(all, row) {
  const free = punishes(row);
  if (!free || free.chances < FEW || free.taken / free.chances >= 0.7) return null;
  const missed = free.chances - free.taken;
  const small = missed - (free.launch.chances - free.launch.taken);
  const late = free.answers !== null && free.answers - free.taken / free.chances >= 0.25;
  // The blocked move that goes unpunished most often.
  const [worst] = punishBook(all, row, -10)
    .filter(({ blocked, punished }) => blocked >= HANDFUL && punished / blocked < 0.5)
    .sort((a, b) => b.blocked - b.punished - (a.blocked - a.punished));
  return {
    free: true,
    view: 'defense',
    often: missed / free.games,
    title: late ? 'Punish faster' : 'Punish more',
    text:
      `${count(missed)} of ${count(free.chances)} blocks at −10 or worse went unpunished, ${count(small)} of them at −10 to −14.` +
      (late ? ` An attack followed ${Math.round(100 * free.answers)}% of the time, so many were too slow or too late.` : ''),
    start: worst
      ? `Start with ${moveOf(worst, row !== all)} (${signed(worst.frames)}): punished ${count(worst.punished)} of ${count(worst.blocked)} times${worst.usual ? `, mostly with ${worst.usual.command}` : ''}.`
      : '',
  };
}

function ownPunishes(all, row) {
  const moves = prices(row, all);
  const hits = total(moves, 'hit');
  if (!row.movement || hits < HANDFUL) return null;
  const top = [];
  for (const move of moves) {
    if (top.length === 3 || move.hit < 5 || total(top, 'hit') >= hits * 0.66) break;
    top.push(move);
  }
  if (total(top, 'hit') < HANDFUL) return null;
  // The last hit of a string is the easiest to hold back; where that would save little, the single move that costs most.
  const endings = finishes(all, row);
  const spare = total(endings, 'hit');
  const single = top.find(({ uses, hit }) => uses >= HANDFUL && hit <= uses);
  return {
    free: true,
    view: 'offense',
    often: total(top, 'hit') / row.movement.games,
    title: 'Get punished less',
    text: `${list(top.map(called))} ${top.length > 1 ? 'are' : 'is'} ${pct(total(top, 'hit'), hits)} of the ${count(hits)} times a blocked move got hit back.`,
    start:
      spare >= HANDFUL
        ? `Start with strings: ${count(spare)} came after one that could have stopped a hit earlier${endings[0].hit < spare ? `, ${count(endings[0].hit)} of them ${endings[0].command}` : ''}.`
        : single
          ? `Start with ${called(single)}${single.frames === null ? '' : ` (${signed(single.frames)})`}: hit back on ${count(single.hit)} of ${count(single.uses)} uses.`
          : '',
  };
}

// Lows on the player's own turn, where they are rare and land more than the rest.
function goLow(all, row) {
  const cover = covers(all, row);
  if (!cover || cover.of < 100 || cover.lows.of < HANDFUL) return null;
  const { lows, rest, throws, of, best } = cover;
  if (lows.uses + throws >= of * 0.1 || lows.landed / lows.of - share(rest.landed, rest.of) < 0.15) return null;
  return {
    view: 'offense',
    part: lows.uses,
    of,
    title: 'Go low more on own turn',
    text: `Lows land ${pct(lows.landed, lows.of)} there (${count(lows.landed)} of ${count(lows.of)}), highs and mids ${pct(rest.landed, rest.of)}.`,
    start: best ? `Start with ${best.command}: ${count(best.landed)} of ${count(best.of)} landed.` : '',
  };
}

// The blocked move after which the opponent has learnt to guard: an attack nearly always follows and many get blocked.
// Where hardly any of them is a low or a throw, that is the way past the guard.
function habit(all, row) {
  const [worst] = pressing(all, row)
    .filter((move) => move.of >= FEW && rate(move) >= 0.7 && move.blocked >= move.of * 0.35)
    .sort((x, y) => y.blocked - x.blocked);
  if (!worst) return null;
  const { attacks, throw: throws } = row.movesOnBlock.find((move) => named(move) === named(worst));
  const said = { view: 'offense', part: worst.blocked, of: worst.of, title: `Mix up after ${called(worst)}` };
  const text = `An attack follows ${pct(worst.attacks, worst.chances)} of the time and ${pct(worst.blocked, worst.of)} get blocked.`;
  const low = lowsOf(all.character);
  const lows = low ? total(attacks.filter(({ command }) => low(command)), 'uses') : null;
  if (lows !== null && lows + throws < worst.attacks * 0.1)
    return { ...said, text, start: `Throw or go low: only ${count(lows + throws)} of ${count(worst.attacks)} were a throw or a low.` };
  // Another attack that already lands more there than the usual one.
  const known = attacks
    .map(({ command, results }) => ({ command, of: ended(results), part: results ? landed(results) : 0 }))
    .filter(({ of }) => of >= HANDFUL);
  const [other] = known.filter(({ of, part }) => part / of >= known[0].part / known[0].of + 0.15).sort((x, y) => y.part / y.of - x.part / x.of);
  return {
    ...said,
    text,
    start: other
      ? `${other.command} landed ${count(other.part)} of ${count(other.of)} there, ${known[0].command} ${count(known[0].part)} of ${count(known[0].of)}.`
      : `${worst.frames > 0 ? 'Step or wait' : 'Back off'} sometimes.`,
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
    title: `${nameOf(all.moves.find(({ command }) => command === late.command) ?? { command: late.command, name: '' })} gets stopped after ${called(late.move)}`,
    text: slowest ? `At its usual delay, ${slowest}.` : '',
  };
}

// Attacking at minus is only a problem where it is stopped more often than it lands.
function outOfTurn(all, row) {
  const risk = gambles(all, row);
  if (!row.movement || risk.interrupted < HANDFUL || risk.interrupted <= risk.landed) return null;
  const [worst] = risk.moves.filter(({ of }) => of >= HANDFUL);
  return {
    view: 'offense',
    often: risk.interrupted / row.movement.games,
    title: 'Press on less at minus',
    text: `${count(risk.interrupted)} of ${count(risk.of)} attacks at minus were interrupted and ${count(risk.landed)} landed.`,
    start: worst ? `Start with ${called(worst)} (${signed(worst.frames)}): ${count(worst.interrupted)} of ${count(worst.of)} interrupted.` : '',
  };
}

function plainJabs(all, row) {
  const jab = jabs(all, row);
  if (!row.movement || !jab || jab.all < FEW || jab.plain.blocked < jab.all / 4) return null;
  const { plain, better } = jab;
  const [next] = plain.move.attacks;
  const same = next && better.move?.attacks.find(({ command }) => command === next.command);
  return {
    view: 'offense',
    often: plain.blocked / row.movement.games,
    title: `Make the jab ${better.command}`,
    text: `${count(plain.blocked)} of ${count(jab.all)} blocked single jabs were ${plain.command} (${signed(plain.frames)}), not ${better.command} (${signed(better.frames)}).`,
    start: same && next.open > same.open && next.open >= JAB ? `An i${next.open} attack stops ${next.command} after ${plain.command}. After ${better.command} ${same.open >= JAB ? `it takes i${same.open}` : 'nothing does'}.` : '',
  };
}

function throwsIn(row) {
  const held = Object.values(row.throwBreaks);
  const [grabbed, broke, late, wrong] = ['chances', 'broke', 'late', 'wrong'].map((key) => total(held, key));
  if (grabbed < HANDFUL || broke / grabbed >= 0.7) return null;
  const through = grabbed - broke;
  const [button, worst] = BREAKS.map((key) => [key, row.throwBreaks[key]])
    .filter(([, each]) => each.chances >= HANDFUL)
    .sort((a, b) => a[1].broke / a[1].chances - b[1].broke / b[1].chances)[0] ?? [];
  return {
    view: 'defense',
    often: through / row.games.counted,
    // Too late and the wrong button are two different things to work on: one was read, the other guessed.
    title: late >= 1.5 * wrong ? 'Break throws sooner' : wrong >= 1.5 * late ? 'Read throws better' : 'Break more throws',
    text: `${count(through)} of ${count(grabbed)} got through: ${count(late)} with the right button too late, ${count(wrong)} with the wrong one.`,
    start: worst ? `Start with ${button} throws: ${count(worst.broke)} of ${count(worst.chances)} broken.` : '',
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
  if (safe) put('offense', `${nameOf(safe)} goes unanswered`, safe.hit, safe.blocked, `Hit back when blocked, though it is ${signed(safe.frames)}.`);
  // A string the player does finish, but hardly ever once it is blocked.
  const [stops] = finishes(all, row)
    .filter(({ uses, stopped, hit, through }) => uses >= FEW && through >= FEW && stopped >= through * 0.85 && hit < 5)
    .sort((a, b) => b.through - a.through);
  if (stops)
    put('offense', `Stops at ${stops.stem} when blocked`, stops.stopped, stops.through, `Stopped before ${stops.command}, which is ${signed(stops.frames)}.`);
  // The punish that comes out most surely.
  const [best] = book
    .filter(({ blocked, launched }) => blocked >= HANDFUL && launched / blocked >= 0.6)
    .sort((a, b) => b.launched / b.blocked - a.launched / a.blocked || b.blocked - a.blocked);
  if (best) put('defense', `Launches ${moveOf(best, one)}`, best.launched, best.blocked, `Launched when blocked, mostly with ${best.usual.command}.`);
  const [[button, held]] = BREAKS.map((key) => [key, row.throwBreaks[key]]).sort(
    (a, b) => share(b[1].broke, b[1].chances) - share(a[1].broke, a[1].chances),
  );
  if (held.chances >= HANDFUL && held.broke / held.chances >= 0.5)
    put('defense', `Breaks ${button} throws`, held.broke, held.chances, 'Broken. A blind guess gets one in three.');
  // Lows and throws over a downed opponent, who then has to guess.
  const over = one ? null : covers(all, row)?.okizeme;
  if (over && over.of >= 100 && over.open >= over.of * 0.15)
    put('offense', 'Goes low in okizeme', over.open, over.of, 'Lows and throws while the opponent is down, so standing guard is a guess.');
  return out;
}
