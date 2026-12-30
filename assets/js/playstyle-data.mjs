// <!-- check-allow: ranked -->
// <!-- check-allow: profiles -->
// A player's playstyle file: the moves, throws, throw breaks, block punishes, movement and choices after a block counted
// with each character, and again against each opponent's character.
import { CHARACTERS } from '/assets/js/ranked-data.mjs?v=8db1fad070';

export const BREAKS = ['1', '2', '1+2'];
export const OUTCOMES = ['broke', 'late', 'wrong', 'noPress'];
export const SITUATIONS = ['neutral', 'okizeme', 'combo', 'wakeUp', 'unknown'];
// Frames of disadvantage on block; the last row is that many or more.
export const BLOCKS = [10, 11, 12, 13, 14, 15];
// The player's own frame advantage after a block: each step goes from this many frames to the next one, away from 0.
export const STEPS = [10, 8, 5, 1, 0, -1, -5, -8, -10];
export const ACTIONS = [
  'attack',
  'throw',
  'sidestepLeft',
  'sidestepRight',
  'sidewalkLeft',
  'sidewalkRight',
  'backdash',
  'waveDash',
  'block',
  'duck',
  'hit',
  'other',
];
// How an attack ended, which is always one of these. Interrupted is being hit or thrown before the attack came out.
export const ENDS = ['counter', 'hit', 'traded', 'blocked', 'missed', 'interrupted'];
// And how many landed before the opponent could guard.
const RESULTS = [...ENDS, 'punish'];
const MAX_BYTES = 1 << 20;

// The players whose games have been counted, each with a file under /assets/playstyle/. A player is told apart by the
// fingerprint the stats service puts in the cursor of their sets: it is made from the player, not from the name or tag,
// so it stays through a rename and no namesake has it. The full name and tag stand in for a profile without a cursor, or
// a service that makes the fingerprint another way.
const COUNTED = [
  {
    file: 'deesam',
    name: 'DeeSam',
    tag: '6940',
    sets: 'af70440639193cc3a0f32812872c00995245a05451a8cc42a0bc349993633b3b',
  },
];

function fingerprint(cursor) {
  try {
    const { binding } = JSON.parse(atob(cursor.replaceAll('-', '+').replaceAll('_', '/')));
    return /^[0-9a-f]{64}$/.test(binding) ? binding : null;
  } catch {
    return null;
  }
}

// Where a player's file is, from their profile; null for a player without one, whose page then asks for nothing.
export function playstyleAddress(profile) {
  const sets = fingerprint(profile.setsCursor);
  const { name, tag } = profile.player;
  const found = COUNTED.find((row) => row.sets === sets || (row.name === name && row.tag === tag));
  return found ? `/assets/playstyle/${found.file}.json` : null;
}

function bad(what) {
  throw new Error(`Invalid playstyle file: ${what}.`);
}
const object = (value, what) => (value && typeof value === 'object' && !Array.isArray(value) ? value : bad(what));
const list = (value, most, what) => (Array.isArray(value) && value.length <= most ? value : bad(what));
const count = (value, what) => (Number.isSafeInteger(value) && value >= 0 && value <= 1e9 ? value : bad(what));
const counts = (value, keys, what) =>
  Object.fromEntries(keys.map((key) => [key, count(object(value, what)[key], `${what}.${key}`)]));
// A command or a move's name: one short line without control, invisible, direction or markup characters.
const text = (value, what) =>
  typeof value === 'string' && /^[^\p{C}\p{Zl}\p{Zp}<>]{1,80}$/u.test(value) && value.trim() === value
    ? value
    : bad(what);
const optional = (value, what) => (value === undefined ? '' : text(value, what));
const time = (value, what) =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) && Number.isFinite(Date.parse(value))
    ? value
    : bad(what);
// `total` and `since` are null where a file does not say them.
function games(value, what) {
  const { counted } = counts(value, ['counted'], what);
  const total = value.total === undefined ? null : count(value.total, `${what}.total`);
  const since = value.since === undefined ? null : time(value.since, `${what}.since`);
  return total === null || counted <= total ? { counted, total, since } : bad(what);
}
const frames = (value, what) => (Number.isSafeInteger(value) && Math.abs(value) < 100 ? value : bad(what));
const hits = (value, what) => (typeof value === 'string' && /^(h|m|l|sm|!|t)(,(h|m|l|sm|!|t)){0,15}$/.test(value) ? value : bad(what));
const sum = (row, keys) => keys.reduce((total, key) => total + row[key], 0);
// Counts written as a plain list, in the order of `keys`; null where the file has none.
function listed(value, keys, what) {
  if (value === undefined) return null;
  if (list(value, keys.length, what).length !== keys.length) bad(what);
  return Object.fromEntries(keys.map((key, at) => [key, count(value[at], `${what}.${key}`)]));
}

