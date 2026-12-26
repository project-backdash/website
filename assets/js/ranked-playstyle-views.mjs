// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character: every choice as a share of all of
// them, or against one opponent's character beside the same share against the others. Every value is set as text, never
// as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { select } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { el, fmt, section, empty } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { ACTIONS, BREAKS, STEPS } from '/assets/js/playstyle-data.mjs?v=f2c0dc0124';

export const FILTERS = [
  ['neutral', 'Neutral'],
  ['okizeme', 'Okizeme'],
  ['combo', 'Combo'],
  ['wakeUp', 'Wake-up'],
  ['unknown', 'Unknown'],
  ['all', 'All'],
];
const RESULTS = [
  ['late', 'Right button, too late'],
  ['wrong', 'Wrong button'],
  ['noPress', 'No press'],
];
// The rows shown before "Show all".
const TOP_MOVES = 15;
const TOP_OPPONENTS = 10;
// Fewer than this says little, and fewer than a handful is shown as a plain count.
const FEW_MOVES = 100;
const FEW = 30;
const HANDFUL = 10;
// Fewer games than this against one character come from an evening or two and say little about the matchup.
export const FEW_GAMES = 10;

export const many = (value, one, more = `${one}s`) => `${fmt(value)} ${value === 1 ? one : more}`;
const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
const signed = (value, digits = 0) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(digits);

// ---- Tables ----

