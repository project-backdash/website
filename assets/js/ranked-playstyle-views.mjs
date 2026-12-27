// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character: the moves used, what follows a
// blocked one, throws, punishes and movement, against everyone or against one opponent's character beside the others.
// Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { select } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { el, fmt, section, empty } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { ACTIONS, BREAKS, ENDS, STEPS, named } from '/assets/js/playstyle-data.mjs?v=0f9a3d3fef';
import { compass, flowchart, frameColumns, frameLine, meter, parts, percent, sideBar, signed } from '/assets/js/playstyle-charts.mjs?v=1e9a3a45c7';
import { blockedBy, called, ended, expected, gap, jabs, landed, launches, lowsOf, pressing, prices, sideOf, stopped, turnOf, twins } from '/assets/js/playstyle-read.mjs?v=7ef9d5cc76';

export const FILTERS = [
  ['neutral', 'Neutral'],
  ['okizeme', 'Okizeme'],
  ['combo', 'Combo'],
  ['wakeUp', 'Wake-up'],
  ['unknown', 'Unknown'],
  ['all', 'All'],
];
const RESULTS = [
  ['broke', 'Broke', 'good'],
  ['late', 'Too late', 'attack'],
  ['wrong', 'Wrong button', 'hit'],
  ['noPress', 'No press', 'other'],
];
// The rows shown before "Show all".
const TOP_MOVES = 8;
const TOP_CHOICES = 8;
const TOP_FLOWS = 7;
const TOP_OPPONENTS = 10;
const TOP_PUNISHED = 6;
const TOP_BOOK = 8;
const TOP_ENDS = 4;
// Fewer than this says little, and fewer than a handful is shown as a plain count.
const FEW_MOVES = 100;
const FEW = 30;
const HANDFUL = 10;
// Fewer games than this against one character come from an evening or two and say little about the matchup.
export const FEW_GAMES = 10;

export const many = (value, one, more = `${one}s`) => `${fmt(value)} ${value === 1 ? one : more}`;
const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
// Players say these names, not the command.
const CALLED = ['EWGF', 'WGF', 'TGF'];
const short = (item) => (CALLED.includes(item.name) ? item.name : item.command);

// ---- Tables ----

// A share in one cell and how often that was in the next; "2 of 9" where a percentage would say more than there is.
function share(part, of, digits = 0, few = FEW) {
  const cell = el('td', 'rk-r ps-share');
  if (!of) cell.append('–');
  else if (of < HANDFUL) cell.append(`${fmt(part)} of ${fmt(of)}`);
  else cell.append(percent(part, of, digits));
  if (of < few) cell.classList.add('is-few');
  return cell;
}
// How many of how many, under the share.
function rate(part, of, few = FEW) {
  const cell = share(part, of, 0, few);
  if (of >= HANDFUL) cell.append(el('small', '', `${fmt(part)} of ${fmt(of)}`));
  return cell;
}
function moveCell(row) {
  const cell = el('td', 'rk-ps-move', short(row));
  if (short(row) === row.name) cell.append(el('small', '', row.command));
  else if (row.name) cell.append(el('small', '', row.name));
  return cell;
}
// A heading, with what its column is counted from under it.
function heading(title, basis = '', few = false) {
  const node = el('span', '', title);
  if (basis) node.append(el('small', '', basis));
  if (few) node.append(el('small', '', 'Small sample'));
  return node;
}
// The counted columns: against the chosen opponent and against the others, or one for everyone.
function columns({ row, others }, title, count, unit, few = FEW, units = `${unit}s`) {
  const head = (name, from) => {
    const counted = count(from);
    return heading(name, many(counted, unit, units), counted < few);
  };
  return others
    ? [head(`vs ${characterName(row.character)}`, row), head('vs others', others)]
    : [head(title, row)];
}
const sources = ({ row, others }) => (others ? [row, others] : [row]);

export function table(name, heads, rows) {
  const node = el('table', `rk-mtab rk-ps-table rk-ps-${name}`);
  const line = el('tr');
  for (const [index, title] of heads.entries()) {
    const head = el('th', index ? 'rk-r' : '');
    head.scope = 'col';
    head.append(title);
    line.append(head);
  }
  const head = el('thead');
  head.append(line);
  const body = el('tbody');
  for (const cells of rows) {
    const line = el('tr');
    for (const [index, value] of cells.entries()) {
      if (value instanceof HTMLTableCellElement) line.append(value);
      else {
        const cell = el('td', index ? 'rk-r' : '');
        cell.append(value);
        line.append(cell);
      }
    }
    body.append(line);
  }
  node.append(head, body);
  return node;
}
export function block(title, note, ...content) {
  const box = el('section');
  box.setAttribute('aria-label', title);
  const panel = el('div', 'rk-panel rk-tab-panel');
  panel.append(...content);
  box.append(section(title, note), panel);
  return box;
}
export function pair(...sides) {
  const node = el('div', 'rk-ps-pair');
  for (const blocks of sides) {
    const side = el('div');
    side.append(...blocks.filter(Boolean));
    node.append(side);
  }
  return node;
}
// A list's button for the rows after the first `top`.
export function moreButton(holder, rows, top, open, draw) {
  if (rows <= top) return;
  const more = el('button', 'rk-btn rk-ps-more', open ? `Show top ${top}` : `Show all ${rows}`);
  more.type = 'button';
  more.setAttribute('aria-expanded', String(open));
  more.addEventListener('click', () => {
    draw(!open);
    holder.lastChild.focus();
  });
  holder.append(more);
}
function picker(label, options, value, change) {
  const field = select(label, options, value, change);
  field.className = 'sheet-select';
  return field;
}
// Two lists of the same things as rows of one: `by` names a thing, `key` is what to count, most used first.
function together([first, second], by, key) {
  const found = new Map();
  for (const [at, list] of [first, second ?? []].entries())
    for (const item of list) {
      if (!item[key]) continue;
      const entry = found.get(by(item)) ?? { item, uses: [0, 0] };
      entry.uses[at] = item[key];
      found.set(by(item), entry);
    }
  return [...found.values()].sort((a, b) => b.uses[0] - a.uses[0] || b.uses[1] - a.uses[1]);
}

