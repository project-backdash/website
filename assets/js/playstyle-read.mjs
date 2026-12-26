// <!-- check-allow: ranked -->
// What a character's counts add up to: the four lines that say how the player plays, which moves get punished, which
// punishes go by, what changes against each opponent, and what to practise. Counts in, words and numbers out: no page
// here. Every line is worked out from the counts, so it holds for every player, and none is said from too few.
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

const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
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

// Each of the player's own moves that was blocked at −9 to +9: the frames it left and how often the player pressed on.
export function pressing(all, row) {
  const frames = new Map(all.moves.map((move) => [named(move), move.onBlock]));
  return row.movesOnBlock
    .map((move) => ({ command: move.command, name: move.name, frames: frames.get(named(move)) ?? null, ...presses([move]) }))
    .filter(({ frames: left, chances }) => left !== null && Math.abs(left) < 10 && chances >= HANDFUL)
    .sort((a, b) => b.chances - a.chances);
}
const rate = ({ presses: part, chances }) => part / chances;
// Two moves that leave the same frames and are followed in the least alike way, or null where none stand out.
export function twins(moves) {
  let best = null;
  const enough = moves.filter(({ chances }) => chances >= FEW);
  for (const [at, a] of enough.entries())
    for (const b of enough.slice(at + 1)) {
      if (a.frames !== b.frames) continue;
      const off = Math.abs(rate(a) - rate(b));
      if (off < 0.3 || Math.abs(apart(a.presses, a.chances, b.presses, b.chances)) < SURE) continue;
      if (!best || off > best.off) best = { off, pair: rate(a) >= rate(b) ? [a, b] : [b, a] };
    }
  return best?.pair ?? null;
}
// The move most often pressed on after without the turn, where that is the usual choice after it.
export const leak = (moves) =>
  moves
    .filter((move) => move.frames < 0 && move.chances >= FEW && rate(move) >= 0.55)
    .sort((a, b) => b.presses - a.presses)[0] ?? null;