function character(row, at) {
  const what = `characters[${at}]`;
  object(row, what);
  const moves = list(row.moves, 1000, `${what}.moves`).map((move, index) => {
    const where = `${what}.moves[${index}]`;
    object(move, where);
    return {
      command: text(move.command, `${where}.command`),
      name: optional(move.name, `${where}.name`),
      // The player's own frames after the move is blocked; null where too few games showed it.
      onBlock: move.onBlock === undefined ? null : frames(move.onBlock, `${where}.onBlock`),
      // The frames until its first hit; null for the later part of a string.
      startup: move.startup === undefined ? null : frames(move.startup, `${where}.startup`),
      // Where each hit has to be blocked: h, m, l, sm (special mid), ! (unblockable), t (throw).
      level: move.level === undefined ? null : hits(move.level, `${where}.level`),
      // A situation without uses is left out of the file.
      ...used(
        SITUATIONS.map((key) => move[key] ?? 0),
        where,
      ),
    };
  });
  const throws = list(row.throws, 200, `${what}.throws`).map((item, index) => {
    const where = `${what}.throws[${index}]`;
    object(item, where);
    const breaks = list(item.breaks, BREAKS.length, `${where}.breaks`);
    if (breaks.some((each, i) => !BREAKS.includes(each) || breaks.indexOf(each) !== i)) bad(`${where}.breaks`);
    return {
      command: text(item.command, `${where}.command`),
      name: optional(item.name, `${where}.name`),
      breaks: BREAKS.filter((each) => breaks.includes(each)),
      ...thrown([item.uses, item.broken], where),
    };
  });
  const played = games(row.games, `${what}.games`);
  if (!played.counted && (moves.length || throws.length)) bad(`${what}.games`);
  const opponents = list(row.opponents ?? [], CHARACTERS.length, `${what}.opponents`).map((other, index) => {
    const where = `${what}.opponents[${index}]`;
    const counted = count(object(other, where).games, `${where}.games`) || bad(`${where}.games`);
    // Their moves and throws are places in the character's own lists.
    const pick = (key, from, read) => {
      const rows = list(other[key], from.length, `${where}.${key}`);
      if (new Set(rows.map((each) => list(each, 6, where)[0])).size !== rows.length) bad(`${where}.${key}`);
      return rows.map(([place, ...numbers], at) => ({
        ...(from[count(place, where)] ?? bad(`${where}.${key}[${at}]`)),
        ...read(numbers, `${where}.${key}[${at}]`),
      }));
    };
    return {
      character: known(other.character, where),
      ...tally(other, { counted, total: null, since: null }, where),
      moves: pick('moves', moves, used),
      throws: pick('throws', throws, thrown),
    };
  });
  if (new Set(opponents.map((other) => other.character)).size !== opponents.length) bad(`${what}.opponents`);
  if (opponents.length && opponents.reduce((total, other) => total + other.games.counted, 0) !== played.counted)
    bad(`${what}.opponents`);
  return { character: known(row.character, what), ...tally(row, played, what), moves, throws, opponents };
}
const known = (value, what) => (CHARACTERS.includes(value) ? value : bad(`${what}.character`));

// A move's uses by situation, and a throw's uses and breaks, in the file's order.
function used(numbers, what) {
  if (numbers.length !== SITUATIONS.length) bad(what);
  const uses = Object.fromEntries(SITUATIONS.map((key, index) => [key, count(numbers[index], `${what}.${key}`)]));
  return { ...uses, all: sum(uses, SITUATIONS) || bad(what) };
}
function thrown([uses, broken], what) {
  if (!count(uses, `${what}.uses`) || count(broken, `${what}.broken`) > uses) bad(what);
  return { uses, broken };
}