// ---- Offense ----

// The situation stays when the character changes, so the same one can be compared across them.
function moveBlocks(shown, state, { changed, follow, following }) {
  const { all } = shown;
  const picture = el('div', 'ps-moves-line');
  const holder = el('div');
  const filters = FILTERS.filter(([id]) => id !== 'unknown' || all.moves.some((move) => move.unknown));
  if (!filters.some(([id]) => id === state.filter)) state.filter = 'neutral';
  const situation = picker('Situation', filters, state.filter, (key) => {
    state.filter = key;
    draw(false);
    changed();
  });
  const uses = () => sources(shown).map((each) => total(each.moves, state.filter));
  const legend = el('div', 'ps-legend');
  const key = el('span');
  key.append(el('i', 'ps-key is-hit'), 'Hit back when blocked');
  legend.append(key, el('span', '', 'Bigger: used more'));
  const top = el('div', 'ps-map-top');
  top.append(situation, legend);
  const blocked = new Map(shown.row.movesOnBlock.map((move) => [named(move), move]));
  const missing = el('p', 'ps-note');
  // What the map leaves out: the moves whose frames on block the file does not have. Throws have none to miss.
  function leftOut(used) {
    const thrown = new Set(shown.row.throws.map(named));
    const out = shown.row.moves
      .filter((move) => state.filter !== 'combo' && move[state.filter] && move.onBlock === null && !thrown.has(named(move)))
      .sort((a, b) => b[state.filter] - a[state.filter]);
    const first = out.slice(0, 3).map((move) => `${short(move)} ×${fmt(move[state.filter])}`).join(', ');
    missing.textContent = out.length
      ? `Not on the map: ${percent(total(out, state.filter), used)} of moves have no frames on block yet. ${first}${out.length > 3 ? ` and ${out.length - 3} more` : ''}.`
      : '';
  }
  const scope = el('span', 'sec-note');
  function line() {
    const [used] = uses();
    leftOut(used);
    scope.textContent = FILTERS.find(([id]) => id === state.filter)[1];
    // In a combo nothing is blocked, so the frames say nothing there.
    const moves = shown.row.moves.filter(
      (move) => state.filter !== 'combo' && move[state.filter] && move.onBlock !== null && move[state.filter] >= used / 500,
    );
    legend.hidden = !moves.length;
    picture.replaceChildren(
      ...(moves.length
        ? [
            frameLine(
              moves.map((move) => {
                const { chances = 0, hit = 0 } = blocked.get(named(move)) ?? {};
                return {
                  key: moveKey(move),
                  label: short(move),
                  words: move.name.split(' '),
                  name: move.name && move.name !== short(move) ? move.name : `${percent(move[state.filter], used, 1)} of moves`,
                  note: [many(move[state.filter], 'time'), ...(chances ? [`Hit back on ${fmt(hit)} of ${many(chances, 'block')}`] : [])],
                  share: percent(move[state.filter], used, 1),
                  onBlock: move.onBlock,
                  uses: move[state.filter],
                  picks: following.has(moveKey(move)),
                  hit: chances >= HANDFUL ? hit / chances : null,
                };
              }),
              state.afterBlocked,
              follow,
            ),
          ]
        : []),
    );
  }
  function draw(open) {
    const key = state.filter;
    const from = sources(shown);
    const rows = together(from.map((each) => each.moves), named, key);
    const of = uses();
    const frames = key !== 'combo' && rows.some(({ item }) => item.onBlock !== null);
    const most = Math.max(...rows.flatMap(({ uses: used }) => used.map((n, at) => (of[at] ? n / of[at] : 0))));
    // A move is as fast against one opponent as against another, so the comparison has the room instead.
    const timed = !from[1] && rows.some(({ item }) => item.startup !== null);
    const lines = rows.slice(0, open ? undefined : TOP_MOVES).map(({ item, uses: used }) => {
      const cell = moveCell(item);
      cell.append(meter(used[0] / (of[0] || 1) / most, from[1] && used[1] / (of[1] || 1) / most));
      const onBlock = el('td', 'rk-r', item.onBlock === null ? '–' : signed(item.onBlock));
      if (item.onBlock !== null && item.onBlock <= -10) onBlock.classList.add('is-punishable');
      const speed = el('td', 'rk-r', item.startup === null ? '–' : `i${item.startup}`);
      const shares = of.map((each, at) => share(used[at], each, 1, FEW_MOVES));
      if (!from[1]) shares[0].append(el('small', '', fmt(used[0])));
      return [cell, ...(timed ? [speed] : []), ...(frames ? [onBlock] : []), ...shares];
    });
    const heads = columns(shown, 'Share', (each) => total(each.moves, key), 'move', FEW_MOVES);
    holder.replaceChildren(
      rows.length
        ? table('moves', ['Move', ...(timed ? ['Speed'] : []), ...(frames ? ['On block'] : []), ...heads], lines)
        : empty('No moves'),
    );
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
    line();
  }
  draw(false);
  const list = block('Most used', '', holder);
  list.querySelector('.sec-head').append(scope);
  return {
    picture: block('Moves', '', top, picture, missing),
    list,
    mark: (key) => picture.firstChild?.mark(key),
  };
}

