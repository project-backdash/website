// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character against everyone or against one
// opponent's character. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, fmt, face, section, empty } from '/assets/js/ranked-kit.mjs?v=7d3bca512b';
import { ACTIONS, BREAKS } from '/assets/js/playstyle-data.mjs?v=de2dd33f93';

const FILTERS = [
  ['all', 'All'],
  ['neutral', 'Neutral'],
  ['okizeme', 'Okizeme'],
  ['combo', 'Combo'],
  ['wakeUp', 'Wake-up'],
  ['unknown', 'Unknown'],
];
const RESULTS = [
  ['broke', 'Broke it'],
  ['late', 'Right button, too late'],
  ['wrong', 'Wrong button'],
  ['noPress', 'No press'],
];
// The rows shown before "Show all": moves about as tall as the tables beside them.
const TOP_MOVES = 25;
const TOP_OPPONENTS = 10;
// Shares of fewer than this many are shown faded.
const FEW_MOVES = 100;
const FEW = 30;
// Fewer games than this against one character come from an evening or two and say little about the matchup.
export const FEW_GAMES = 10;

export const many = (value, one, more = `${one}s`) => `${fmt(value)} ${value === 1 ? one : more}`;
export const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
const percent = (value, of) => `${((100 * value) / of).toFixed(1)}%`;
const whole = (value, of) => Math.round((100 * value) / of);

// "220 of 226 games": movement and the choices after a block need every move of a game, which a few games lack.
const measured = (row, unit = 'game') =>
  row.movement.games === row.games.counted
    ? many(row.games.counted, unit)
    : `${fmt(row.movement.games)} of ${many(row.games.counted, unit)}`;

