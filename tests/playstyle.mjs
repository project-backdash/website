// Checks the playstyle rules against a playstyle file, without a browser.
// Site imports are made relative in a temporary copy.
//   node tests/playstyle.mjs [playstyle.json]
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const folder = 'assets/js';
const [file = 'assets/playstyle/deesam.json'] = process.argv.slice(2);
const copy = mkdtempSync(join(tmpdir(), 'playstyle-'));
for (const name of readdirSync(folder).filter((each) => each.endsWith('.mjs')))
  writeFileSync(join(copy, name), readFileSync(join(folder, name), 'utf8').replace(/'\/assets\/js\/([\w-]+\.mjs)(\?v=[0-9a-f]+)?'/g, "'./$1'"));
const { readPlaystyle, STEPS, BLOCKS, BREAKS, ACTIONS } = await import(pathToFileURL(join(copy, 'playstyle-data.mjs')));
const read = await import(pathToFileURL(join(copy, 'playstyle-read.mjs')));

let passed = 0;
const failed = [];
const check = (name, good, seen = '') => (good ? (passed += 1) : failed.push(`${name} ${seen}`));

// ---- Made-up counts, to hold the rules at their edges ----
const none = Object.fromEntries(ACTIONS.map((key) => [key, 0]));
const did = (counts) => ({ ...none, ...counts, chances: Object.values(counts).reduce((a, b) => a + b, 0), attacks: [] });
const steps = (plus, minus) => STEPS.map((frames) => ({ frames, ...did(frames === 5 ? plus : frames === -5 ? minus : {}) }));
const player = ({ plus = {}, minus = {}, right = 50, punished = 0, missed = 0, character = 'nina_williams' } = {}) => ({
  character, games: { counted: 40, total: null, since: null }, rounds: 100,
  moves: [['1', '', 60, 1], ['d/f+1', '', 40, -2]].map(([command, name, neutral, onBlock]) => ({ command, name, onBlock, neutral, okizeme: 0, combo: 0, wakeUp: 0, unknown: 0, all: neutral })),
  throws: [], opponents: [], movesOnBlock: [], movesBlocked: [],
  throwBreaks: Object.fromEntries(BREAKS.map((key) => [key, { broke: 0, late: 0, wrong: 0, noPress: 0, chances: 0 }])),
  blockPunishes: { games: 40, rows: BLOCKS.map((frames) => ({ frames, punished: frames === 15 ? punished : 0, missed: frames === 15 ? missed : 0, responses: [] })) },
  movement: { games: 40, rounds: 100, backdashes: 100, waveDashes: 0, sidesteps: { left: 100 - right, right }, sidewalks: { left: 0, right: 0 }, backdashChains: [100], waveDashChains: [] },
  afterBlocked: steps(plus, minus), afterBlocking: steps({}, {}),
});
const titles = (made) => read.lines(player(made)).map(({ title }) => title);
check('lets punishes go', titles({ punished: 10, missed: 30 }).includes('Lets punishes go'));
check('nothing said of punishes from 29', titles({ punished: 9, missed: 20 }).every((title) => !/punish/i.test(title)));
check('jabs have a name', titles().includes('Leads with jabs'));
check('whose turn', read.turnOf(1, 'backdash') === 'Gives up the turn' && read.turnOf(-5, 'attack 1') === 'Out of turn' && read.turnOf(0, 'attack') === '');
const met = (wins, losses, games) => read.mostlyAgainst({ wins, losses, rival: games === null ? null : { name: 'Ann', games } });
check('only, mostly and neither', met(6, 4, 10) === 'only against Ann' && met(6, 4, 6) === 'mostly against Ann' && met(6, 4, 5) === '' && met(6, 4, null) === '');
const other = { character: 'feng_wei', movesBlocked: [{ command: 'd+2', name: '', ...did({ attack: 8, block: 2 }), onBlock: null }] };
const made = { ...player(), opponents: [other] };
check('no frames, no punish book', read.punishBook(made, made).length === 0);
other.movesBlocked[0].onBlock = -15;
check('frames in the file fill the punish book', read.punishBook(made, made).length === 1);
other.movesBlocked[0].onBlock = -14;
check('−14 is not a launch punish', read.punishBook(made, made).length === 0);