// The player's own moves that were hit back most once blocked: how often each block was, and each use of a single move.
export function punishedBlock(shown) {
  const { all, row, others } = shown;
  const every = prices(row, all);
  const rows = every.filter(({ hit, blocked }) => hit >= 3 && blocked >= 5).slice(0, TOP_PUNISHED);
  if (!rows.length) return null;
  const before = new Map(others ? prices(others, all).map((move) => [named(move), move]) : []);
  return block(
    'Punished on block',
    many(total(every, 'hit'), 'time'),
    table(
      'punished',
      ['Move', 'On block', ...(others ? [`vs ${characterName(row.character)}`, 'vs others'] : [heading('Hit back', 'of blocks'), heading('Per use', 'single moves')])],
      rows.map((move) => {
        const other = before.get(named(move)) ?? { hit: 0, blocked: 0 };
        const cell = moveCell(move);
        cell.append(meter(move.hit / move.blocked, others && other.blocked >= HANDFUL ? other.hit / other.blocked : undefined));
        cell.lastChild.classList.add('is-hit');
        return [
          cell,
          move.frames === null ? '–' : signed(move.frames),
          rate(move.hit, move.blocked),
          others ? rate(other.hit, other.blocked) : move.uses === null ? '–' : share(move.hit, move.uses),
        ];
      }),
    ),
  );
}

// What only the hands decide: how many wind god fists come out electric, and how many single jabs are the better one.
function executionBlock(shown) {
  const { all, row, others } = shown;
  const from = sources(shown);
  const lines = [];
  const put = (label, under, read) => {
    const found = from.map(read);
    if (found[0][1] < HANDFUL) return;
    const cell = el('td', 'rk-ps-move', label);
    if (under) cell.append(el('small', '', under));
    cell.append(meter(found[0][0] / found[0][1], found[1]?.[1] ? found[1][0] / found[1][1] : undefined));
    lines.push([cell, ...found.map(([part, of]) => rate(part, of))]);
  };
  // Only Devil Jin's two fists are told apart for certain.
  if (all.character === 'devil_jin')
    for (const [key, name] of FILTERS.filter(([id]) => ['neutral', 'okizeme', 'combo'].includes(id)))
      put(`Electrics, ${name.toLowerCase()}`, 'EWGF of all EWGF and WGF', ({ moves }) => {
        const fists = (called) => total(moves.filter((move) => move.name === called), key);
        return [fists('EWGF'), fists('EWGF') + fists('WGF')];
      });
  const jab = jabs(all, row);
  if (jab) {
    const { plain, better } = jab;
    put(`${better.command}, not ${plain.command}`, `Blocked single jabs. ${better.command} leaves ${signed(better.frames)}, ${plain.command} leaves ${signed(plain.frames)}`, (each) => {
      const found = each === row ? jab : jabs(all, each);
      return found ? [found.better.blocked, found.all] : [0, 0];
    });
  }
  if (!lines.length) return null;
  return block('Execution', '', table('execution', ['', ...(others ? [`vs ${characterName(row.character)}`, 'vs others'] : ['Rate'])], lines));
}

function throwBlock(shown) {
  const { row, others } = shown;
  const from = sources(shown);
  const rows = together(from.map((each) => each.throws), named, 'uses');
  const uses = from.map((each) => total(each.throws, 'uses'));
  if (!rows.length) return block('Throws', '', empty('No throws'));
  return block(
    'Throws',
    `${many(uses[0], 'try', 'tries')}, ${fmt(total(row.throws, 'broken'))} broken`,
    table(
      'throws',
      ['Throw', 'Break', ...columns(shown, 'Share', (each) => total(each.throws, 'uses'), 'try', FEW, 'tries'), ...(others ? [] : ['Broken'])],
      rows.map(({ item, uses: used }) => [
        moveCell(item),
        item.breaks.join(' / ') || '–',
        ...uses.map((of, at) => share(used[at], of)),
        ...(others ? [] : [`${fmt(item.broken)} of ${fmt(item.uses)}`]),
      ]),
    ),
  );
}

// ---- After a block ----

const STEP_NAMES = {
  10: '+10 and higher',
  8: '+8 to +9',
  5: '+5 to +7',
  1: '+1 to +4',
  0: '0',
  '-1': '−1 to −4',
  '-5': '−5 to −7',
  '-8': '−8 to −9',
  '-10': '−10 and worse',
};
// What was chosen, and the colour it shares with its like.
const CHOICES = {
  throw: ['Throw', 'throw'],
  block: ['Block', 'guard'],
  duck: ['Duck', 'guard'],
  backdash: ['Backdash', 'dash'],
  waveDash: ['Wave dash', 'dash'],
  sidestepLeft: ['Sidestep left', 'step'],
  sidestepRight: ['Sidestep right', 'step'],
  sidewalkLeft: ['Sidewalk left', 'step'],
  sidewalkRight: ['Sidewalk right', 'step'],
  hit: ['Got hit', 'hit'],
  other: ['Other', 'other'],
};
const KINDS = [
  ['attack', 'Attack'],
  ['throw', 'Throw'],
  ['step', 'Sidestep'],
  ['dash', 'Dash'],
  ['guard', 'Block or duck'],
  ['hit', 'Got hit'],
  ['other', 'Other'],
];
if (Object.keys(CHOICES).length !== ACTIONS.length - 1) throw new Error('An action after a block has no name.');

// The parts of a column. Lows stand with the throws where the character's lows are known: a standing guard stops
// neither.
const kindsOf = (low) => KINDS.map(([kind, name]) => [kind, kind === 'throw' && low ? 'Low or throw' : name]);
function split(step, low) {
  const lows = low ? total(step.attacks.filter(({ command }) => low(command)), 'uses') : 0;
  const uses = Object.fromEntries(KINDS.map(([kind]) => [kind, 0]));
  uses.attack = step.attack - lows;
  uses.throw = lows;
  for (const [key, [, kind]] of Object.entries(CHOICES)) uses[kind] += step[key];
  return kindsOf(low).map(([kind, name]) => ({ kind, name, uses: uses[kind] }));
}

// Every attack is a choice of its own beside the other actions, most frequent first.
function choices(step, low) {
  const found = [
    ...step.attacks.map(({ command, uses }) => ({ key: `attack ${command}`, label: command, kind: low?.(command) ? 'throw' : 'attack', uses })),
    { key: 'attack', label: 'Other attacks', kind: 'attack', uses: step.attack - total(step.attacks, 'uses') },
    ...Object.entries(CHOICES).map(([key, [label, kind]]) => ({ key, label, kind, uses: step[key] })),
  ];
  return found.filter(({ uses }) => uses).sort((a, b) => b.uses - a.uses);
}

