// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character against everyone or against one
// opponent's character. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { select } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { el, fmt, section, empty } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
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
const TOP_MOVES = 12;
const TOP_OPPONENTS = 6;
// Small samples carry a text warning as well as a quieter rate.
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
    cell.className = 'small-share';
    cell.append(el('span', 'visually-hidden', ' · Small sample'));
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
  if (['EWGF', 'WGF'].includes(row.name)) cell.classList.add('named-fist');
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
  more.setAttribute('aria-expanded', String(open));
  more.addEventListener('click', () => {
    draw(!open);
    holder.lastChild.focus();
  });
  holder.append(more);
}

// ---- Offense ----

// The filter stays when the character changes, so the same situation can be compared across them.
function moveBlock(row, state, describe) {
  const sum = el('span', 'rk-faint');
  sum.setAttribute('role', 'status');
  const bar = el('div', 'rk-ps-bar');
  const holder = el('div');
  const different = el('span', 'sec-note');
  // The situations add up to All; one the character has no use in "Unknown" for has no such button.
  const filters = FILTERS.filter(([id]) => id !== 'unknown' || row.moves.some((move) => move.unknown));
  if (!filters.some(([id]) => id === state.filter)) state.filter = 'all';
  const field = select('Situation', filters, state.filter, (key) => {
    state.filter = key;
    draw(false);
    describe();
  });
  field.className = 'sheet-select';
  bar.append(field, sum);
  function draw(open) {
    const key = state.filter;
    const rows = row.moves.filter((move) => move[key]).sort((a, b) => b[key] - a[key]);
    const uses = total(rows, key);
    different.textContent = many(rows.length, 'different move');
    sum.textContent = key === 'all' ? '' : many(uses, 'use') + (uses && uses < FEW_MOVES ? ' · Small sample' : '');
    holder.replaceChildren(
      rows.length
        ? table(
            'moves',
            ['Move', 'Uses', 'Share'],
            rows
              .slice(0, open ? undefined : TOP_MOVES)
              .map((move) => {
                const count = el('td', 'rk-r move-count');
                const bar = el('i');
                bar.style.width = (100 * move[key] / rows[0][key]) + '%';
                count.append(bar, fmt(move[key]));
                return [moveCell(move), count, share(move[key], uses, FEW_MOVES)];
              }),
          )
        : empty('No moves'),
    );
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
  }
  draw(false);
  const box = block('Moves used', '', bar, holder);
  box.querySelector('.sec-head').append(different);
  return box;
}