function share(value, of, few = FEW) {
  const cell = el('span', '', of ? percent(value, of) : '–');
  if (of && of < few) {
    cell.className = 'rk-faint';
    cell.title = 'Few counted';
  }
  return cell;
}
// "12 times", and plainly when that is too few to go by.
function times(value) {
  const node = el('span', '', many(value, 'time'));
  if (value && value < FEW) node.append(' · ', el('b', '', 'Too few'));
  return node;
}
function moveCell(row) {
  const cell = el('td', 'rk-ps-move', row.command);
  if (row.name) cell.append(el('small', '', row.name));
  return cell;
}
// `columns` holds each heading as a word, or as the long word, its short form for narrow tables, or its own node.
function table(name, columns, rows) {
  const node = el('table', `rk-mtab rk-ps-table rk-ps-${name}`);
  const heads = el('tr');
  for (const [index, column] of columns.entries()) {
    const head = el('th', index ? 'rk-r' : '');
    head.scope = 'col';
    if (Array.isArray(column)) head.append(el('span', 'rk-long', column[0]), el('span', 'rk-short', column[1]));
    else head.append(column);
    heads.append(head);
  }
  const head = el('thead');
  head.append(heads);
  const body = el('tbody');
  for (const row of rows) {
    const line = el('tr');
    for (const [index, value] of row.entries()) {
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
function pair(...columns) {
  const node = el('div', 'rk-ps-pair');
  for (const blocks of columns) {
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
  more.addEventListener('click', () => {
    draw(!open);
    holder.lastChild.focus();
  });
  holder.append(more);
}

// ---- Offense ----

// The filter stays when the character changes, so the same situation can be compared across them.
function moveBlock(row, state) {
  const seg = el('div', 'rk-seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Situation');
  const sum = el('span', 'rk-faint');
  sum.setAttribute('role', 'status');
  const bar = el('div', 'rk-ps-bar');
  bar.append(seg, sum);
  const holder = el('div');
  // The situations add up to All; one the character has no use in "Unknown" for has no such button.
  const filters = FILTERS.filter(([id]) => id !== 'unknown' || row.moves.some((move) => move.unknown));
  if (!filters.some(([id]) => id === state.filter)) state.filter = 'all';
  const buttons = filters.map(([id, title]) => {
    const button = el('button', '', title);
    button.type = 'button';
    button.addEventListener('click', () => {
      state.filter = id;
      draw(false);
    });
    seg.append(button);
    return button;
  });
  function draw(open) {
    for (const [index, button] of buttons.entries())
      button.setAttribute('aria-pressed', String(filters[index][0] === state.filter));
    const key = state.filter;
    const rows = row.moves.filter((move) => move[key]).sort((a, b) => b[key] - a[key]);
    const uses = total(rows, key);
    sum.textContent = many(uses, 'use');
    holder.replaceChildren(
      rows.length
        ? table(
            'moves',
            ['Move', 'Uses', 'Share'],
            rows
              .slice(0, open ? undefined : TOP_MOVES)
              .map((move) => [moveCell(move), fmt(move[key]), share(move[key], uses, FEW_MOVES)]),
          )
        : empty('No moves'),
    );
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
  }
  draw(false);
  return block('Moves used', many(row.moves.length, 'different move'), bar, holder);
}

function throwBlock(row) {
  const uses = total(row.throws, 'uses');
  const rows = [...row.throws].sort((a, b) => b.uses - a.uses);
  return block(
    'Throws used',
    many(uses, 'throw'),
    rows.length
      ? table(
          'throws',
          ['Throw', 'Break', 'Uses', 'Share', ['Opponent broke', 'Broken']],
          rows.map((item) => [
            moveCell(item),
            item.breaks.join(' / ') || '–',
            fmt(item.uses),
            share(item.uses, uses),
            fmt(item.broken),
          ]),
        )
      : empty('No throws'),
  );
}

// ---- Defense ----

function breakBlock(row) {
  const heads = BREAKS.map((key) => {
    const head = el('span', '', key);
    head.append(el('small', '', many(row.throwBreaks[key].chances, 'chance')));
    return head;
  });
  return block(
    'Throw breaks',
    many(total(Object.values(row.throwBreaks), 'chances'), 'chance'),
    table(
      'breaks',
      ['Result', ...heads],
      RESULTS.map(([result, title]) => [
        title,
        ...BREAKS.map((key) => {
          const cell = el('td', 'rk-r');
          cell.append(
            el('b', '', fmt(row.throwBreaks[key][result])),
            ' ',
            share(row.throwBreaks[key][result], row.throwBreaks[key].chances),
          );
          return cell;
        }),
      ]),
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

function punishBlock(row) {
  if (!row.blockPunishes) return null;
  const { games, rows } = row.blockPunishes;
  return block(
    'Block punishes',
    `${fmt(games)} of ${many(row.games.counted, 'game')}`,
    table(
      'blocks',
      ['Block', 'Punished', 'Missed', 'Rate', ['Top responses', 'Responses']],
      rows.map((item, index) => [
        index === rows.length - 1 ? `≤ −${item.frames}` : `−${item.frames}`,
        fmt(item.punished),
        fmt(item.missed),
        share(item.punished, item.punished + item.missed),
        responses(item.responses),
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
const ACTION_NAMES = {
  attack: 'Attack',
  throw: 'Throw',
  sidestepLeft: 'Sidestep left',
  sidestepRight: 'Sidestep right',
  sidewalkLeft: 'Sidewalk left',
  sidewalkRight: 'Sidewalk right',
  backdash: 'Backdash',
  waveDash: 'Wave dash',
  block: 'Block',
  duck: 'Duck',
  hit: 'Got hit',
  other: 'Other',
};

function legend(rows) {
  const list = el('ul', 'rk-ps-key');
  for (const action of ACTIONS.filter((each) => rows.some((row) => row[each]))) {
    const item = el('li');
    item.append(el('i', `rk-ps-${action}`), ACTION_NAMES[action]);
    list.append(item);
  }
  return list;
}

// One bar of everything done from a step, each part as wide as its share.
function actionBar(row) {
  const bar = el('div', 'rk-ps-parts');
  const said = [];
  for (const action of ACTIONS.filter((each) => row[each])) {
    const part = whole(row[action], row.chances);
    const piece = el('i', `rk-ps-${action}`, part >= 8 ? `${part}%` : '');
    piece.style.flexGrow = String(row[action]);
    piece.title = `${ACTION_NAMES[action]} ${part}% · ${many(row[action], 'time')}`;
    bar.append(piece);
    said.push(`${ACTION_NAMES[action]} ${part}%`);
  }
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', said.join(', '));
  return bar;
}

// `notes` says what a step means, by its frames.
function afterBlock(title, row, rows, notes) {
  if (!rows) return null;
  const list = el('ol', 'rk-ps-steps');
  for (const step of rows) {
    const item = el('li', step.chances < FEW ? 'is-few' : '');
    const head = el('div', 'rk-ps-step');
    head.append(el('b', '', STEP_NAMES[step.frames]));
    if (notes[step.frames]) head.append(el('em', '', notes[step.frames]));
    head.append(times(step.chances));
    item.append(head);
    if (step.chances) item.append(actionBar(step));
    if (step.attacks.length) {
      const best = el('p', 'rk-ps-top');
      best.append(el('i', 'rk-ps-attack'));
      for (const { command, uses } of step.attacks) {
        const move = el('span');
        move.append(el('b', '', command), ` ×${fmt(uses)}`);
        best.append(move);
      }
      item.append(best);
    }
    list.append(item);
  }
  return block(title, `${many(total(rows, 'chances'), 'time')} · ${measured(row)}`, legend(rows), list);
}

// ---- Movement ----

const PACES = [
  ['Backdashes', (moved) => moved.backdashes],
  ['Wave dashes', (moved) => moved.waveDashes],
  ['Sidesteps', ({ sidesteps }) => sidesteps.left + sidesteps.right],
  ['Sidewalks', ({ sidewalks }) => sidewalks.left + sidewalks.right],
];
const SIDES = [
  ['Sidestep', 'sidesteps'],
  ['Sidewalk', 'sidewalks'],
];
const pace = (moved, read) => (read(moved) / moved.rounds).toFixed(1);

function paces(row, all) {
  const list = el('dl', 'rk-stats');
  for (const [label, read] of PACES) {
    const item = el('div');
    const number = el('dd', '', pace(row.movement, read));
    if (row !== all) number.append(el('small', '', `${pace(all.movement, read)} overall`));
    item.append(el('dt', 'rk-cap', label), number);
    list.append(item);
  }
  const box = el('section');
  box.setAttribute('aria-label', 'Per round');
  const panel = el('div', 'rk-panel rk-ps-counted');
  panel.append(list);
  box.append(section('Per round', `${measured(row)} · ${many(row.movement.rounds, 'round')}`), panel);
  return box;
}

// Left and right as one bar, both as the character sees them, whichever side of the screen they are on.
function sideBar(key, { left, right }, named) {
  const bar = el('div', named ? 'rk-ps-parts' : 'rk-ps-parts is-thin');
  const kind = key === 'sidewalks' ? 'sidewalk' : 'sidestep';
  for (const [action, uses] of [
    [`${kind}Left`, left],
    [`${kind}Right`, right],
  ]) {
    if (!uses) continue;
    const piece = el('i', `rk-ps-${action}`, named ? `${whole(uses, left + right)}%` : '');
    piece.style.flexGrow = String(uses);
    bar.append(piece);
  }
  return bar;
}

function sides(row, all) {
  const list = el('ul', 'rk-ps-sides');
  let sum = 0;
  for (const [title, key] of SIDES) {
    const { left, right } = row.movement[key];
    sum += left + right;
    const item = el('li', left + right < FEW ? 'is-few' : '');
    const head = el('div', 'rk-ps-step');
    head.append(el('b', '', title), times(left + right));
    const ends = el('div', 'rk-ps-ends');
    ends.append(el('span', '', `Left ${fmt(left)}`), el('span', '', `Right ${fmt(right)}`));
    item.append(head, sideBar(key, { left, right }, true), ends);
    const usual = all.movement[key];
    if (row !== all) {
      const part = whole(usual.left, usual.left + usual.right || 1);
      item.append(el('p', 'rk-ps-usual', `Overall ${part}% left, ${100 - part}% right`));
    }
    list.append(item);
  }
  return block('Left and right', many(sum, 'time'), list);
}

// How many in a row: 1, 2, 3 and so on, with everything from `most` in one line.
function chains(title, found, most) {
  const counts = Array.from({ length: most }, (_, at) => found[at] ?? 0);
  counts[most - 1] += found.slice(most).reduce((sum, value) => sum + value, 0);
  const all = counts.reduce((sum, value) => sum + value, 0);
  if (!all) return block(title, '', empty('None'));
  const box = el('div', 'rk-ps-lens');
  for (const [at, value] of counts.entries()) {
    const bar = el('span', 'rk-bar');
    const fill = el('i');
    fill.style.width = `${(100 * value) / Math.max(...counts)}%`;
    bar.append(fill);
    const said = el('span');
    said.append(el('b', '', fmt(value)), percent(value, all));
    box.append(el('span', '', at === most - 1 ? `${most} or more` : String(at + 1)), bar, said);
  }
  return block(title, `${many(all, 'time')} · Longest ${found.length}`, box);
}

function sideCell(key, { left, right }) {
  const cell = el('td', 'rk-ps-lr');
  const all = left + right;
  if (!all) {
    cell.append('–');
    return cell;
  }
  const line = el('div');
  line.append(
    el('b', '', `${whole(left, all)}%`),
    sideBar(key, { left, right }, false),
    el('b', '', `${100 - whole(left, all)}%`),
  );
  cell.append(line, el('small', '', many(all, 'time')));
  if (all < FEW) cell.classList.add('is-few');
  return cell;
}
function sideHead(title, short) {
  const head = el('span', 'rk-ps-lrh');
  head.append(
    el('small', '', 'Left'),
    el('span', 'rk-long', title),
    el('span', 'rk-short', short),
    el('small', '', 'Right'),
  );
  return head;
}

// The movement against each character, the most played first, under the character's own.
function opponentBlock(all, row, state, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  const holder = el('div');
  const line = (each) => {
    const pick = el('button');
    pick.type = 'button';
    if (each !== all) pick.append(face(each.character, 40));
    pick.append(el('span', '', each === all ? 'All' : characterName(each.character)));
    pick.addEventListener('click', () => choose(each === all ? null : each.character));
    const who = el('td', 'rk-ps-who');
    who.append(pick);
    const { games: played } = each.movement;
    const counted = each.games.counted;
    const games = el('td', 'rk-r', played === counted ? fmt(played) : `${fmt(played)} of ${fmt(counted)}`);
    games.append(el('small', '', many(each.movement.rounds, 'round')));
    return [
      who,
      games,
      ...SIDES.map(([, key]) => sideCell(key, each.movement[key])),
      ...PACES.slice(0, 2).map(([, read]) => pace(each.movement, read)),
    ];
  };
  function draw(open) {
    state.everyone = open;
    const shown = [all, ...opponents.filter((each, at) => open || at < TOP_OPPONENTS || each === row)];
    const node = table(
      'against',
      [
        'Versus',
        'Games',
        sideHead('Sidestep', 'Step'),
        sideHead('Sidewalk', 'Walk'),
        ['Backdash', 'BD'],
        ['Wave dash', 'WD'],
      ],
      shown.map(line),
    );
    for (const [at, each] of shown.entries()) {
      const tr = node.tBodies[0].rows[at];
      if (each === row) tr.setAttribute('aria-current', 'true');
      if (each.movement.games < FEW_GAMES) {
        tr.classList.add('is-few');
        tr.title = 'Too few games';
      }
    }
    holder.replaceChildren(node);
    moreButton(holder, opponents.length, TOP_OPPONENTS, open, draw);
  }
  draw(state.everyone);
  return block('By opponent', many(opponents.length, 'character'), holder);
}

// ---- The views ----

// Each view's name, title and blocks. `row` is what is shown, `all` the character's counts against everyone; they are
// the same while no opponent is chosen.
export const VIEWS = [
  [
    'offense',
    'Offense',
    (row, all, state) => [
      pair(
        [moveBlock(row, state)],
        [afterBlock('After being blocked', row, row.afterBlocked, { '-10': 'Punishable' }), throwBlock(row)],
      ),
    ],
  ],
  [
    'defense',
    'Defense',
    (row) => [
      pair(
        [afterBlock('After blocking', row, row.afterBlocking, { 10: 'Can punish' })],
        [punishBlock(row), breakBlock(row)],
      ),
    ],
  ],
  [
    'movement',
    'Movement',
    (row, all, state, choose) =>
      row.movement
        ? [
            paces(row, all),
            ...(all.opponents.length > 1 ? [opponentBlock(all, row, state, choose)] : []),
            pair(
              [sides(row, all)],
              [
                chains('Backdashes in a row', row.movement.backdashChains, 5),
                chains('Wave dashes in a row', row.movement.waveDashChains, 4),
              ],
            ),
          ]
        : [empty('Not counted yet')],
  ],
];