const moveKey = (move, character = '') => [character, move.command, move.name].join('~');

// Everything that can be blocked and followed: each frame range, then each move. Against everyone the opponents' moves
// carry their character's name, since the same command is another move for another character.
function situations(kind, { all, row, others }) {
  const found = new Map();
  for (const [at, frames] of STEPS.entries()) {
    const now = row[kind]?.[at];
    if (now?.chances) found.set(String(frames), { group: 'Frames', label: STEP_NAMES[frames], now, rest: others?.[kind]?.[at] });
  }
  const moves =
    kind === 'afterBlocked'
      ? row.movesOnBlock.map((now) => ({
          key: moveKey(now),
          now,
          rest: others?.movesOnBlock.find((move) => named(move) === named(now)),
          frames: all.moves.find((move) => named(move) === named(now))?.onBlock ?? null,
        }))
      : (row === all ? all.opponents : [row]).flatMap((other) =>
          other.movesBlocked.map((now) => ({
            key: moveKey(now, other.character),
            now,
            who: row === all ? characterName(other.character) : '',
            frames: now.onBlock,
          })),
        );
  for (const { key, now, who = '', ...rest } of moves.sort((a, b) => b.now.chances - a.now.chances))
    found.set(key, { group: 'Moves', label: short(now), name: now.name, who, now, ...rest });
  return found;
}

// The habits worth knowing: the one choice made most often after a move, where it came up often enough to say so.
function habits(found, few, low) {
  return [...found]
    .filter(([, { group, now }]) => group === 'Moves' && now.chances >= few)
    .map(([key, situation]) => {
      const usual = choices(situation.now, low).find((choice) => !['hit', 'other', 'attack', 'block'].includes(choice.key));
      return { key, situation, usual };
    })
    .filter(({ usual, situation }) => usual && usual.uses / situation.now.chances >= 0.2)
    .sort((a, b) => b.usual.uses - a.usual.uses)
    .slice(0, TOP_FLOWS);
}