// What a character's counts against everyone and against one opponent have alike.
function tally(row, played, what) {
  const received = object(row.throwBreaks, `${what}.throwBreaks`);
  const throwBreaks = Object.fromEntries(
    BREAKS.map((key) => {
      const read = counts(received[key], OUTCOMES, `${what}.throwBreaks[${key}]`);
      return [key, { ...read, chances: sum(read, OUTCOMES) }];
    }),
  );
  const moved = row.movement ? movement(row.movement, played, `${what}.movement`) : null;
  return {
    games: played,
    rounds: count(row.rounds, `${what}.rounds`),
    throwBreaks,
    blockPunishes: row.blockPunishes === null ? null : blocks(row.blockPunishes, played, `${what}.blockPunishes`),
    movement: moved,
    afterBlocking: moved && steps(row.afterBlocking, `${what}.afterBlocking`),
    afterBlocked: moved && steps(row.afterBlocked, `${what}.afterBlocked`),
    movesOnBlock: byMove(row.movesOnBlock ?? [], `${what}.movesOnBlock`),
    movesBlocked: byMove(row.movesBlocked ?? [], `${what}.movesBlocked`),
  };
}

function movement(value, played, what) {
  const read = counts(value, ['games', 'rounds', 'backdashes', 'waveDashes'], what);
  if (!read.games || read.games > played.counted || !read.rounds) bad(what);
  const chains = (key, dashes) => {
    const found = list(value[key], 1000, `${what}.${key}`).map((times, at) => count(times, `${what}.${key}[${at}]`));
    return found.reduce((total, times, at) => total + times * (at + 1), 0) === dashes ? found : bad(`${what}.${key}`);
  };
  return {
    ...read,
    sidesteps: counts(value.sidesteps, ['left', 'right'], `${what}.sidesteps`),
    sidewalks: counts(value.sidewalks, ['left', 'right'], `${what}.sidewalks`),
    backdashChains: chains('backdashChains', read.backdashes),
    waveDashChains: chains('waveDashChains', read.waveDashes),
  };
}

function steps(value, what) {
  if (list(value, STEPS.length, what).length !== STEPS.length) bad(what);
  return value.map((row, index) => {
    const where = `${what}[${index}]`;
    if (object(row, where).frames !== STEPS[index]) bad(`${where}.frames`);
    // An action never chosen is left out of the file.
    const did = Object.fromEntries(ACTIONS.map((key) => [key, count(row[key] ?? 0, `${where}.${key}`)]));
    return {
      frames: row.frames,
      ...did,
      chances: sum(did, ACTIONS),
      attacks: top(row.attacks ?? [], did.attack, `${where}.attacks`, 200),
    };
  });
}

// What the player did after one move was blocked: their own, or one of the opponent's that they blocked.
function byMove(value, what) {
  const read = list(value, 1000, what).map((row, index) => {
    const where = `${what}[${index}]`;
    object(row, where);
    const did = Object.fromEntries(ACTIONS.map((key) => [key, count(row[key] ?? 0, `${where}.${key}`)]));
    const attacks = list(row.attacks ?? [], 200, `${where}.attacks`).map((each) => {
      const [command, uses, results, open] = list(each, 4, `${where}.attacks`);
      return { command, uses, results, open };
    });
    return {
      command: text(row.command, `${where}.command`),
      name: optional(row.name, `${where}.name`),
      // The frames the blocked move leaves whoever used it with; null where the file does not say.
      onBlock: row.onBlock === undefined ? null : frames(row.onBlock, `${where}.onBlock`),
      // It pushes too far away to be punished, whatever its frames.
      outOfReach: row.outOfReach === true,
      ...did,
      chances: sum(did, ACTIONS) || bad(where),
      attacks: top(attacks, did.attack, `${where}.attacks`, 200),
    };
  });
  return new Set(read.map(named)).size === read.length ? read : bad(what);
}

// The most used of something, which are never more than all its uses.
function top(value, all, what, most = 3) {
  const read = list(value, most, what).map((item, at) => {
    const uses = count(object(item, `${what}[${at}]`).uses, `${what}[${at}].uses`);
    const results = listed(item.results, RESULTS, `${what}[${at}].results`);
    if (results && (sum(results, ENDS) > uses || results.punish > uses)) bad(`${what}[${at}].results`);
    // The slowest attack that would usually have hit first; null where the file does not say.
    const open = item.open === undefined ? null : frames(item.open, `${what}[${at}].open`);
    return { command: text(item.command, `${what}[${at}].command`), uses, results, open };
  });
  return read.reduce((total, { uses }) => total + uses, 0) > all ? bad(what) : read;
}