// A blocked move of the player's own, and the rules that read one after another.
const blockedMove = (command, counts, attacks = []) => ({ command, name: '', ...did(counts), attacks });
const withMoves = (character, moves, movesOnBlock) => ({
  ...player({ character }),
  moves: moves.map(([command, onBlock, startup = null]) => ({ command, name: '', onBlock, startup, neutral: 60, okizeme: 0, combo: 0, wakeUp: 0, unknown: 0, all: 60 })),
  movesOnBlock,
});
check('the gap in words', read.gap(13) === 'i13 stops it' && read.gap(9) === '' && read.gap(null) === '');
const turns = withMoves('devil_jin', [['1', 1], ['1,1', 1], ['d/f+1', -2, 13], ['f+1', 3]], [
  blockedMove('1', { attack: 70, backdash: 30 }, [{ command: 'd/f+1', uses: 50, results: null, open: 12 }]),
  blockedMove('1,1', { attack: 10, backdash: 90 }),
  blockedMove('d/f+1', { attack: 28, block: 12 }),
  blockedMove('f+1', { attack: 100 }, [{ command: 'd/f+1', uses: 40, results: null, open: 10 }]),
]);
const pressed = read.pressing(turns, turns);
check('two alike on frames, unlike in play', read.twins(pressed)?.map(({ command }) => command).join(' ') === '1 1,1');
check('nothing to compare where they are played alike', read.twins(pressed.filter(({ command }) => command !== '1')) === null);
check('29 blocks are too few to compare', read.twins([{ command: 'a', frames: 1, attacks: 29, chances: 29 }, { command: 'b', frames: 1, attacks: 0, chances: 29 }]) === null);
// Whether the attacks that follow as a habit get blocked more is said only where the counts are clear.
const group = (attacks, blocked) => ({ frames: 1, chances: 100, attacks, of: attacks, blocked });
const said = (habit, rest) => read.blockedBy(read.expected([habit, rest]));
check('a habit that gets blocked', said(group(90, 45), group(40, 4)) === 'Where an attack is the habit, 50% get blocked. Where it isn’t, 10%.');
check('no such claim the other way round', said(group(90, 9), group(40, 20)) === '22% of attacks after a blocked move get blocked.');
// The habit that gets blocked, and the way past the guard.
const ends = (blocked, hit, interrupted = 0) => ({ counter: 0, hit, traded: 0, blocked, missed: 0, interrupted, punish: 0 });
const guarded = (more) => {
  const uses = more.reduce((sum, { uses: n }) => sum + n, 60);
  const row = withMoves('devil_jin', [['1', 1]], [blockedMove('1', { attack: uses, backdash: 5 }, [{ command: 'b,f+2', uses: 60, results: ends(40, 20) }, ...more])]);
  return read.practise(row, row).find(({ title }) => title === 'Mix up after 1');
};
check('no lows or throws after a habit', guarded([])?.start === 'Throw or go low: only 0 of 60 were a throw or a low.', guarded([])?.start);
check('lows are already there', guarded([{ command: 'd+4', uses: 20, results: ends(2, 18) }])?.start === 'd+4 landed 18 of 20 there, b,f+2 20 of 60.');
const slow = withMoves('devil_jin', [['f,n,d,d/f+2', 5], ['f,F+2', -11]], [blockedMove('f,n,d,d/f+2', { attack: 40, backdash: 60 }, [{ command: 'f,F+2', uses: 40, results: ends(10, 18, 12), open: 22 }])]);
const late = read.practise(slow, slow).find(({ title }) => title.includes('gets stopped after'));
check('the attack that comes too late', late?.part === 12 && late.text === 'At its usual delay, i22 stops it.', JSON.stringify(late));
const slip = read.practise(turns, turns, []).find(({ title }) => title === 'Make the jab f+1');
check('the jab that leaves less', slip?.text.startsWith('100 of 200 blocked single jabs were 1 (+1), not f+1 (+3).') && slip.start === 'An i12 attack stops d/f+1 after 1. After f+1 it takes i10.', slip?.start);
check('only for a character with two such jabs', read.jabs({ ...turns, character: 'nina_williams' }, turns) === null);
const strings = withMoves('nina_williams', [['1', 1], ['1,1', 1], ['1,1,2', -17], ['b,f+2,1', -3], ['b,f+2,1,d/f+2', -13]], [
  blockedMove('1,1', { backdash: 80 }), blockedMove('1,1,2', { hit: 18, block: 2 }), blockedMove('b,f+2,1', { block: 40 }),
]);
const [ending] = read.finishes(strings, strings);
check('a string that could have stopped', ending.command === '1,1,2' && ending.stem === '1,1' && ending.stop === 1 && ending.finished === 20 && ending.through === 100 && ending.stopped === 80);
check('strings lead where they cost', read.practise(strings, strings, []).some(({ start }) => start === 'Start with strings: 18 came after one that could have stopped a hit earlier.'));
check('no rate per use for a string', read.prices(strings).every(({ command, uses }) => (command.includes(',') && command !== 'b,f+2' ? uses === null : uses !== null)));
check('a string hit back that often is no strength', read.works(strings, strings, []).every(({ title }) => !title.startsWith('Stops at')));
// The attack at minus that got interrupted.
const results = { counter: 2, hit: 5, traded: 1, blocked: 10, missed: 2, interrupted: 20, punish: 0 };
const risky = withMoves('nina_williams', [['d/f+1', -2, 13]], [blockedMove('d/f+1', { attack: 40 }, [{ command: 'd/f+1', uses: 40, results }])]);
const cost = read.practise(risky, risky, []).find(({ title }) => title === 'Press on less at minus');
check('pressing on at minus is advice once it is counted', cost?.text === '20 of 40 attacks at minus were interrupted and 8 landed.' && cost.often === 0.5, cost?.text);
check('and not where it wins more than it loses', (() => {
  const won = { ...results, hit: 20, interrupted: 5 };
  const fine = withMoves('nina_williams', [['d/f+1', -2, 13]], [blockedMove('d/f+1', { attack: 40 }, [{ command: 'd/f+1', uses: 40, results: won }])]);
  return read.practise(fine, fine, []).every(({ title }) => title !== 'Press on less at minus');
})());