// The chosen situation as a flowchart and the habits to choose from. `kind` is also its name in `state`.
function followBlocks(kind, shown, state, chosen) {
  const { row, all, others } = shown;
  const found = situations(kind, shown);
  if (!found.size) return null;
  const low = lowsOf(all.character);
  const usual = habits(found, others ? 10 : 25, low);
  const mostSeen = [...found].filter(([, { group }]) => group === 'Frames').sort((a, b) => b[1].now.chances - a[1].now.chances)[0];
  // A choice the reader made stays where it exists; the one the page made is made again.
  const own = state[kind] !== null && state[kind] !== state.usual[kind] && found.has(String(state[kind]));
  state.usual[kind] = usual[0]?.key ?? mostSeen[0];
  if (!own) state[kind] = state.usual[kind];
  const holder = el('div');
  const list = el('ol', 'ps-habits');
  const options = [...found].filter(([key, { group, now }]) => group === 'Frames' || now.chances >= 5 || key === state[kind]);
  const field = picker(
    'Blocked',
    options.map(([key, { label, name, who, now }]) => [
      key,
      `${who ? `${who} ` : ''}${label}${name && name !== label ? ` ${name}` : ''} (${fmt(now.chances)})`,
    ]),
    String(state[kind]),
    (key) => follow(key),
  );
  const control = field.querySelector('select');
  // Puts the options of a list under headings: `of` names the one each belongs to.
  const grouped = (list, names, of) => {
    const entries = [...list.options];
    for (const name of names) {
      const group = el('optgroup');
      group.label = name;
      group.append(...entries.filter((_, at) => of(at) === name));
      if (group.children.length) list.append(group);
    }
  };
  grouped(control, ['Moves', 'Frames'], (at) => options[at][1].group);
  const picks = el('div', 'ps-picks');
  const second = el('div');
  picks.append(field, second);
  // What is quick enough to stop this attack out of the player's own pressure before it comes out.
  const hole = (situation, { key, label }) => {
    const attack = kind === 'afterBlocked' && key.startsWith('attack ') && situation.now.attacks.find(({ command }) => command === label);
    return attack ? gap(attack.open) : '';
  };
  const results = el('div');
  function ends() {
    const shownNow = [found.get(String(state[kind])), kind === 'afterBlocked' && state.beside && found.get(state.beside)].filter(Boolean);
    const box = endsBlock(shownNow);
    results.replaceChildren(...(box ? [box] : []));
  }
  // The player's own moves can be set beside each other, the ones that leave the same frames first.
  function offer() {
    const own = found.get(String(state[kind]));
    const rest = [...found].filter(([key, each]) => each.group === 'Moves' && key !== state[kind] && each.now.chances >= FEW);
    if (kind !== 'afterBlocked' || own.group !== 'Moves' || !rest.length) {
      state.beside = null;
      second.replaceChildren();
      return;
    }
    if (!rest.some(([key]) => key === state.beside)) state.beside = null;
    const like = ([, each]) => own.frames !== null && each.frames === own.frames;
    const offered = [...rest.filter(like), ...rest.filter((each) => !like(each))];
    const other = picker(
      'Compare with',
      [['', 'Nothing'], ...offered.map(([key, each]) => [key, `${each.label}${each.frames === null ? '' : ` (${signed(each.frames)})`}`])],
      state.beside ?? '',
      (key) => {
        state.beside = key || null;
        draw(false);
        chosen(state[kind]);
      },
    );
    grouped(other.querySelector('select'), ['Same frames', 'Other moves'], (at) => at && (like(offered[at - 1]) ? 'Same frames' : 'Other moves'));
    second.replaceChildren(other);
  }
  function sideBySide(open) {
    const both = [found.get(state[kind]), found.get(state.beside)];
    const maps = both.map(({ now }) => new Map(choices(now, low).map((choice) => [choice.key, choice])));
    const part = (at, key) => (maps[at].get(key)?.uses ?? 0) / both[at].now.chances;
    const most = (key) => Math.max(part(0, key), part(1, key));
    const keys = [...new Set([...maps[0].keys(), ...maps[1].keys()])].sort((a, b) => most(b) - most(a));
    const heads = both.map((each, at) => {
      const head = el('span', '', each.label);
      head.prepend(el('i', at ? 'ps-tickmark' : 'ps-key is-first'));
      head.append(el('small', '', `${each.frames === null ? '' : `${signed(each.frames)}, `}${many(each.now.chances, 'block')}`));
      return head;
    });
    holder.replaceChildren(
      table('beside', ['Next', ...heads], keys.slice(0, open ? undefined : TOP_CHOICES).map((key) => {
        const choice = maps[0].get(key) ?? maps[1].get(key);
        const cell = el('td', `rk-ps-move is-${choice.kind}`, choice.label);
        cell.append(meter(part(0, key), part(1, key)));
        return [cell, ...both.map((each, at) => {
          const said = share(maps[at].get(key)?.uses ?? 0, each.now.chances);
          const note = maps[at].has(key) && hole(each, choice);
          if (note) said.append(el('small', '', note));
          return said;
        })];
      })),
    );
    moreButton(holder, keys.length, TOP_CHOICES, open, sideBySide);
  }
  function draw(open) {
    offer();
    if (state.beside) {
      sideBySide(open);
      mark();
      return;
    }
    const { group, label, name, who, frames, now, rest } = found.get(String(state[kind]));
    // One opponent's own move was never blocked from another.
    const compared = others && (kind === 'afterBlocked' || group === 'Frames');
    control.value = String(state[kind]);
    const every = choices(now, low);
    const before = new Map(rest ? choices(rest).map((choice) => [choice.key, choice.uses]) : []);
    const rows = open || every.length <= TOP_CHOICES + 1 ? every : every.slice(0, TOP_CHOICES);
    if (rows !== every) {
      const left = every.slice(TOP_CHOICES);
      rows.push({ key: 'rest', label: `${left.length} more`, kind: 'other', uses: total(left, 'uses') });
      before.set('rest', (rest?.chances ?? 0) - rows.slice(0, -1).reduce((sum, { key }) => sum + (before.get(key) ?? 0), 0));
    }
    const said = (uses, of) => (of < HANDFUL ? `${fmt(uses)} of ${fmt(of)}` : percent(uses, of));
    const start = [
      ...(who ? [el('small', '', who)] : []),
      el('strong', '', label),
      ...(name && name !== label ? [el('span', '', name)] : []),
      ...(typeof frames === 'number' ? [el('span', '', `${signed(frames)} on block`)] : []),
      el('small', '', `Blocked ${many(now.chances, 'time')}`),
      ...(now.chances < FEW ? [el('small', '', 'Small sample')] : []),
    ];
    holder.replaceChildren(
      flowchart(
        start,
        rows.map((choice) => ({
          ...choice,
          share: said(choice.uses, now.chances),
          note: hole({ frames, now }, choice),
          ...(compared && { other: rest?.chances ? said(before.get(choice.key) ?? 0, rest.chances) : '–' }),
        })),
        ['Next', 'Share', compared ? 'vs others' : 'Times'],
      ),
    );
    moreButton(holder, every.length, TOP_CHOICES + 1, open, draw);
    mark();
  }
  function mark() {
    ends();
    control.value = String(state[kind]);
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.key === state[kind]));
  }
  function follow(key, beside = null) {
    state[kind] = key;
    if (kind === 'afterBlocked') state.beside = beside;
    draw(false);
    chosen(key);
    // On a phone the flowchart can be off the screen from where it was chosen.
    holder.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  for (const { key, situation, usual: choice } of usual) {
    const button = el('button');
    button.type = 'button';
    button.dataset.key = key;
    const from = el('span', 'ps-habit-from', situation.label);
    const under = situation.who || (typeof situation.frames === 'number' ? signed(situation.frames) : '');
    if (under) from.append(el('small', '', under));
    // The arrow is as thick as the choice is common.
    const arrow = el('span', `ps-arrow is-${choice.kind}`);
    arrow.style.setProperty('--thick', `${(3 + (15 * choice.uses) / situation.now.chances).toFixed(1)}px`);
    const often = el('span', 'ps-habit-share', percent(choice.uses, situation.now.chances));
    often.append(el('small', '', `${fmt(choice.uses)} of ${fmt(situation.now.chances)}`));
    const next = el('span', '', choice.label);
    // The frames are the opponent's own after their move, so the player's are the other way round.
    const turn = turnOf(-situation.frames, choice.key);
    if (turn) next.append(el('small', '', turn));
    button.append(from, arrow, next, often);
    button.addEventListener('click', () => follow(key));
    const item = el('li');
    item.append(button);
    list.append(item);
  }
  draw(false);
  const { movement, games } = row;
  // Said only where many games are missing.
  const note = movement && movement.games < 0.9 * games.counted ? `${fmt(movement.games)} of ${many(games.counted, 'game')}` : '';
  const name = characterName(all.character);
  return {
    found,
    follow,
    chart: block(kind === 'afterBlocked' ? `After ${name} is blocked` : `After ${name} blocks`, note, picks, holder),
    results,
    habits: usual.length ? block('Flowcharts', '', list) : null,
  };
}