function blocks(value, played, what) {
  const measured = count(object(value, what).games, `${what}.games`);
  const rows = list(value.rows, BLOCKS.length, `${what}.rows`);
  if (measured > played.counted || rows.length !== BLOCKS.length) bad(what);
  return {
    games: measured,
    rows: rows.map((row, index) => {
      const where = `${what}.rows[${index}]`;
      if (object(row, where).frames !== BLOCKS[index]) bad(`${where}.frames`);
      const read = counts(row, ['punished', 'missed'], where);
      return { frames: row.frames, ...read, responses: top(row.responses ?? [], read.punished, `${where}.responses`) };
    }),
  };
}

// The file's own fields, each checked and copied; anything else in it is left behind.
export function readPlaystyle(value) {
  object(value, 'file');
  if (value.format !== 'playstyle' || value.version !== 1) bad('version');
  const { name, tag } = object(value.player, 'player');
  text(name, 'player.name');
  if (typeof tag !== 'string' || !/^\d{4}$/.test(tag)) bad('player.tag');
  const updatedAt = time(value.updatedAt, 'updatedAt');
  const characters = list(value.characters, CHARACTERS.length, 'characters').map(character);
  if (new Set(characters.map((row) => row.character)).size !== characters.length) bad('characters');
  return { updatedAt, games: games(value.games, 'games'), characters };
}

export const named = (item) => `${item.command}\n${item.name}`;

// A character's counts against everyone but one opponent: each count less that opponent's. The usual punishes are left
// out, since the file has only the first few of each.
export function without(all, other) {
  const less = (from, taken, keys) => Object.fromEntries(keys.map((key) => [key, from[key] - (taken?.[key] ?? 0)]));
  const listLess = (from, taken, keys, by) => {
    const found = new Map(taken.map((item) => [by(item), item]));
    return from.map((item) => ({ ...item, ...less(item, found.get(by(item)), keys) })).filter((item) => item[keys[0]]);
  };
  const attacksLess = (from, taken) => {
    const found = new Map(taken.map((item) => [item.command, item]));
    return from
      .map((item) => {
        const { uses = 0, results = null } = found.get(item.command) ?? {};
        return { ...item, uses: item.uses - uses, results: item.results && less(item.results, results, RESULTS) };
      })
      .filter(({ uses }) => uses);
  };
  const after = (key) =>
    all[key] &&
    all[key].map((step, at) => {
      const taken = other[key]?.[at];
      const attacks = attacksLess(step.attacks, taken?.attacks ?? []);
      return { frames: step.frames, ...less(step, taken, [...ACTIONS, 'chances']), attacks };
    });
  const { movement: moved, blockPunishes: punishes } = all;
  return {
    games: { counted: all.games.counted - other.games.counted, total: null, since: null },
    rounds: all.rounds - other.rounds,
    moves: listLess(all.moves, other.moves, ['all', ...SITUATIONS], named),
    throws: listLess(all.throws, other.throws, ['uses', 'broken'], named),
    throwBreaks: Object.fromEntries(
      BREAKS.map((key) => [key, less(all.throwBreaks[key], other.throwBreaks[key], [...OUTCOMES, 'chances'])]),
    ),
    blockPunishes: punishes && {
      games: punishes.games - (other.blockPunishes?.games ?? 0),
      rows: punishes.rows.map((row, at) => ({
        frames: row.frames,
        ...less(row, other.blockPunishes?.rows[at], ['punished', 'missed']),
        responses: [],
      })),
    },
    movement: moved && {
      ...less(moved, other.movement, ['games', 'rounds', 'backdashes', 'waveDashes']),
      sidesteps: less(moved.sidesteps, other.movement?.sidesteps, ['left', 'right']),
      sidewalks: less(moved.sidewalks, other.movement?.sidewalks, ['left', 'right']),
    },
    afterBlocking: after('afterBlocking'),
    afterBlocked: after('afterBlocked'),
    movesOnBlock: all.movesOnBlock.flatMap((move) => {
      const taken = other.movesOnBlock.find((each) => named(each) === named(move));
      const attacks = attacksLess(move.attacks, taken?.attacks ?? []);
      const rest = { ...move, ...less(move, taken, [...ACTIONS, 'chances']), attacks };
      return rest.chances ? [rest] : [];
    }),
    // Another character's move with the same command is another move.
    movesBlocked: [],
  };
}

// The player's playstyle, or null when there is none. Anything unusable throws.
export async function fetchPlaystyle(address) {
  const response = await fetch(address, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Playstyle file: ${response.status}.`);
  const body = await response.text();
  if (body.length > MAX_BYTES) bad('size');
  const read = readPlaystyle(JSON.parse(body));
  return read.characters.length ? read : null;
}