// "18.8%" over how often that was; "2 of 9" where a percentage would say more than there is.
function rate(part, of, digits = 0, few = FEW) {
  const cell = el('td', 'rk-r');
  if (!of) cell.append('–');
  else if (of < HANDFUL) cell.append(`${fmt(part)} of ${fmt(of)}`);
  else cell.append(el('b', '', part ? `${((100 * part) / of).toFixed(digits)}%` : '0%'), el('small', '', part ? fmt(part) : ''));
  if (of < few) cell.classList.add('is-few');
  return cell;
}
function moveCell(row) {
  const cell = el('td', 'rk-ps-move', row.command);
  if (row.name) cell.append(el('small', '', row.name));
  if (['EWGF', 'WGF'].includes(row.name)) cell.classList.add('named-fist');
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

// `rows` are lists of cells, or { cells, inner } for a row that opens to more rows of the same columns.
function table(name, heads, rows, opened) {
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
  const add = (cells) => {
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
    return line;
  };
  for (const row of rows) {
    if (Array.isArray(row)) {
      add(row);
      continue;
    }
    const { key, title, cells, inner } = row;
    const button = el('button', 'row-toggle', title);
    button.type = 'button';
    add([button, ...cells]);
    const lines = inner.map(add);
    const show = () => {
      button.setAttribute('aria-expanded', String(opened.has(key)));
      for (const line of lines) line.hidden = !opened.has(key);
    };
    for (const line of lines) line.className = 'inner-row';
    button.addEventListener('click', () => {
      if (!opened.delete(key)) opened.add(key);
      show();
    });
    show();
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
const named = (item) => `${item.command}\n${item.name}`;

// ---- Offense ----

// The situation stays when the character changes, so the same one can be compared across them.
function moveBlock(shown, state, changed) {
  const { all } = shown;
  const holder = el('div');
  const filters = FILTERS.filter(([id]) => id !== 'unknown' || all.moves.some((move) => move.unknown));
  if (!filters.some(([id]) => id === state.filter)) state.filter = 'neutral';
  const bar = el('div', 'rk-ps-bar');
  bar.append(
    picker('Situation', filters, state.filter, (key) => {
      state.filter = key;
      draw(false);
      changed();
    }),
  );
  function draw(open) {
    const key = state.filter;
    const from = sources(shown);
    const rows = together(from.map((each) => each.moves), named, key);
    const uses = from.map((each) => total(each.moves, key));
    const frames = rows.some(({ item }) => item.onBlock !== null);
    const lines = rows.slice(0, open ? undefined : TOP_MOVES).map(({ item, uses: used }) => [
      moveCell(item),
      ...(frames ? [item.onBlock === null ? '–' : signed(item.onBlock)] : []),
      ...uses.map((of, at) => rate(used[at], of, 1, FEW_MOVES)),
    ]);
    // Only Devil Jin's two fists are told apart for certain.
    const fists = (each, name) => total(each.moves.filter((move) => move.name === name), key);
    if (all.character === 'devil_jin' && rows.some(({ item }) => item.name === 'EWGF')) {
      const line = [el('td', 'rk-ps-move', 'Electric rate')];
      line[0].append(el('small', '', 'EWGF of all EWGF and WGF'));
      if (frames) line.push('');
      for (const each of from) line.push(rate(fists(each, 'EWGF'), fists(each, 'EWGF') + fists(each, 'WGF')));
      lines.push(line);
    }
    const heads = columns(shown, 'Share', (each) => total(each.moves, key), 'move', FEW_MOVES);
    holder.replaceChildren(
      rows.length ? table('moves', ['Move', ...(frames ? ['On block'] : []), ...heads], lines) : empty('No moves'),
    );
    if (rows.length && all.character === 'devil_jin') holder.querySelector('tbody').lastChild.classList.add('sum-row');
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
  }
  draw(false);
  return block('Moves', '', bar, holder);
}

function throwBlock(shown) {
  const { row, others } = shown;
  const from = sources(shown);
  const rows = together(from.map((each) => each.throws), named, 'uses');
  const uses = from.map((each) => total(each.throws, 'uses'));
  const note = `${many(uses[0], 'try', 'tries')}, ${fmt(total(row.throws, 'broken'))} broken`;
  if (!rows.length) return block('Throws', '', empty('No throws'));
  return block(
    'Throws',
    note,
    table(
      'throws',
      ['Throw', 'Break', ...columns(shown, 'Share', (each) => total(each.throws, 'uses'), 'try', FEW, 'tries'), ...(others ? [] : ['Broken'])],
      rows.map(({ item, uses: used }) => [
        moveCell(item),
        item.breaks.join(' / ') || '–',
        ...uses.map((of, at) => rate(used[at], of)),
        ...(others ? [] : [fmt(item.broken)]),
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
// Always in this order, so a choice stays in its place from one frame range to the next.
const CHOICES = [
  ['attack', 'Attack'],
  ['throw', 'Throw'],
  ['block', 'Block'],
  ['duck', 'Duck'],
  ['backdash', 'Backdash'],
  ['waveDash', 'Wave dash'],
  ['sidestepLeft', 'Sidestep left'],
  ['sidestepRight', 'Sidestep right'],
  ['sidewalkLeft', 'Sidewalk left'],
  ['sidewalkRight', 'Sidewalk right'],
  ['hit', 'Got hit'],
  ['other', 'Other'],
];
if (CHOICES.length !== ACTIONS.length) throw new Error('An action after a block has no name.');

function afterBlock(title, kind, shown, state, changed) {
  const { all } = shown;
  if (!all[kind]) return null;
  const at = () => STEPS.indexOf(state[kind]);
  const holder = el('div');
  const choices = CHOICES.filter(([key]) => total(all[kind], key));
  // How often each range came up is beside it, so an empty one need not be opened.
  const ranges = STEPS.map((frames, index) => [
    String(frames),
    `${STEP_NAMES[frames]} (${fmt(shown.row[kind]?.[index].chances ?? 0)})`,
  ]);
  const field = picker('Frames', ranges, String(state[kind]), (key) => {
    state[kind] = Number(key);
    draw();
    changed();
  });
  field.querySelector('select').setAttribute('aria-label', `${title}: frames`);
  function draw() {
    const none = { chances: 0, attacks: [] };
    const from = sources(shown).map((each) => each[kind]?.[at()] ?? none);
    const heads = columns(shown, 'Share', (each) => each[kind]?.[at()].chances ?? 0, 'time');
    const cells = (key) => from.map((step) => rate(step[key] ?? 0, step.chances));
    const attacks = together(from.map((step) => step.attacks), (item) => item.command, 'uses').slice(0, 10);
    holder.replaceChildren(
      table(
        kind === 'afterBlocked' ? 'blocked' : 'blocking',
        ['Next', ...heads],
        choices.map(([key, name]) =>
          key === 'attack' && attacks.length
            ? {
                key: `${kind}:attack`,
                title: name,
                cells: cells(key),
                inner: attacks.map(({ item, uses }) => [item.command, ...from.map((step, i) => rate(uses[i], step.chances))]),
              }
            : [name, ...cells(key)],
        ),
        state.opened,
      ),
    );
  }
  draw();
  const { movement, games } = shown.row;
  const note = movement && movement.games !== games.counted ? `${fmt(movement.games)} of ${many(games.counted, 'game')}` : '';
  return block(title, note, field, holder);
}

// ---- Defense ----

function breakBlock(shown, state) {
  const chances = (each) => total(Object.values(each.throwBreaks), 'chances');
  const from = sources(shown);
  const cells = (key, result) => from.map(({ throwBreaks }) => rate(throwBreaks[key][result], throwBreaks[key].chances));
  return block(
    'Throw breaks',
    '',
    table(
      'breaks',
      ['Break', ...columns(shown, 'Broke', chances, 'throw')],
      BREAKS.map((key) => ({
        key: `break:${key}`,
        title: key,
        cells: cells(key, 'broke'),
        inner: RESULTS.map(([result, name]) => [name, ...cells(key, result)]),
      })),
      state.opened,
    ),
  );
}

// The usual punishes with how often each landed, one under the other.
function responses(items) {
  if (!items.length) return '–';
  const cell = el('td', 'rk-r rk-ps-said');
  for (const { command, uses } of items) {
    const line = el('span');
    line.append(el('b', '', command), ' ', el('small', '', `×${fmt(uses)}`));
    cell.append(line);
  }
  return cell;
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
      ['On block', ...columns(shown, 'Punished', chances, 'chance'), ...(others ? [] : ['Most used'])],
      rows.map((item, index) => [
        index === rows.length - 1 ? `−${item.frames} and worse` : `−${item.frames}`,
        ...from.map(({ rows }) => rate(rows[index].punished, rows[index].punished + rows[index].missed)),
        ...(others ? [] : [responses(item.responses)]),
      ]),
    ),
  );
}

// ---- Movement ----

const STEPS_TAKEN = [
  ['Sidestep left', 'SSL', (moved) => moved.sidesteps.left],
  ['Sidestep right', 'SSR', (moved) => moved.sidesteps.right],
  ['Sidewalk left', 'SWL', (moved) => moved.sidewalks.left],
  ['Sidewalk right', 'SWR', (moved) => moved.sidewalks.right],
  ['Backdash', 'BD', (moved) => moved.backdashes],
  ['Wave dash', 'WD', (moved) => moved.waveDashes],
];

function movementBlock(shown) {
  const { row, others } = shown;
  const from = sources(shown).map((each) => each.movement);
  const pace = (moved, read, digits = 2) => (moved.rounds ? (read(moved) / moved.rounds).toFixed(digits) : '–');
  const cell = (moved, read) => {
    const node = el('td', moved.games < FEW_GAMES ? 'rk-r is-few' : 'rk-r');
    node.append(el('b', '', pace(moved, read)), el('small', '', fmt(read(moved))));
    return node;
  };
  const { games } = row.movement;
  return block(
    'Per round',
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
      ['In a row', heading('Share', many(all, 'time'), all < FEW)],
      counts.map((value, at) => [at === most - 1 ? `${most} or more` : String(at + 1), rate(value, all)]),
    ),
  );
}

// The same per round against each character, most played first. Choosing one compares it with the others.
function opponentBlock(all, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  if (opponents.length < 2) return null;
  const holder = el('div');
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
    (shown, state, { changed }) => [
      pair(
        [moveBlock(shown, state, changed)],
        [
          afterBlock(`After ${characterName(shown.all.character)} is blocked`, 'afterBlocked', shown, state, changed),
          throwBlock(shown),
        ],
      ),
    ],
  ],
  [
    'defense',
    'Defense',
    (shown, state, { changed }) => [
      pair(
        [afterBlock(`After ${characterName(shown.all.character)} blocks`, 'afterBlocking', shown, state, changed)],
        [breakBlock(shown, state), punishBlock(shown)],
      ),
    ],
  ],
  [
    'movement',
    'Movement',
    (shown, state, { choose }) => {
      const { row, others, all } = shown;
      if (!row.movement) return [empty('No movement counted.')];
      return [
        pair(
          [movementBlock(shown), ...(others ? [] : [opponentBlock(all, choose)])],
          [
            chains('Backdashes in a row', row.movement.backdashChains, 5),
            chains('Wave dashes in a row', row.movement.waveDashChains, 4),
          ],
        ),
      ];
    },
  ],
];