// How the attacks after a blocked move ended, for one move or for two beside each other: nothing until the file says.
const ENDED = {
  counter: ['Counter hit', 'good'],
  hit: ['Hit', 'attack'],
  traded: ['Traded', 'throw'],
  blocked: ['Blocked', 'other'],
  missed: ['Missed', 'missed'],
  interrupted: ['Interrupted', 'hit'],
};
function key(kinds) {
  const legend = el('div', 'ps-legend');
  for (const [name, kind] of kinds) {
    const item = el('span');
    item.append(el('i', `ps-key is-${kind}`), name);
    legend.append(item);
  }
  return legend;
}
function endsBlock(situations) {
  const rows = situations.flatMap(({ now, label }) => now.attacks.map((attack) => ({ ...attack, after: label, of: ended(attack.results), part: attack.uses / now.chances })));
  const known = rows.filter(({ of }) => of >= HANDFUL);
  if (!known.length) return null;
  // The attacks followed with most, and each one's rows together.
  const names = [...new Set([...known].sort((a, b) => b.part - a.part).map(({ command }) => command))].slice(0, TOP_ENDS);
  const lines = names.flatMap((name) => known.filter(({ command }) => command === name)).map(({ command, after, of, results }) => {
    const cell = el('td', 'rk-ps-move', command);
    cell.append(el('small', '', `${many(of, 'time')} after ${after}`));
    cell.append(parts(ENDS.map((end) => ({ kind: ENDED[end][1], uses: results[end] })), of, 0.12));
    return [cell, rate(landed(results), of), rate(results.interrupted, of)];
  });
  return block('How those attacks ended', '', key(Object.values(ENDED)), table('ends', ['Attack', 'Landed', 'Interrupted'], lines));
}

// The most blocked moves, the ones an attack follows most often first: what came next, and under each how often those
// attacks got blocked. A tall gold column over a long bar is a habit that opponents have seen. What stands out is said
// under it.
const TOP_COLUMNS = 14;
const NARROW_COLUMNS = 8;
function eachBlock(shown, state, follow) {
  const { all, row } = shown;
  const moves = pressing(all, row);
  if (moves.length < 3) return null;
  const low = lowsOf(all.character);
  const stepOf = (move) => row.movesOnBlock.find((each) => named(each) === named(move));
  const columns = moves
    .slice(0, TOP_COLUMNS)
    .map((move, at) => ({ move, rare: at >= NARROW_COLUMNS }))
    .sort((a, b) => b.move.attacks / b.move.chances - a.move.attacks / a.move.chances);
  const picture = frameColumns(
    columns.map(({ move, rare }) => ({
      key: moveKey(move),
      title: called(move),
      under: signed(move.frames),
      rare,
      name: `${called(move)}, ${signed(move.frames)} on block`,
      chances: move.chances,
      parts: split(stepOf(move), low),
      hang: move.of >= HANDFUL ? { part: move.blocked, of: move.of } : null,
    })),
    kindsOf(low),
    [state.afterBlocked, state.beside],
    (key) => follow(key),
    FEW,
    'Attacks that got blocked',
  );
  const finds = el('ul', 'ps-finds');
  const say = (text, title, press) => {
    const item = el('li', '', `${text} `);
    if (title) {
      const button = el('button', '', title);
      button.type = 'button';
      button.addEventListener('click', press);
      item.append(button);
    }
    finds.append(item);
  };
  const guard = expected(moves);
  if (guard) say(blockedBy(guard));
  const pair = twins(moves);
  if (pair) {
    const [often, seldom] = pair.map((move) => ({
      name: called(move),
      share: percent(move.attacks, move.chances),
      blocked: move.of >= HANDFUL ? ` and ${percent(move.blocked, move.of)} get blocked` : '',
    }));
    say(
      `${often.name} and ${seldom.name} both leave ${signed(pair[0].frames)}. After ${often.name} an attack follows ${often.share} of the time${often.blocked}. After ${seldom.name} it is ${seldom.share}${seldom.blocked}.`,
      'Compare them',
      () => follow(moveKey(pair[0]), moveKey(pair[1])),
    );
  }
  const late = stopped(all, row);
  if (late) {
    const slowest = gap(late.open);
    say(
      `After a blocked ${called(late.move)} (${signed(late.move.frames)}), ${late.command} gets interrupted ${percent(late.part, late.of)} of the time.` +
        (slowest ? ` At its usual delay, ${slowest}.` : ''),
      'See it',
      () => follow(moveKey(late.move)),
    );
  }
  return { picture, block: block('After each blocked move', 'Most attacks first', picture, ...(finds.children.length ? [finds] : [])) };
}

// ---- Defense ----

function columnBlock(shown, state, follow) {
  const steps = shown.row.afterBlocking;
  const low = lowsOf(shown.all.character);
  const ranges = [...STEPS.entries()].reverse().flatMap(([at, frames]) => {
    const step = steps[at];
    if (!step.chances) return [];
    return [{
      key: String(frames),
      title: Math.abs(frames) === 10 ? `${frames > 0 ? '≥' : '≤'} ${signed(frames)}` : STEP_NAMES[frames],
      name: STEP_NAMES[frames],
      chances: step.chances,
      parts: split(step, low),
    }];
  });
  const picture = frameColumns(ranges, kindsOf(low), state.afterBlocking, follow, FEW);
  return { picture, block: block('Frame advantage after blocking', '', picture) };
}

function breakBlock(shown) {
  const heads = [
    'Break',
    ...RESULTS.map(([, name, kind]) => {
      const head = el('span');
      head.append(el('i', `ps-key is-${kind}`), name);
      return head;
    }),
  ];
  const lines = ({ throwBreaks }) => {
    const whole = { chances: total(Object.values(throwBreaks), 'chances') };
    for (const [key] of RESULTS) whole[key] = total(Object.values(throwBreaks), key);
    return [...BREAKS.map((key) => [key, throwBreaks[key]]), ['All', whole]].map(([name, row]) => {
      const cell = el('td', name === 'All' ? '' : 'ps-button');
      cell.append(el('b', '', name), el('small', '', many(row.chances, 'throw')));
      if (row.chances) cell.append(parts(RESULTS.map(([key, , kind]) => ({ kind, uses: row[key] })), row.chances));
      return [
        cell,
        ...RESULTS.map(([key]) => {
          // The count alone where a percentage would say more than there is.
          const few = row.chances < HANDFUL;
          const result = el('td', 'rk-r ps-share', few ? (row.chances ? fmt(row[key]) : '–') : percent(row[key], row.chances));
          if (!few) result.append(el('small', '', fmt(row[key])));
          return result;
        }),
      ];
    });
  };
  const { row, others } = shown;
  if (!others) return block('Throw breaks', '', table('breaks', heads, lines(row)));
  const title = (text) => el('h3', 'ps-versus', text);
  return block(
    'Throw breaks', '',
    title(`vs ${characterName(row.character)}`), table('breaks', heads, lines(row)),
    title('vs others'), table('breaks', heads.map((head) => (head.cloneNode ? head.cloneNode(true) : head)), lines(others)),
  );
}