// How many of an attack's uses the file knows the end of.
export const ended = (results) => (results ? ENDS.reduce((sum, end) => sum + results[end], 0) : 0);
// How often an attack landed, and how often it was stopped before it came out.
export const landed = (results) => results.counter + results.hit + results.traded;
// The attacks after one blocked move, added up.
export const outcome = (attacks) => {
  const known = attacks.map(({ results }) => results).filter(Boolean);
  const add = (read) => known.reduce((sum, results) => sum + read(results), 0);
  return { of: add(ended), landed: add(landed), interrupted: add((results) => results.interrupted) };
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

// The opponents' moves at −15 or worse that the player blocked, and what came back: a launcher that landed in time, any
// other punish, an attack that was too late or did not reach, or none.
export function punishBook(all, row) {
  const launch = LAUNCHERS[all.character] ?? [];
  return (row === all ? all.opponents : [row])
    .flatMap(({ character, movesBlocked }) =>
      movesBlocked.filter(({ outOfReach }) => !outOfReach).map((move) => {
        const landed = (attacks) => attacks.reduce((sum, { results }) => sum + (results?.punish ?? 0), 0);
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
    .filter(({ frames, blocked }) => frames !== null && frames <= LAUNCH_FROM && blocked >= 5)
    .sort((a, b) => b.blocked - a.blocked);
}

// ---- Sidesteps by opponent ----

const steps = ({ sidesteps }) => sidesteps.left + sidesteps.right;
// The side most often taken, and how often.
export function sideOf(right, of) {
  const toRight = right * 2 >= of;
  return { side: toRight ? 'right' : 'left', part: toRight ? right : of - right };
}
export const sidesByOpponent = (all) =>
  all.opponents
    .filter(({ movement, games }) => movement && games.counted >= FEW_GAMES && steps(movement) >= FEW)
    .map(({ character, movement }) => ({ character, right: movement.sidesteps.right, of: steps(movement) }))
    .sort((a, b) => b.right / b.of - a.right / a.of);

// ---- What changes against one opponent ----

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

// ---- The four lines ----

// `view` is the tab with the counts behind a line; `moves`, `turn`, `free` or `sides` is what its picture shows.
export function lines(all) {
  const out = [];
  const used = total(all.moves, 'neutral');
  const top = [...all.moves].sort((a, b) => b.neutral - a.neutral).slice(0, 5);
  if (used >= FEW && top.length > 1) {
    const fists = (name) => total(all.moves.filter((move) => move.name === name), 'neutral');
    const [electric, both] = [fists('EWGF'), fists('EWGF') + fists('WGF')];
    const lead = called(top[0]);
    // Only Devil Jin's two fists are told apart for certain.
    const sure = all.character === 'devil_jin' && both >= FEW;
    const name = lead === 'EWGF' ? (sure ? 'electrics' : 'wind god fists') : ['1', '2'].includes(lead) ? 'jabs' : nameOf(top[0]);
    out.push({
      view: 'offense',
      title: `Leads with ${name}`,
      text: sure
        ? `${pct(electric, both)} of wind god fists come out electric.`
        : `${lead} is ${pct(top[0].neutral, used)} of neutral moves, then ${called(top[1])} at ${pct(top[1].neutral, used)}.`,
      moves: top.map((move) => ({ label: called(move), uses: move.neutral, of: used, onBlock: move.onBlock })),
    });
  }
  const turn = turns(all)?.blocked;
  if (turn && turn.minus.chances >= FEW && turn.plus.chances >= FEW) {
    const [own, not] = [share(turn.plus.presses, turn.plus.chances), share(turn.minus.presses, turn.minus.chances)];
    const worst = leak(pressing(all, all));
    const title =
      not >= 0.35
        ? own >= 0.65 ? 'Keeps attacking' : 'Attacks out of turn'
        : own >= 0.65
          ? not < 0.2 ? 'Plays by the frames' : 'Keeps the turn'
          : own < 0.45 ? 'Backs off when blocked' : 'Picks when to press on';
    out.push({
      view: 'offense',
      title,
      text:
        `Presses on after ${pct(turn.minus.presses, turn.minus.chances)} of blocks at minus` +
        (worst ? `, and ${pct(worst.presses, worst.chances)} after ${called(worst)} (${signed(worst.frames)}).` : '.'),
      turn,
    });
  }
  const free = punishes(all);
  if (free && free.chances >= FEW) {
    const rate = free.taken / free.chances;
    out.push({
      view: 'defense',
      title: rate >= 0.6 ? 'Takes punishes' : rate >= 0.4 ? 'Takes some punishes' : 'Lets punishes go',
      text: `${count(free.taken)} of ${count(free.chances)} chances taken after a block.`,
      free,
    });
  }
  if (all.movement && steps(all.movement) >= FEW) {
    const by = sidesByOpponent(all);
    const [most, least] = [by[0], by.at(-1)];
    const wide = by.length > 1 && most.right / most.of - least.right / least.of >= 0.35;
    const whole = { character: null, right: all.movement.sidesteps.right, of: steps(all.movement) };
    const { side, part } = sideOf(whole.right, whole.of);
    const said = ({ character, right, of }) => `${pct(right, of)} against ${characterName(character)}`;
    out.push({
      view: 'movement',
      title: wide ? 'Steps by matchup' : part / whole.of >= 0.6 ? `Steps ${side}` : 'Steps both ways',
      text: wide ? `Goes right ${said(most)}, ${said(least)}.` : `${pct(part, whole.of)} of ${count(whole.of)} sidesteps go ${side}.`,
      // The most one-sided opponents of each side.
      sides: wide ? (by.length <= 4 ? by : [by[0], by[1], by.at(-2), by.at(-1)]) : [whole],
    });
  }
  return out;
}

// ---- What to practise, and what already works ----

const moveOf = (entry, one) => `${one ? '' : `${characterName(entry.character)}'s `}${nameOf(entry)}`;

// The most frequent first, by times a game, so a rare problem never outranks a common one. `row` can be one opponent's.
export function practise(all, row, book) {
  const out = [];
  const one = row !== all;
  const free = punishes(row);
  // The launch punishes, or every punish where there were too few of those to judge.
  const [from, { taken, chances }] = free && free.launch.chances < FEW ? ['−10', free] : ['−15', free?.launch ?? {}];
  if (free && chances >= FEW && taken / chances < 0.7) {
    const missed = chances - taken;
    // The move that went without a launcher most often.
    const [worst] = launches(all.character)
      ? book.filter(({ blocked, launched }) => blocked >= HANDFUL && launched / blocked < 0.5)
          .sort((a, b) => b.blocked - b.launched - (a.blocked - a.launched))
      : [];
    const late = free.answers !== null && free.answers - free.taken / free.chances >= 0.25;
    out.push({
      view: 'defense',
      often: missed / free.games,
      title: late ? 'Punish faster' : 'Punish more',
      text:
        `${count(missed)} of ${count(chances)} blocks at ${from} or worse went unpunished.` +
        (late ? ` An attack followed ${Math.round(100 * free.answers)}% of blocks at −10 or worse, so many came too late.` : ''),
      start: worst ? `Start with ${moveOf(worst, one)} (${signed(worst.frames)}): launched ${count(worst.launched)} of ${count(worst.blocked)} times.` : '',
    });
  }
  const costs = prices(row, all);
  const hits = total(costs, 'hit');
  if (row.movement && hits >= HANDFUL) {
    const top = [];
    for (const move of costs) {
      if (top.length === 3 || move.hit < 5 || total(top, 'hit') >= hits * 0.66) break;
      top.push(move);
    }
    // The last hit of a string is the easiest to hold back; where that would save little, the single move that costs most.
    const endings = finishes(all, row);
    const spare = total(endings, 'hit');
    const single = top.find(({ uses, hit }) => uses >= HANDFUL && hit <= uses);
    if (total(top, 'hit') >= HANDFUL)
      out.push({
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
      });
  }
  // Pressing on at minus is only a problem where it is stopped more often than it lands.
  const risk = gambles(all, row);
  if (row.movement && risk.interrupted >= HANDFUL && risk.interrupted > risk.landed) {
    const [worst] = risk.moves.filter(({ of }) => of >= HANDFUL);
    out.push({
      view: 'offense',
      often: risk.interrupted / row.movement.games,
      title: 'Press on less at minus',
      text: `${count(risk.interrupted)} of ${count(risk.of)} attacks at minus were interrupted and ${count(risk.landed)} landed.`,
      start: worst ? `Start with ${called(worst)} (${signed(worst.frames)}): ${count(worst.interrupted)} of ${count(worst.of)} interrupted.` : '',
    });
  }
  const jab = jabs(all, row);
  if (row.movement && jab && jab.all >= FEW && jab.plain.blocked >= jab.all / 4) {
    const { plain, better } = jab;
    const [next] = plain.move.attacks;
    const same = next && better.move?.attacks.find(({ command }) => command === next.command);
    out.push({
      view: 'offense',
      often: plain.blocked / row.movement.games,
      title: `Make the jab ${better.command}`,
      text:
        `${count(plain.blocked)} of ${count(jab.all)} blocked single jabs were ${plain.command} (${signed(plain.frames)}), not ${better.command} (${signed(better.frames)}).`,
      start: same && next.open > same.open && next.open >= JAB ? `An i${next.open} attack stops ${next.command} after ${plain.command}. After ${better.command} ${same.open >= JAB ? `it takes i${same.open}` : 'nothing does'}.` : '',
    });
  }
  const held = Object.values(row.throwBreaks);
  const [grabbed, broke, late, wrong] = ['chances', 'broke', 'late', 'wrong'].map((key) => total(held, key));
  if (grabbed >= HANDFUL && broke / grabbed < 0.7) {
    const through = grabbed - broke;
    const [button, worst] = BREAKS.map((key) => [key, row.throwBreaks[key]])
      .filter(([, each]) => each.chances >= HANDFUL)
      .sort((a, b) => a[1].broke / a[1].chances - b[1].broke / b[1].chances)[0] ?? [];
    out.push({
      view: 'defense',
      often: through / row.games.counted,
      // Too late and the wrong button are two different things to work on.
      title: late >= 1.5 * wrong ? 'Break throws sooner' : wrong >= 1.5 * late ? 'Read throws better' : 'Break more throws',
      text: `${count(through)} of ${count(grabbed)} got through: ${count(late)} with the right button too late, ${count(wrong)} with the wrong one.`,
      start: worst ? `Start with ${button} throws: ${count(worst.broke)} of ${count(worst.chances)} broken.` : '',
    });
  }
  return out.sort((a, b) => b.often - a.often);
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
  return out;
}
