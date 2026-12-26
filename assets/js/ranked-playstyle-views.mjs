// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character: the moves used, what follows a
// blocked one, throws, punishes and movement, against everyone or against one opponent's character beside the others.
// Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { select } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { el, fmt, section, empty } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { ACTIONS, BREAKS, STEPS, named } from '/assets/js/playstyle-data.mjs?v=7039cdbacd';
import { compass, flowchart, frameColumns, frameLine, meter, parts, percent, signed } from '/assets/js/playstyle-charts.mjs?v=427fb8a800';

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
  ['wrong', 'Wrong button', 'throw'],
  ['noPress', 'No press', 'other'],
];
// The rows shown before "Show all".
const TOP_MOVES = 12;
const TOP_CHOICES = 8;
const TOP_FLOWS = 7;
const TOP_OPPONENTS = 10;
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

function table(name, heads, rows) {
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
function block(title, note, ...content) {
  const box = el('section');
  box.setAttribute('aria-label', title);
  const panel = el('div', 'rk-panel rk-tab-panel');
  panel.append(...content);
  box.append(section(title, note), panel);
  return box;
}
function pair(...sides) {
  const node = el('div', 'rk-ps-pair');
  for (const blocks of sides) {
    const side = el('div');
    side.append(...blocks.filter(Boolean));
    node.append(side);
  }
  return node;
}
// A list's button for the rows after the first `top`.
function moreButton(holder, rows, top, open, draw) {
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
  function line() {
    const [used] = uses();
    const moves = shown.row.moves.filter((move) => move[state.filter] && move.onBlock !== null && move[state.filter] >= used / 500);
    picture.replaceChildren(
      ...(moves.length
        ? [
            frameLine(
              moves.map((move) => ({
                key: moveKey(move),
                label: short(move),
                words: move.name.split(' '),
                name: move.name && move.name !== short(move) ? move.name : `${percent(move[state.filter], used, 1)} of moves`,
                note: many(move[state.filter], 'time'),
                share: percent(move[state.filter], used, 1),
                onBlock: move.onBlock,
                uses: move[state.filter],
                picks: following.has(moveKey(move)),
              })),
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
    const frames = rows.some(({ item }) => item.onBlock !== null);
    const most = Math.max(...rows.flatMap(({ uses: used }) => used.map((n, at) => (of[at] ? n / of[at] : 0))));
    const lines = rows.slice(0, open ? undefined : TOP_MOVES).map(({ item, uses: used }) => {
      const cell = moveCell(item);
      cell.append(meter(used[0] / (of[0] || 1) / most, from[1] && used[1] / (of[1] || 1) / most));
      const onBlock = el('td', 'rk-r', item.onBlock === null ? '–' : signed(item.onBlock));
      if (item.onBlock !== null && item.onBlock <= -10) onBlock.classList.add('is-punishable');
      return [
        cell,
        ...(frames ? [onBlock] : []),
        ...of.map((each, at) => share(used[at], each, 1, FEW_MOVES)),
        ...(from[1] ? [] : [fmt(used[0])]),
      ];
    });
    // Only Devil Jin's two fists are told apart for certain.
    const fists = (each, name) => total(each.moves.filter((move) => move.name === name), key);
    const electric = all.character === 'devil_jin' && rows.some(({ item }) => item.name === 'EWGF');
    if (electric) {
      const tell = el('td', 'rk-ps-move', 'Electric rate');
      tell.append(el('small', '', 'EWGF of all EWGF and WGF'));
      lines.push([
        tell,
        ...(frames ? [''] : []),
        ...from.map((each) => share(fists(each, 'EWGF'), fists(each, 'EWGF') + fists(each, 'WGF'))),
        ...(from[1] ? [] : ['']),
      ]);
    }
    const heads = columns(shown, 'Share', (each) => total(each.moves, key), 'move', FEW_MOVES);
    holder.replaceChildren(
      rows.length
        ? table('moves', ['Move', ...(frames ? ['On block'] : []), ...heads, ...(from[1] ? [] : ['Times'])], lines)
        : empty('No moves'),
    );
    if (electric) holder.querySelector('tbody').lastChild.classList.add('sum-row');
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
    line();
  }
  draw(false);
  return {
    picture: block('Moves', '', situation, picture),
    list: block('Most used', '', holder),
    mark: (key) => picture.firstChild?.mark(key),
  };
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
  hit: ['Got hit', 'other'],
  other: ['Other', 'other'],
};
const KINDS = [
  ['attack', 'Attack'],
  ['throw', 'Throw'],
  ['step', 'Sidestep'],
  ['dash', 'Dash'],
  ['guard', 'Block or duck'],
  ['other', 'Got hit or other'],
];
if (Object.keys(CHOICES).length !== ACTIONS.length - 1) throw new Error('An action after a block has no name.');

// Every attack is a choice of its own beside the other actions, most frequent first.
function choices(step) {
  const found = [
    ...step.attacks.map(({ command, uses }) => ({ key: `attack ${command}`, label: command, kind: 'attack', uses })),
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
            frames: null,
          })),
        );
  for (const { key, now, who = '', ...rest } of moves.sort((a, b) => b.now.chances - a.now.chances))
    found.set(key, { group: 'Moves', label: short(now), name: now.name, who, now, ...rest });
  return found;
}

// The habits worth knowing: the one choice made most often after a move, where it came up often enough to say so.
function habits(found, few) {
  return [...found]
    .filter(([, { group, now }]) => group === 'Moves' && now.chances >= few)
    .map(([key, situation]) => {
      const usual = choices(situation.now).find((choice) => !['hit', 'other', 'attack', 'block'].includes(choice.key));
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
  const usual = habits(found, others ? 10 : 25);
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
  field.classList.add('ps-blocked');
  const control = field.querySelector('select');
  const entries = [...control.options];
  for (const name of ['Moves', 'Frames']) {
    const group = el('optgroup');
    group.label = name;
    group.append(...entries.filter((_, at) => options[at][1].group === name));
    if (group.children.length) control.append(group);
  }
  function draw(open) {
    const { group, label, name, who, frames, now, rest } = found.get(String(state[kind]));
    // One opponent's own move was never blocked from another.
    const compared = others && (kind === 'afterBlocked' || group === 'Frames');
    control.value = String(state[kind]);
    const every = choices(now);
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
          ...(compared && { other: rest?.chances ? said(before.get(choice.key) ?? 0, rest.chances) : '–' }),
        })),
        ['Next', 'Share', compared ? 'vs others' : 'Times'],
      ),
    );
    moreButton(holder, every.length, TOP_CHOICES + 1, open, draw);
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.key === state[kind]));
  }
  function follow(key) {
    state[kind] = key;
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
    button.append(from, arrow, el('span', '', choice.label), often);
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
    chart: block(kind === 'afterBlocked' ? `After ${name} is blocked` : `After ${name} blocks`, note, field, holder),
    habits: usual.length ? block('Flowcharts', '', list) : null,
  };
}