function punishBlock(shown) {
  const { row, others } = shown;
  if (!row.blockPunishes) return null;
  const { games, rows } = row.blockPunishes;
  const from = sources(shown).map((each) => each.blockPunishes);
  const chances = ({ blockPunishes: { rows } }) => total(rows, 'punished') + total(rows, 'missed');
  // An attack after such a block is not yet a punish, so the columns above say more than this list.
  const free = row.afterBlocking?.find(({ frames }) => frames === 10);
  const note = el('p', 'ps-note');
  if (free?.chances >= FEW)
    note.textContent = `An attack follows ${percent(free.attack + free.throw, free.chances)} of blocks at −10 or worse. Moves that push out of reach are not counted here.`;
  return block(
    'Block punishes',
    `${fmt(games)} of ${many(row.games.counted, 'game')} checked`,
    table(
      'punishes',
      ['On block', ...columns(shown, 'Punished', chances, 'chance'), ...(others ? [] : ['Used'])],
      rows.map((item, index) => {
        const of = from.map(({ rows }) => [rows[index].punished, rows[index].punished + rows[index].missed]);
        const cell = el('td', 'ps-frames', index === rows.length - 1 ? `−${item.frames} and worse` : `−${item.frames}`);
        if (of[0][1]) cell.append(meter(of[0][0] / of[0][1], of[1]?.[1] ? of[1][0] / of[1][1] : undefined));
        const used = el('td', 'rk-r ps-used');
        for (const { command, uses } of item.responses) {
          const line = el('span');
          line.append(el('b', '', command), ' ', el('small', '', `×${fmt(uses)}`));
          used.append(line);
        }
        return [cell, ...of.map(([part, whole]) => rate(part, whole)), ...(others ? [] : [used])];
      }),
    ),
    ...(note.textContent ? [note] : []),
  );
}

// The opponents' moves at −15 or worse that were blocked, and what came back: `shown.book`, most often blocked first.
const ANSWERS = [
  ['launched', 'Launched', 'good'],
  ['lighter', 'Lighter punish', 'attack'],
  ['failed', 'Late, blocked or missed', 'hit'],
  ['nothing', 'No attack', 'other'],
];
export function bookBlock({ all, row, book }) {
  if (!book.length) return null;
  const told = launches(all.character);
  const answers = told ? ANSWERS : [['punished', 'Punished', 'good'], ...ANSWERS.slice(2)];
  const legend = el('div', 'ps-legend');
  for (const [, name, kind] of answers) {
    const item = el('span');
    item.append(el('i', `ps-key is-${kind}`), name);
    legend.append(item);
  }
  const holder = el('div');
  function draw(open) {
    holder.replaceChildren(
      table(
        'book',
        ['Move', 'On block', told ? 'Launched' : 'Punished', 'Mostly'],
        book.slice(0, open ? undefined : TOP_BOOK).map((move) => {
          const cell = el('td', 'rk-ps-move', short(move));
          const under = [row === all && characterName(move.character), move.name !== short(move) && move.name].filter(Boolean);
          if (under.length) cell.append(el('small', '', under.join(', ')));
          cell.append(parts(answers.map(([key, , kind]) => ({ kind, uses: move[key] })), move.blocked));
          const usual = el('td', 'rk-r ps-used');
          if (move.usual) usual.append(el('b', '', move.usual.command), ' ', el('small', '', `×${fmt(move.usual.results.punish)}`));
          return [cell, signed(move.frames), rate(told ? move.launched : move.punished, move.blocked), usual];
        }),
      ),
    );
    moreButton(holder, book.length, TOP_BOOK, open, draw);
  }
  draw(false);
  return block('Punish book', 'Blocked at −15 or worse', legend, holder);
}

// ---- Movement ----

const STEPS_TAKEN = [
  ['Sidestep left', 'SSL', (moved) => moved.sidesteps.left, 'left', 'step'],
  ['Sidestep right', 'SSR', (moved) => moved.sidesteps.right, 'right', 'step'],
  ['Sidewalk left', 'SWL', (moved) => moved.sidewalks.left, 'left', 'step'],
  ['Sidewalk right', 'SWR', (moved) => moved.sidewalks.right, 'right', 'step'],
  ['Backdash', 'BD', (moved) => moved.backdashes, 'down', 'dash'],
  ['Wave dash', 'WD', (moved) => moved.waveDashes, 'up', 'dash'],
];

function compassBlock(shown) {
  const { row, others } = shown;
  const ways = STEPS_TAKEN.map(([name, , read, side, kind]) => ({
    name, side, kind,
    value: read(row.movement) / row.movement.rounds,
    ...(others?.movement.rounds && { other: read(others.movement) / others.movement.rounds }),
  }));
  const picture = compass(ways);
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', ways.map((way) => `${way.name} ${way.value.toFixed(1)} per round`).join(', '));
  const legend = el('p', 'ps-caption');
  if (others) legend.append(el('i', 'ps-tickmark'), 'vs others');
  return block('Per round', '', picture, ...(others ? [legend] : []));
}

