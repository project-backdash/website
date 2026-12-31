// <!-- check-allow: ranked -->
// The Playstyle tab's three views, Offense, Defense and Movement, for one character: the moves used, what follows a
// blocked one, throws, punishes and movement, against everyone or against one opponent's character beside the others.
// Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=8db1fad070';
import { select } from '/assets/js/ranked-ui.mjs?v=1ae30efd85';
import { sortable } from '/assets/js/table-sort.mjs?v=270571b88d';
import { el, fmt, section, empty } from '/assets/js/ranked-kit.mjs?v=0bc802c74f';
import { ACTIONS, BREAKS, STEPS, named } from '/assets/js/playstyle-data.mjs?v=c90ed20094';
import { choiceList, followed, frameLine, meter, parts, percent, sideBar, signed } from '/assets/js/playstyle-charts.mjs?v=4f56bebf31';
import { notation } from '/assets/js/playstyle-notation.mjs?v=44a0c3ca5f';
import { called, ended, gap, jabs, landed, launches, lowsOf, pressing, prices, sideOf } from '/assets/js/playstyle-read.mjs?v=0f7195971e';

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
const TOP_OPPONENTS = 10;
const TOP_PUNISHED = 6;
const TOP_BOOK = 8;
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
  cell.dataset.sort = of ? part / of : '';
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
  const cell = el('td', 'rk-ps-move');
  cell.append(notation(short(row)));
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