// The punish book tells a launcher that landed in time from one that did not.
const answered = { ...player({ character: 'devil_jin' }), opponents: [{ character: 'feng_wei', movesBlocked: [{ command: 'd+2', name: '', onBlock: -15, ...did({ attack: 8, block: 2 }),
  attacks: [{ command: 'ws+2', uses: 6, results: { ...results, punish: 4 } }, { command: '1', uses: 2, results: { ...results, punish: 1 } }] }] }] };
const [entry] = read.punishBook(answered, answered);
check('only what landed in time is a punish', entry.launched === 4 && entry.lighter === 1 && entry.failed === 3 && entry.nothing === 2);

// ---- The file itself ----
const { characters } = readPlaystyle(JSON.parse(readFileSync(file, 'utf8')));
let scopes = 0;
for (const all of characters.filter(({ games }) => games.counted))
  for (const row of [all, ...all.opponents]) {
    scopes += 1;
    const where = `${all.character} vs ${row === all ? 'all' : row.character}`;
    const book = read.punishBook(all, row);
    const [next, works] = [read.practise(all, row, book), read.works(all, row, book)];
    const moves = read.pressing(all, row);
    const said = JSON.stringify([row === all ? read.lines(all) : read.changes(all, row), next, works, read.prices(row, all), moves, read.finishes(all, row)]);
    check(where, !/NaN|Infinity|undefined/.test(said), 'has a broken number');
    check(where, book.every((move) => move.launched >= 0 && move.failed >= 0 && move.launched + move.lighter + move.failed + move.nothing === move.blocked && move.frames <= -15), 'punish book does not add up');
    check(where, next.every(({ often, part, of }) => often > 0 || (part <= of && of >= 10)) && next.findLastIndex(({ free }) => free) < (next.findIndex(({ free }) => !free) + 1 || 99), 'practise is out of order');
    check(where, works.every(({ part, of }) => part <= of && of >= 10), 'works from too few');
    check(where, read.prices(row, all).every(({ hit, blocked }) => hit <= blocked), 'more hits than blocks');
    check(where, moves.every(({ attacks, chances, blocked, of, frames: left }) => attacks <= chances && blocked <= of && Math.abs(left) < 10), 'attacks after a block do not add up');
    check(where, read.finishes(all, row).every(({ finished, stopped, through }) => finished + stopped <= through), 'strings do not add up');
    const pair = read.twins(moves);
    check(where, !pair || (pair[0].frames === pair[1].frames && pair[0].attacks / pair[0].chances > pair[1].attacks / pair[1].chances), 'the pair is not alike on frames');
  }
console.log(`${passed} checks passed over ${scopes} character and opponent pairs, ${failed.length} failed`);
for (const line of failed.slice(0, 20)) console.log('  FAIL', line);
process.exitCode = failed.length ? 1 : 0;