function throwBlock(row) {
  const uses = total(row.throws, 'uses');
  const rows = [...row.throws].sort((a, b) => b.uses - a.uses);
  return block(
    'Throws used',
    uses ? many(uses, 'throw') + (uses < FEW ? ' · Small sample' : '') : '',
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
    const n = row.throwBreaks[key].chances;
    head.append(el('small', '', fmt(n) + ' tries'));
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
    `${fmt(games)} of ${many(row.games.counted, 'game')}${games < FEW_GAMES ? ' · Small sample' : ''}`,
    table(
      'blocks',
      ['Block', ['Punished', 'Hit'], ['Missed', 'Miss'], 'Rate', ['Top responses', 'Moves']],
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

// Lead with the most frequent choice, leaving every action and its exact count available
// to touch and keyboard users. Top attacks are specific to one frame group.
function afterBlock(title, row, rows, state) {
  if (!rows) return null;
  const list = el('div', 'frame-list');
  const sample = el('span');
  sample.setAttribute('role', 'status');
  const ranges = [
    ['all', 'All frames'], ['plus', 'Advantage'], ['minus', 'Disadvantage'],
    ...rows.map(({ frames }) => [String(frames), STEP_NAMES[frames]]),
  ];
  function draw() {
    const key = state.range ?? 'all';
    const shown = rows.filter(({ frames }) => key === 'all' || key === String(frames)
      || (key === 'plus' && frames > 0) || (key === 'minus' && frames < 0));
    sample.textContent = many(total(shown, 'chances'), 'time') + ' · ' + measured(row);
    const head = el('div', 'frame-top frame-label');
    for (const text of ['Frames', 'Most common', 'Times']) head.append(el('span', '', text));
    list.replaceChildren(head);
    for (const step of shown) {
      const { chances } = step;
      if (!chances && key !== String(step.frames)) continue;
      const actions = ACTIONS.filter((action) => step[action]).sort((a, b) => step[b] - step[a]);
      const item = el(chances ? 'details' : 'div', 'frame-row');
      const summary = el(chances ? 'summary' : 'div', 'frame-top');
      const first = el('b', '', STEP_NAMES[step.frames]);
      // The two most common choices as shares; the row opens to every choice with its count.
      const choice = el('span', 'frame-choice', chances ? '' : '–');
      for (const each of actions.slice(0, 2)) choice.append(el('span', '', `${ACTION_NAMES[each]} ${whole(step[each], chances)}%`));
      const count = el('span', '', fmt(chances));
      if (chances && chances < FEW) {
        item.classList.add('is-few');
        count.append(el('span', 'visually-hidden', ' · Small sample'));
      }
      summary.append(first, choice, count);
      item.append(summary);
      if (chances) {
        const breakdown = el('dl', 'frame-breakdown');
        for (const key of actions) {
          const value = el('dd', '', fmt(step[key]));
          value.append(el('span', '', whole(step[key], chances) + '%'));
          breakdown.append(el('dt', '', ACTION_NAMES[key]), value);
        }
        item.append(breakdown);
        if (step.attacks.length) {
          const moves = el('p', 'frame-moves');
          for (const { command, uses } of step.attacks) {
            const move = el('span');
            move.append(el('b', '', command), ` ×${fmt(uses)}`);
            moves.append(move);
          }
          item.append(moves);
        }
      }
      list.append(item);
    }
  }
  const picker = select('Frame range', ranges, state.range ?? 'all', (key) => {
    state.range = key;
    draw();
  });
  picker.className = 'sheet-select';
  draw();
  const box = block(title, '', picker, list);
  sample.className = 'sec-note';
  box.querySelector('.sec-head').append(sample);
  return box;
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

// Left and right as one bar, both as the character sees them, whichever side of the screen they are on.
function sideBar(key, { left, right }) {
  const bar = el('div', 'rk-ps-parts');
  bar.setAttribute('aria-hidden', 'true');
  const kind = key === 'sidewalks' ? 'sidewalk' : 'sidestep';
  for (const [action, uses] of [
    [`${kind}Left`, left],
    [`${kind}Right`, right],
  ]) {
    if (!uses) continue;
    const piece = el('i', `rk-ps-${action}`);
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
    for (const [side, count] of [['Left', left], ['Right', right]]) {
      const part = left + right ? ' · ' + whole(count, left + right) + '%' : '';
      ends.append(el('span', '', side + ' ' + fmt(count) + part));
    }
    item.append(head, sideBar(key, { left, right }), ends);
    const usual = all.movement?.[key];
    if (row !== all && usual && usual.left + usual.right) {
      const part = whole(usual.left, usual.left + usual.right || 1);
      item.append(el('p', 'rk-ps-usual', `Overall ${part}% left (${fmt(usual.left)}), ${100 - part}% right (${fmt(usual.right)})`));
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
  return block(title, `${many(all, 'time')} · Longest ${found.length}${all < FEW ? ' · Small sample' : ''}`, box);
}

// The movement against each character, most played first. Choosing one shows its exact counts.
function opponentBlock(all, row, state, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  const holder = el('div');
  const split = ({ left, right }) => {
    const sum = left + right;
    const cell = el('span', sum < FEW ? 'small-share' : '', sum ? `${whole(left, sum)} / ${100 - whole(left, sum)}` : '–');
    if (sum && sum < FEW) cell.append(el('span', 'visually-hidden', ' · Small sample'));
    return cell;
  };
  function draw(open) {
    state.everyone = open;
    const shown = [all, ...opponents.filter((each, at) => open || at < TOP_OPPONENTS || each === row)];
    holder.replaceChildren(
      table(
        'opponents',
        ['Opponent', 'Games', ['Backdashes', 'BD'], ['Wave dashes', 'WD'], ['Sidestep L / R', 'Step L/R'], ['Sidewalk L / R', 'Walk L/R']],
        shown.filter((each) => each.movement).map((each) => {
          const moved = each.movement;
          const pick = el('button', '', each === all ? 'All characters' : characterName(each.character));
          pick.type = 'button';
          pick.setAttribute('aria-pressed', String(each === row));
          pick.addEventListener('click', () => choose(each === all ? null : each.character));
          const games = el('span', moved.games < FEW_GAMES ? 'small-share' : '', fmt(moved.games));
          return [pick, games, pace(moved, PACES[0][1]), pace(moved, PACES[1][1]), split(moved.sidesteps), split(moved.sidewalks)];
        }),
      ),
    );
    moreButton(holder, opponents.length, TOP_OPPONENTS, open, draw);
  }
  draw(state.everyone);
  return block('By opponent', 'Dashes per round · Steps in %', holder);
}

// The view's main figures: a value, what it is and what it was counted from.
export function highlight(row, state) {
  const list = el('dl', 'style-figures');
  const add = (value, label, basis, few) => {
    const item = el('div', few ? 'is-few' : '');
    const detail = el('dd', 'figure-basis', basis);
    if (few) detail.append(el('span', 'visually-hidden', ' · Small sample'));
    item.append(el('dt', '', label), el('dd', 'figure-value', value), detail);
    list.append(item);
  };
  const rate = (label, part, of, unit = '') => {
    if (of) add(whole(part, of) + '%', label, `${fmt(part)} of ${fmt(of)}${unit}`, of < FEW);
  };
  // One choice after a block over every frame group that `within` takes.
  const chosen = (label, rows, within, action, unit) => {
    const steps = (rows ?? []).filter(({ frames }) => within(frames));
    rate(label, total(steps, action), total(steps, 'chances'), unit);
  };
  if (state.view === 'offense') {
    const uses = total(row.moves, state.filter);
    if (uses) {
      const move = row.moves.reduce((a, b) => (b[state.filter] > a[state.filter] ? b : a));
      const context = state.filter === 'all' ? '' : ' · ' + FILTERS.find(([id]) => id === state.filter)[1];
      add(move.name || move.command, 'Most used' + context, `${percent(move[state.filter], uses)} of ${fmt(uses)} moves`, uses < FEW_MOVES);
    }
    chosen('Attacks at −1 to −9', row.afterBlocked, (frames) => frames < 0 && frames > -10, 'attack', ' blocked moves');
    chosen('Hit at −10 or worse', row.afterBlocked, (frames) => frames <= -10, 'hit', ' blocked moves');
    rate('Throws broken by opponents', total(row.throws, 'broken'), total(row.throws, 'uses'));
  } else if (state.view === 'defense') {
    const punishes = row.blockPunishes?.rows ?? [];
    rate('Block punishes', total(punishes, 'punished'), total(punishes, 'punished') + total(punishes, 'missed'));
    const breaks = Object.values(row.throwBreaks);
    rate('Throws broken', total(breaks, 'broke'), total(breaks, 'chances'));
    rate('Right break, too late', total(breaks, 'late'), total(breaks, 'chances'));
    chosen('Attacks at +1 or better', row.afterBlocking, (frames) => frames > 0, 'attack', ' blocks');
  } else if (row.movement) {
    for (const [label, read] of PACES) {
      const count = read(row.movement);
      if (count) add(pace(row.movement, read), label + ' per round', `${fmt(count)} in ${many(row.movement.rounds, 'round')}`, row.movement.games < FEW_GAMES);
    }
  }
  return list.children.length ? [list] : [];
}

// ---- The views ----

// Each view's name, title and blocks. `row` is what is shown, `all` the character's counts against everyone; they are
// the same while no opponent is chosen.
export const VIEWS = [
  [
    'offense',
    'Offense',
    (row, all, state, choose, describe) => [
      pair(
        [moveBlock(row, state, describe)],
        [afterBlock('After being blocked', row, row.afterBlocked, state), throwBlock(row)],
      ),
    ],
  ],
  [
    'defense',
    'Defense',
    (row, all, state) => [
      pair(
        [afterBlock('After blocking', row, row.afterBlocking, state)],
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
            pair(
              [sides(row, all)],
              [
                chains('Backdashes in a row', row.movement.backdashChains, 5),
                chains('Wave dashes in a row', row.movement.waveDashChains, 4),
              ],
            ),
            ...(all.opponents.length > 1 ? [opponentBlock(all, row, state, choose)] : []),
          ]
        : [empty('No movement counted.')],
  ],
];