// `sort` holds the options of `sortable`; without it the rows keep their order.
export function table(name, heads, rows, sort) {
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
  return sort ? sortable(node, sort) : node;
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
  const orders = {};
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
  key.append(el('i', 'ps-key is-hit'), 'Punished on block');
  legend.append(key, el('span', '', 'Bigger: used more'));
  const top = el('div', 'ps-map-top');
  top.append(situation, legend);
  const blocked = new Map(shown.row.movesOnBlock.map((move) => [named(move), move]));
  const scope = el('span', 'sec-note');
  function line() {
    const [used] = uses();
    scope.textContent = FILTERS.find(([id]) => id === state.filter)[1];
    // In a combo nothing is blocked, so the frames say nothing there.
    const moves = shown.row.moves.filter(
      (move) => state.filter !== 'combo' && move[state.filter] && move.onBlock !== null && move[state.filter] >= used / 100,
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
                  note: [many(move[state.filter], 'time'), ...(chances ? [`Punished on ${fmt(hit)} of ${many(chances, 'block')}`] : [])],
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
    const leveled = !from[1] && rows.some(({ item }) => item.level !== null);
    const lines = rows.map(({ item, uses: used }) => {
      const cell = moveCell(item);
      cell.append(meter(used[0] / (of[0] || 1) / most, from[1] && used[1] / (of[1] || 1) / most));
      const onBlock = el('td', 'rk-r', item.onBlock === null ? '–' : signed(item.onBlock));
      if (item.onBlock !== null && item.onBlock <= -10) onBlock.classList.add('is-punishable');
      const speed = el('td', 'rk-r', item.startup === null ? '–' : `i${item.startup}`);
      const level = el('td', 'rk-r rk-ps-level', item.level?.replaceAll(',', ', ') ?? '–');
      const shares = of.map((each, at) => share(used[at], each, 1, FEW_MOVES));
      if (!from[1]) shares[0].append(el('small', '', fmt(used[0])));
      return [cell, ...(leveled ? [level] : []), ...(timed ? [speed] : []), ...(frames ? [onBlock] : []), ...shares];
    });
    const heads = columns(shown, 'Share', (each) => total(each.moves, key), 'move', FEW_MOVES);
    holder.replaceChildren(
      rows.length
        ? table('moves', ['Move', ...(leveled ? ['Level'] : []), ...(timed ? ['Speed'] : []), ...(frames ? ['On block'] : []), ...heads], lines, {
            order: (orders[key] ??= {}),
            top: open ? undefined : TOP_MOVES,
          })
        : empty('No moves'),
    );
    moreButton(holder, rows.length, TOP_MOVES, open, draw);
    line();
  }
  draw(false);
  const list = block('Most used', '', holder);
  list.querySelector('.sec-head').append(scope);
  return {
    picture: block('Moves', '', top, picture),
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
      ['Move', 'On block', ...(others ? [`vs ${characterName(row.character)}`, 'vs others'] : [heading('Punished', 'of blocks'), heading('Per use', 'single moves')])],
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
      {},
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
      put(`Electrics, ${name.toLowerCase()}`, '', ({ moves }) => {
        const fists = (called) => total(moves.filter((move) => move.name === called), key);
        return [fists('EWGF'), fists('EWGF') + fists('WGF')];
      });
  const jab = jabs(all, row);
  if (jab) {
    const { plain, better } = jab;
    put(`${better.command}, not ${plain.command}`, `Blocked jabs: ${better.command} is ${signed(better.frames)}, ${plain.command} is ${signed(plain.frames)}`, (each) => {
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
      {},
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
  ['step', 'Movement'],
  ['guard', 'Guard'],
  ['hit', 'Got hit'],
  ['other', 'Other'],
];
if (Object.keys(CHOICES).length !== ACTIONS.length - 1) throw new Error('An action after a block has no name.');

// What follows a block as one of five: every step and dash is a move away or in.
const PLAN_OF = { throw: 'attack', step: 'step', dash: 'step', guard: 'guard', hit: 'hit', other: 'other' };
function split(step) {
  const uses = Object.fromEntries(KINDS.map(([kind]) => [kind, 0]));
  uses.attack = step.attack;
  for (const [key, [, kind]] of Object.entries(CHOICES)) uses[PLAN_OF[kind]] += step[key];
  return KINDS.map(([kind, name]) => ({ kind, name, uses: uses[kind] }));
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

// The chosen situation and what followed it. `kind` is also its name in `state`.
function followBlocks(kind, shown, state, chosen) {
  const { row, all, others } = shown;
  const found = situations(kind, shown);
  if (!found.size) return null;
  const low = lowsOf(all.character);
  // The move blocked most, or the frames met most where no move was blocked often enough.
  const most = (group, few) => [...found].filter(([, each]) => each.group === group && each.now.chances >= few).sort((a, b) => b[1].now.chances - a[1].now.chances)[0];
  const usual = most('Moves', FEW) ?? most('Frames', 0) ?? [...found][0];
  // A choice the reader made stays where it exists; the one the page made is made again.
  const own = state[kind] !== null && state[kind] !== state.usual[kind] && found.has(String(state[kind]));
  state.usual[kind] = usual[0];
  if (!own) state[kind] = state.usual[kind];
  const holder = el('div');
  const orders = {};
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
    if (!attack) return '';
    const of = ended(attack.results);
    const came = of >= HANDFUL ? [`${percent(landed(attack.results), of)} landed`, `${percent(attack.results.interrupted, of)} interrupted`] : [];
    return [...came, gap(attack.open)].filter(Boolean).join(', ');
  };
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
      const head = el('span');
      head.append(notation(each.label));
      head.prepend(el('i', at ? 'ps-tickmark' : 'ps-key is-first'));
      head.append(el('small', '', `${each.frames === null ? '' : `${signed(each.frames)}, `}${many(each.now.chances, 'block')}`));
      return head;
    });
    holder.replaceChildren(
      table('beside', ['Action', ...heads], keys.map((key) => {
        const choice = maps[0].get(key) ?? maps[1].get(key);
        const cell = el('td', `rk-ps-move is-${choice.kind}`);
        cell.append(key.startsWith('attack ') ? notation(choice.label) : choice.label);
        cell.append(meter(part(0, key), part(1, key)));
        return [cell, ...both.map((each, at) => {
          const said = share(maps[at].get(key)?.uses ?? 0, each.now.chances);
          const note = maps[at].has(key) && hole(each, choice);
          if (note) said.append(el('small', '', note));
          return said;
        })];
      }), { order: (orders[`${state[kind]} ${state.beside}`] ??= {}), top: open ? undefined : TOP_CHOICES }),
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
    const start = el('div', 'ps-from');
    const title = el('strong');
    title.append(group === 'Moves' ? notation(label) : label);
    const under = [
      who,
      name && name !== label ? name : '',
      typeof frames === 'number' ? `${signed(frames)} on block` : '',
      `blocked ${many(now.chances, 'time')}`,
      now.chances < FEW ? 'small sample' : '',
    ].filter(Boolean).join(', ');
    start.append(title, el('small', '', under[0].toUpperCase() + under.slice(1)));
    holder.replaceChildren(
      start,
      followed(
        rows.map((choice) => ({
          ...choice,
          share: said(choice.uses, now.chances),
          note: hole({ frames, now }, choice),
          ...(compared && { other: rest?.chances ? said(before.get(choice.key) ?? 0, rest.chances) : '–' }),
        })),
        ['Action', 'Share', compared ? 'vs others' : 'Times'],
        { order: (orders[state[kind]] ??= {}), last: rows === every ? 0 : 1 },
      ),
    );
    moreButton(holder, every.length, TOP_CHOICES + 1, open, draw);
    mark();
  }
  function mark() {
    control.value = String(state[kind]);
  }
  function follow(key, beside = null) {
    state[kind] = key;
    if (kind === 'afterBlocked') state.beside = beside;
    draw(false);
    chosen(key);
    // On a phone the flowchart can be off the screen from where it was chosen.
    holder.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  draw(false);
  const { movement, games } = row;
  // Said only where many games are missing.
  const note = movement && movement.games < 0.9 * games.counted ? `${fmt(movement.games)} of ${many(games.counted, 'game')}` : '';
  return {
    found,
    follow,
    chart: block('Next', note, picks, holder),
  };
}

// The player's own moves that were blocked most and what they did next. The number at the end is how many of the attacks
// that followed were blocked too.
const TOP_BLOCKED = 10;
function eachBlock(shown, state, follow) {
  const { all, row } = shown;
  const moves = pressing(all, row).slice(0, TOP_BLOCKED);
  if (moves.length < 3) return null;
  const stepOf = (move) => row.movesOnBlock.find((each) => named(each) === named(move));
  const picture = choiceList(
    moves.map((move) => ({
      key: moveKey(move),
      title: called(move),
      drawn: true,
      under: `${signed(move.frames)}, ${fmt(move.chances)}×`,
      name: `${called(move)}, ${signed(move.frames)} on block`,
      chances: move.chances,
      parts: split(stepOf(move)),
      last: move.of >= HANDFUL ? percent(move.blocked, move.of) : '–',
    })),
    KINDS,
    [state.afterBlocked, state.beside],
    (key) => follow(key),
    FEW,
    ['Blocked move', 'Next', 'Next blocked'],
  );
  return { picture, block: block('After a blocked move', '', picture) };
}

// ---- Defense ----

// The opponents' moves blocked most.
function blockedList(shown, state, follow) {
  const { all, row } = shown;
  const moves = (row === all ? all.opponents : [row])
    .flatMap((other) => other.movesBlocked.map((move) => ({ ...move, who: other.character })))
    .filter(({ chances }) => chances >= HANDFUL)
    .sort((a, b) => b.chances - a.chances)
    .slice(0, TOP_BLOCKED);
  if (!moves.length) return null;
  const picture = choiceList(
    moves.map((move) => ({
      key: moveKey(move, move.who),
      title: short(move),
      drawn: true,
      under: [row === all && characterName(move.who), move.onBlock === null ? '' : signed(move.onBlock)].filter(Boolean).join(', '),
      name: `${characterName(move.who)} ${short(move)}`,
      chances: move.chances,
      parts: split(move),
      last: fmt(move.chances),
    })),
    KINDS,
    state.afterBlocking,
    follow,
    FEW,
    ['Blocked move', 'Next', 'Times'],
  );
  return { picture, block: block('After blocking a move', '', picture) };
}
function rangeBlock(shown, state, follow) {
  const steps = shown.row.afterBlocking;
  const ranges = [...STEPS.entries()].flatMap(([at, frames]) => {
    const step = steps[at];
    if (!step.chances) return [];
    return [{ key: String(frames), title: STEP_NAMES[frames], name: STEP_NAMES[frames], chances: step.chances, parts: split(step), last: fmt(step.chances) }];
  });
  const picture = choiceList(ranges, KINDS, state.afterBlocking, follow, FEW, ['Frames', 'Next', 'Times']);
  return { picture, block: block('By frame advantage', '', picture) };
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
      ['On block', ...columns(shown, 'Punished', chances, 'chance'), ...(others ? [] : ['Mostly'])],
      rows.map((item, index) => {
        const of = from.map(({ rows }) => [rows[index].punished, rows[index].punished + rows[index].missed]);
        const cell = el('td', 'ps-frames', index === rows.length - 1 ? `−${item.frames} and worse` : `−${item.frames}`);
        if (of[0][1]) cell.append(meter(of[0][0] / of[0][1], of[1]?.[1] ? of[1][0] / of[1][1] : undefined));
        const used = el('td', 'rk-r ps-used');
        const [most] = item.responses;
        if (most) used.append(notation(most.command), ' ', el('small', '', `×${fmt(most.uses)}`));
        return [cell, ...of.map(([part, whole]) => rate(part, whole)), ...(others ? [] : [used])];
      }),
      { given: [0] },
    ),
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
  const order = {};
  function draw(open) {
    holder.replaceChildren(
      table(
        'book',
        ['Move', 'On block', told ? 'Launched' : 'Punished', 'Mostly'],
        book.map((move) => {
          const cell = el('td', 'rk-ps-move');
          cell.append(notation(short(move)));
          const under = [row === all && characterName(move.character), move.name !== short(move) && move.name].filter(Boolean);
          if (under.length) cell.append(el('small', '', under.join(', ')));
          cell.append(parts(answers.map(([key, , kind]) => ({ kind, uses: move[key] })), move.blocked));
          const usual = el('td', 'rk-r ps-used');
          if (move.usual) usual.append(notation(move.usual.command), ' ', el('small', '', `×${fmt(move.usual.results.punish)}`));
          return [cell, signed(move.frames), rate(told ? move.launched : move.punished, move.blocked), usual];
        }),
        { order, top: open ? undefined : TOP_BOOK },
      ),
    );
    moreButton(holder, book.length, TOP_BOOK, open, draw);
  }
  draw(false);
  return block('Punish book', 'Blocked at −15 or worse', legend, holder);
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
  const pace = (moved, read, digits = 1) => (moved.rounds ? (read(moved) / moved.rounds).toFixed(digits) : '–');
  const cell = (moved, read) => {
    const node = el('td', moved.games < FEW_GAMES ? 'rk-r is-few' : 'rk-r');
    node.append(el('b', '', pace(moved, read)));
    return node;
  };
  const { games } = row.movement;
  const most = Math.max(...from.flatMap((moved) => STEPS_TAKEN.map(([, , read]) => (moved.rounds ? read(moved) / moved.rounds : 0)))) || 1;
  const named = (name, read) => {
    const node = el('td', 'rk-ps-move', name);
    const [now, usual] = from.map((moved) => (moved.rounds ? read(moved) / moved.rounds / most : undefined));
    node.append(meter(now ?? 0, usual));
    return node;
  };
  return block(
    'Per round',
    games === row.games.counted ? '' : `${fmt(games)} of ${many(row.games.counted, 'game')}`,
    table(
      'movement',
      ['Movement', ...columns(shown, 'Per round', (each) => each.movement.rounds, 'round'), ...(others ? ['Difference'] : [])],
      STEPS_TAKEN.map(([name, , read]) => [
        named(name, read),
        ...from.map((moved) => cell(moved, read)),
        ...(others
          ? [from.every((moved) => moved.rounds) ? signed(pace(from[0], read) - pace(from[1], read), 1) : '–']
          : []),
      ]),
      {},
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
      { given: [0] },
    ),
  );
}

// The same per round against each character, most played first. Choosing one compares it with the others.
function opponentBlock(all, choose) {
  const opponents = all.opponents.filter((other) => other.movement).sort((a, b) => b.games.counted - a.games.counted);
  if (opponents.length < 2) return null;
  const holder = el('div');
  const order = {};
  const paces = [
    ['Sidesteps', (moved) => moved.sidesteps.left + moved.sidesteps.right],
    ['Backdashes', (moved) => moved.backdashes],
    ['Wave dashes', (moved) => moved.waveDashes],
  ].filter(([, read]) => read(all.movement));
  function draw(open) {
    holder.replaceChildren(
      table(
        'opponents',
        ['Opponent', 'Rounds', 'Sidestep side', ...paces.map(([name]) => name)],
        opponents.map(({ character, movement: moved }) => {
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
              cell.append(value);
              return cell;
            },
          );
        }),
        { order, top: open ? undefined : TOP_OPPONENTS },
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
        ...(after ? [pair([each?.block ?? after.chart], [each && after.chart])] : []),
        pair([throwBlock(shown)], [executionBlock(shown)]),
      ];
    },
  ],
  [
    'defense',
    'Defense',
    (shown, state, { changed }) => {
      const after = followBlocks('afterBlocking', shown, state, (key) => {
        for (const list of lists) list?.picture.mark(key);
        changed();
      });
      const follow = (key) => after.follow(key);
      const lists = after ? [blockedList(shown, state, follow), rangeBlock(shown, state, follow)] : [];
      return [
        ...(after ? [pair([lists[0]?.block], [after.chart]), lists[1].block] : []),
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
          [movementBlock(shown)],
          [dashBlock(row.movement)],
        ),
        ...(others ? [] : [opponentBlock(all, choose)].filter(Boolean)),
      ];
    },
  ],
];