function movementBlock(shown) {
  const { row, others } = shown;
  const from = sources(shown).map((each) => each.movement);
  const pace = (moved, read, digits = 2) => (moved.rounds ? (read(moved) / moved.rounds).toFixed(digits) : '–');
  const cell = (moved, read) => {
    const node = el('td', moved.games < FEW_GAMES ? 'rk-r is-few' : 'rk-r');
    node.append(el('b', '', pace(moved, read)));
    return node;
  };
  const { games } = row.movement;
  return block(
    'Compared',
    games === row.games.counted ? '' : `${fmt(games)} of ${many(row.games.counted, 'game')}`,
    table(
      'movement',
      ['Movement', ...columns(shown, 'Per round', (each) => each.movement.rounds, 'round'), ...(others ? ['Difference'] : [])],
      STEPS_TAKEN.map(([name, , read]) => [
        name,
        ...from.map((moved) => cell(moved, read)),
        ...(others
          ? [from.every((moved) => moved.rounds) ? signed(pace(from[0], read) - pace(from[1], read), 2) : '–']
          : []),
      ]),
    ),
  );
}

// How many dashes in a row: 1, 2, 3 and so on, with everything from `most` in one line.
function dashBlock({ backdashChains, waveDashChains }) {
  const most = 5;
  const kinds = [['Backdashes', backdashChains], ['Wave dashes', waveDashChains]]
    .map(([name, found]) => {
      const counts = Array.from({ length: most }, (_, at) => found[at] ?? 0);
      counts[most - 1] += found.slice(most).reduce((sum, value) => sum + value, 0);
      return { name, counts, all: counts.reduce((sum, value) => sum + value, 0), longest: found.length };
    })
    .filter(({ all }) => all);
  if (!kinds.length) return null;
  return block(
    'Dashes in a row',
    '',
    table(
      'chains',
      ['In a row', ...kinds.map(({ name, all, longest }) => heading(name, `longest ${longest}`, all < FEW))],
      Array.from({ length: most }, (_, at) => [
        at === most - 1 ? `${most} or more` : String(at + 1),
        ...kinds.map(({ counts, all }) => {
          const cell = share(counts[at], all);
          cell.append(meter(counts[at] / Math.max(...counts)));
          return cell;
        }),
      ]),
    ),
  );
}

// The same per round against each character, most played first. Choosing one compares it with the others.
function opponentBlock(all, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  if (opponents.length < 2) return null;
  const holder = el('div');
  const known = opponents.filter(({ movement: moved }) => moved.games >= FEW_GAMES);
  const paces = [
    ['Sidesteps', (moved) => moved.sidesteps.left + moved.sidesteps.right],
    ['Backdashes', (moved) => moved.backdashes],
    ['Wave dashes', (moved) => moved.waveDashes],
  ].filter(([, read]) => read(all.movement));
  const most = paces.map(([, read]) => Math.max(...known.map(({ movement: moved }) => read(moved) / moved.rounds)));
  function draw(open) {
    holder.replaceChildren(
      table(
        'opponents',
        ['Opponent', 'Rounds', 'Sidestep side', ...paces.map(([name]) => name)],
        opponents.slice(0, open ? undefined : TOP_OPPONENTS).map(({ character, movement: moved }) => {
          const pick = el('button', '', characterName(character));
          pick.type = 'button';
          pick.addEventListener('click', () => choose(character));
          const few = moved.games < FEW_GAMES;
          const { left, right } = moved.sidesteps;
          const { side, part } = sideOf(right, left + right);
          // The side is only a count where it would say more than there is.
          const way = el('span', 'ps-way-cell');
          if (left + right >= HANDFUL) way.append(sideBar(right / (left + right)), el('b', '', `${percent(part, left + right)} ${side}`));
          else way.append('–');
          return [pick, fmt(moved.rounds), way, ...paces.map(([, read]) => (read(moved) / moved.rounds).toFixed(1))].map(
            (value, at) => {
              const cell = el('td', at ? 'rk-r' : '');
              if (few) cell.classList.add('is-few');
              // The deeper the cell, the more of that movement against this character.
              else if (at > 2 && most[at - 3]) cell.style.setProperty('--much', (value / most[at - 3]).toFixed(2));
              cell.append(value);
              return cell;
            },
          );
        }),
      ),
    );
    moreButton(holder, opponents.length, TOP_OPPONENTS, open, draw);
  }
  draw(false);
  return block('By opponent', 'Per round', holder);
}

// ---- The views ----

// Each view's name, title and blocks. `shown` has the character's counts against everyone (`all`), the ones on show
// (`row`) and, with an opponent chosen, those against everyone else (`others`).
export const VIEWS = [
  [
    'offense',
    'Offense',
    (shown, state, { changed }) => {
      const after = followBlocks('afterBlocked', shown, state, (key) => {
        moves.mark(key);
        each?.picture.mark([key, state.beside]);
        changed();
      });
      const moves = moveBlocks(shown, state, {
        changed,
        following: after?.found ?? new Map(),
        follow: (key) => after.follow(key),
      });
      const each = after && eachBlock(shown, state, (key, beside) => after.follow(key, beside));
      // What is used and what it costs, then what comes next, then throws and hands.
      return [
        moves.picture,
        pair([moves.list], [punishedBlock(shown)]),
        ...(each ? [each.block] : []),
        ...(after ? [after.chart, after.results] : []),
        pair([throwBlock(shown)], [executionBlock(shown)]),
      ];
    },
  ],
  [
    'defense',
    'Defense',
    (shown, state, { changed }) => {
      const after = followBlocks('afterBlocking', shown, state, (key) => {
        advantage.picture.mark(key);
        changed();
      });
      const advantage = after && columnBlock(shown, state, (key) => after.follow(key));
      return [
        ...(after ? [advantage.block, after.habits ? pair([after.habits], [after.chart]) : after.chart, after.results] : []),
        ...(shown.book.length
          ? [pair([bookBlock(shown)], [punishBlock(shown), breakBlock(shown)])]
          : [pair([breakBlock(shown)], [punishBlock(shown)])]),
      ];
    },
  ],
  [
    'movement',
    'Movement',
    (shown, state, { choose }) => {
      const { row, others, all } = shown;
      if (!row.movement) return [empty('No movement counted.')];
      return [
        pair(
          [compassBlock(shown), ...(others ? [movementBlock(shown)] : [])],
          [dashBlock(row.movement)],
        ),
        ...(others ? [] : [opponentBlock(all, choose)].filter(Boolean)),
      ];
    },
  ],
];