// ---- Defense ----

function columnBlock(shown, state, follow) {
  const steps = shown.row.afterBlocking;
  const ranges = [...STEPS.entries()].reverse().flatMap(([at, frames]) => {
    const step = steps[at];
    if (!step.chances) return [];
    const uses = Object.fromEntries(KINDS.map(([kind]) => [kind, 0]));
    uses.attack = step.attack;
    for (const [key, [, kind]] of Object.entries(CHOICES)) uses[kind] += step[key];
    return [{
      key: String(frames),
      title: Math.abs(frames) === 10 ? `${frames > 0 ? '≥' : '≤'} ${signed(frames)}` : STEP_NAMES[frames],
      name: STEP_NAMES[frames],
      chances: step.chances,
      parts: KINDS.map(([kind, name]) => ({ kind, name, uses: uses[kind] })),
    }];
  });
  const picture = frameColumns(ranges, KINDS, state.afterBlocking, follow);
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
  );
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

// How many in a row: 1, 2, 3 and so on, with everything from `most` in one line.
function chains(title, found, most) {
  const counts = Array.from({ length: most }, (_, at) => found[at] ?? 0);
  counts[most - 1] += found.slice(most).reduce((sum, value) => sum + value, 0);
  const all = counts.reduce((sum, value) => sum + value, 0);
  if (!all) return null;
  return block(
    title,
    `Longest ${found.length}`,
    table(
      'chains',
      ['In a row', heading('Share', '', all < FEW), 'Times'],
      counts.map((value, at) => {
        const cell = el('td', '', at === most - 1 ? `${most} or more` : String(at + 1));
        cell.append(meter(value / Math.max(...counts)));
        return [cell, share(value, all), fmt(value)];
      }),
    ),
  );
}

// The same per round against each character, most played first. Choosing one compares it with the others.
function opponentBlock(all, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  if (opponents.length < 2) return null;
  const holder = el('div');
  const known = opponents.filter(({ movement: moved }) => moved.games >= FEW_GAMES);
  const most = STEPS_TAKEN.map(([, , read]) => Math.max(...known.map(({ movement: moved }) => read(moved) / moved.rounds)));
  function draw(open) {
    holder.replaceChildren(
      table(
        'opponents',
        [
          'Opponent',
          'Rounds',
          ...STEPS_TAKEN.map(([name, short]) => {
            const head = el('abbr', '', short);
            head.title = name;
            return head;
          }),
        ],
        opponents.slice(0, open ? undefined : TOP_OPPONENTS).map(({ character, movement: moved }) => {
          const pick = el('button', '', characterName(character));
          pick.type = 'button';
          pick.addEventListener('click', () => choose(character));
          const few = moved.games < FEW_GAMES;
          return [pick, fmt(moved.rounds), ...STEPS_TAKEN.map(([, , read]) => (read(moved) / moved.rounds).toFixed(1))].map(
            (value, at) => {
              const cell = el('td', at ? 'rk-r' : '');
              if (few) cell.classList.add('is-few');
              // The deeper the cell, the more of that movement against this character.
              else if (at > 1 && most[at - 2]) cell.style.setProperty('--much', (value / most[at - 2]).toFixed(2));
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
        changed();
      });
      const moves = moveBlocks(shown, state, {
        changed,
        following: after?.found ?? new Map(),
        follow: (key) => after.follow(key),
      });
      return [
        moves.picture,
        ...(after ? [after.habits ? pair([after.habits], [after.chart]) : after.chart] : []),
        pair([moves.list], [throwBlock(shown)]),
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
        ...(after ? [advantage.block, after.habits ? pair([after.habits], [after.chart]) : after.chart] : []),
        pair([breakBlock(shown)], [punishBlock(shown)]),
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
          [
            chains('Backdashes in a row', row.movement.backdashChains, 5),
            chains('Wave dashes in a row', row.movement.waveDashChains, 4),
          ],
        ),
        ...(others ? [] : [opponentBlock(all, choose)].filter(Boolean)),
      ];
    },
  ],
];
