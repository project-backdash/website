// <!-- check-allow: ranked -->
// The Playstyle tab's first view, and the strip of it on the Overview: what the player leads with, the three questions
// every guess has to pass, what to practise, what already works, and what changes against each opponent beside the ranked
// record. Against one opponent it is the sheet to read before a set. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, empty, fmt, link, record as score, section } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { meter, percent, sideBar, signed } from '/assets/js/playstyle-charts.mjs?v=1e9a3a45c7';
import {
  called, changes, costs, covers, lead, lines, mostlyAgainst, practise, pressing, questions, sideOf, sidesByOpponent, works,
} from '/assets/js/playstyle-read.mjs?v=7ef9d5cc76';
import { FEW_GAMES, block, bookBlock, moreButton, pair, punishedBlock, table } from '/assets/js/ranked-playstyle-views.mjs?v=ef94ace19a';

const TABS = { offense: 'Offense', defense: 'Defense', movement: 'Movement' };
const TOP_OPPONENTS = 10;
const TOP_CHANGES = 3;
const FEW = 30;
const HANDFUL = 10;

function button(className, text, press) {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', press);
  return node;
}

// ---- What the player leads with ----

// The five most used moves, as circles like the ones on the map.
function leadBlock({ title, text, moves }, open) {
  const most = Math.max(...moves.map(({ uses }) => uses));
  const five = el('ol', 'ps-five');
  for (const { label, uses, of, onBlock } of moves) {
    const item = el('li');
    const circle = el('b', onBlock > 0 ? 'is-plus' : '', percent(uses, of));
    circle.style.setProperty('--size', Math.sqrt(uses / most).toFixed(3));
    item.append(circle, el('span', '', label));
    five.append(item);
  }
  const line = el('p', '', `${text} `);
  line.append(button('ps-more', TABS.offense, () => open('offense')));
  const words = el('div');
  words.append(section(title), line);
  const box = el('section', 'ps-lead');
  box.setAttribute('aria-label', title);
  box.append(words, five);
  return box;
}

// ---- The three questions ----

// A small table: what it is with its counts under it, how often as a bar and a number, and what came of it where that
// has a heading. The mark on a bar is everyone else.
function rows([what, after], items) {
  const node = el('table', 'ps-rows');
  const top = el('tr');
  for (const title of ['', what, ...(after ? [after] : [])]) {
    const cell = el(title ? 'th' : 'td', '', title);
    if (title) cell.scope = 'col';
    top.append(cell);
  }
  const head = el('thead');
  head.append(top);
  const body = el('tbody');
  for (const { name, under, kind, part, of, other, result } of items) {
    const line = el('tr');
    const cell = el('th', '', name);
    cell.scope = 'row';
    cell.append(el('small', '', under));
    const often = el('td');
    const bar = meter(part / of, other && other.of >= HANDFUL ? other.part / other.of : undefined);
    bar.classList.add(`is-${kind}`);
    often.append(bar, el('b', '', percent(part, of)));
    line.append(cell, often);
    if (after) {
      const came = el('td', result?.of >= HANDFUL && result.of < FEW ? 'is-few' : '');
      came.append(el('b', '', result?.of >= HANDFUL ? percent(result.part, result.of) : '–'));
      line.append(came);
    }
    body.append(line);
  }
  node.append(head, body);
  return node;
}
const outOf = (part, of) => `${fmt(part)} of ${fmt(of)}`;
// What each question's table shows, and `against`, the same for everyone else.
const PICTURES = {
  see: (moves, against) =>
    rows(['Attacks', 'Blocked'], moves.map((move) => {
      const other = against?.moves.find(({ command, name }) => command === move.command && name === move.name);
      return {
        name: `After ${called(move)}`,
        under: `${signed(move.frames)} on block`,
        kind: 'attack',
        part: move.attacks,
        of: move.chances,
        other: other && { part: other.attacks, of: other.chances },
        result: { part: move.blocked, of: move.of },
      };
    })),
  cover: ({ lows, rest, throws, of }, against) =>
    rows(['Used', 'Land'], [
      ['Lows', lows, 'throw', 'lows'],
      ['Highs and mids', rest, 'attack', 'rest'],
      ['Throws', { uses: throws }, 'throw'],
    ].map(([name, { uses, landed, of: known }, kind, key]) => {
      const other = against?.cover && { part: key ? against.cover[key].uses : against.cover.throws, of: against.cover.of };
      return { name, under: outOf(uses, of), kind, part: uses, of, other, result: { part: landed, of: known } };
    })),
  cost: (sides, against) =>
    rows(['Punished'], [
      ['At −15 or worse', 'big', 'good'],
      ['At −10 to −14', 'small', 'good'],
      ['Own at −10 or worse', 'given', 'hit'],
    ].flatMap(([name, key, kind]) => {
      const { part, of } = sides[key];
      return of ? [{ name, under: outOf(part, of), kind, part, of, other: against?.cost?.[key] }] : [];
    })),
};
function questionBlock({ view, title, text, ...proof }, open, against) {
  const box = el('section', 'ps-said');
  box.setAttribute('aria-label', title);
  const [[kind, counts]] = Object.entries(proof);
  box.append(section(title), PICTURES[kind](counts, against));
  // The other two sentences only repeat their tables.
  if (kind === 'see') box.append(el('p', '', text));
  box.append(button('ps-more', TABS[view], () => open(view)));
  return box;
}
// Why these three in one line, with the post that says it in full, then each with its answer.
function questionsBlock({ all, row, others }, open) {
  const asked = questions(all, row);
  if (!asked.length) return null;
  const against = others && { moves: pressing(all, others), cover: covers(all, others), cost: costs(others) };
  const idea = el('p', 'ps-idea', 'A guess is only real when they can’t see it in time, no single answer covers it, and being wrong costs them. ');
  idea.append(link('Why these three', '/guess/'));
  const list = el('div', 'ps-read');
  list.append(...asked.map((each) => questionBlock(each, open, against)));
  const box = el('div', 'ps-guess');
  box.append(idea, list);
  if (against) {
    const mark = el('p', 'ps-note');
    mark.append(el('i', 'ps-tick'), 'Against everyone else');
    box.append(mark);
  }
  return box;
}

// ---- What to practise and what works ----

// Each with its number on the left, times a game or a share; the title opens the tab with the counts.
function advice(items, open) {
  const list = el('ol', 'ps-advice');
  for (const { title, view, text, start, often, part, of } of items) {
    const [number, under] = of ? [percent(part, of), outOf(part, of)] : [often.toFixed(1), 'a game'];
    const count = el('span', 'ps-count');
    count.append(el('b', '', number), el('small', '', under));
    const words = el('div');
    words.append(button('ps-title', title, () => open(view)), ...[text, start].filter(Boolean).map((line) => el('p', '', line)));
    const row = el('li');
    row.append(count, words);
    list.append(row);
  }
  return list;
}
function practiseBlock({ all, row }, open) {
  const items = practise(all, row);
  if (!items.length) return null;
  return block('Practise next', '', advice(items, open));
}
function worksBlock({ all, row, book }, open) {
  const items = works(all, row, book);
  if (!items.length) return null;
  return block('Already works', '', advice(items, open));
}

// ---- Against each opponent ----

function change({ label, here, usual }) {
  const line = el('span', 'ps-change');
  line.append(`${label} `, el('b', '', here), el('small', '', `, usually ${usual}`));
  return line;
}
// The opponents met often enough to compare, with the ranked games won and lost beside what changes.
function opponentsBlock({ all, record }, choose) {
  const met = new Map(all.opponents.map((other) => [other.character, other]));
  const found = new Map();
  let ranked = new Map();
  let opened = false;
  const holder = el('div');
  const box = block('By opponent', '', holder);
  function draw(open) {
    opened = open;
    const every = [...new Set([...met.keys(), ...ranked.keys()])]
      .map((character) => {
        const won = ranked.get(character);
        return { character, games: met.get(character)?.games.counted ?? 0, won, sets: won ? won.wins + won.losses : 0 };
      })
      .filter(({ games, sets }) => games >= FEW_GAMES || sets >= FEW_GAMES)
      .sort((a, b) => b.games - a.games || b.sets - a.sets);
    // Nobody met often enough yet: the ranked games can still bring some.
    box.hidden = !every.length;
    if (box.hidden) return;
    holder.replaceChildren(
      table(
        'read',
        ['Opponent', 'Counted', ...(ranked.size ? ['Ranked'] : []), 'What changes'],
        every.slice(0, open ? undefined : TOP_OPPONENTS).map(({ character, games, won, sets }) => {
          const name = characterName(character);
          const what = el('td');
          if (games < FEW_GAMES) {
            what.append('Too few games counted');
            what.classList.add('is-few');
          } else {
            if (!found.has(character)) found.set(character, changes(all, met.get(character)));
            const list = found.get(character).slice(0, TOP_CHANGES);
            if (list.length) what.append(...list.map(change));
            else {
              what.append('Plays the usual game');
              what.classList.add('is-few');
            }
          }
          const result = el('td', 'rk-r', sets ? score(won.wins, won.losses) : '–');
          // One player is not yet a matchup, so it is said where most of the games were against one.
          if (won && mostlyAgainst(won)) result.append(el('small', '', mostlyAgainst(won)));
          if (!sets) result.classList.add('is-none');
          const counted = el('td', 'rk-r', fmt(games));
          counted.append(el('span', 'ps-unit', games === 1 ? ' game' : ' games'));
          return [games ? button('', name, () => choose(character)) : name, counted, ...(ranked.size ? [result] : []), what];
        }),
      ),
    );
    moreButton(holder, every.length, TOP_OPPONENTS, open, draw);
  }
  draw(false);
  // The record comes from the stats service: without it the table does without the column.
  record().then((list) => {
    ranked = new Map(list.map((row) => [row.character, row]));
    if (ranked.size && box.isConnected) draw(opened);
  }).catch(() => {});
  return box;
}

// Against one opponent: every clear difference, as a bar with everyone else's marked on it.
function changesBlock({ all, row }) {
  const found = changes(all, row);
  if (!found.length) return block('What changes', '', el('p', 'ps-note', 'Nothing stands out from the other opponents.'));
  return block(
    'What changes',
    '',
    table(
      'changes',
      ['', `vs ${characterName(row.character)}`, 'vs others'],
      found.slice(0, 6).map(({ label, here, usual, a, b }) => {
        const cell = el('td', 'rk-ps-move', label);
        cell.append(meter(a, b));
        return [cell, el('b', '', here), usual];
      }),
    ),
  );
}

// Where the side stepped to depends on the opponent: the most one-sided to the right, then to the left.
function stepsBlock({ all }, open) {
  const by = sidesByOpponent(all);
  if (by.length < 2 || by[0].right / by[0].of - by.at(-1).right / by.at(-1).of < 0.35) return null;
  const list = el('ul', 'ps-steps');
  for (const { character, right, of } of by.length <= 4 ? by : [by[0], by[1], by.at(-2), by.at(-1)]) {
    const { side, part } = sideOf(right, of);
    const item = el('li', '', characterName(character));
    item.append(sideBar(right / of), el('b', '', `${percent(part, of)} ${side}`));
    list.append(item);
  }
  const box = el('section');
  box.setAttribute('aria-label', 'Steps by matchup');
  box.append(section('Steps by matchup', '', button('rk-link', TABS.movement, () => open('movement'))), list);
  return box;
}

export const SUMMARY = [
  'summary',
  'Summary',
  (shown, state, { choose, open }) => {
    const { all, row } = shown;
    if (row.games.counted < FEW_GAMES)
      return [empty(`Too few games to sum up`, `It takes ${FEW_GAMES}. The other tabs show every count so far.`)];
    const asked = questionsBlock(shown, open);
    const [next, working] = [shown.mine ? practiseBlock(shown, open) : null, worksBlock(shown, open)];
    if (row !== all) {
      // Both sides of the punishes: theirs to take, and the player's own that they take.
      const [book, punished] = [bookBlock(shown), punishedBlock(shown)];
      return [
        ...(asked ? [asked] : []),
        ...(book
          ? [pair([next ?? changesBlock(shown)], [next && changesBlock(shown), working]), pair([book], [punished])]
          : [pair([next ?? changesBlock(shown)], [next && changesBlock(shown), working, punished])]),
      ];
    }
    const first = lead(all);
    return [
      ...(first ? [leadBlock(first, open)] : []),
      ...(asked ? [asked] : []),
      ...(next ? [pair([next], [working, stepsBlock(shown, open)])] : [pair([working], [stepsBlock(shown, open)])]),
      opponentsBlock(shown, choose),
    ];
  },
];

// The same lines on the Overview, for the character with the most games: each leads to its tab. Null from too few games.
export function playstyleStrip({ characters }, href) {
  const all = characters.find((each) => each.games.counted);
  const said = all && all.games.counted >= FEW_GAMES ? lines(all) : [];
  if (!said.length) return null;
  const strip = el('section', 'ps-strip');
  const every = link('Playstyle', `${href}?character=${all.character}`);
  every.dataset.inPage = '';
  const list = el('ul');
  for (const { view, title, text } of said) {
    const to = link(title, `${href}?character=${all.character}&view=${view}`, '');
    to.dataset.inPage = '';
    const item = el('li');
    item.append(to, el('p', '', text));
    list.append(item);
  }
  strip.append(section('How they play', `${characterName(all.character)}, ${fmt(all.games.counted)} games`, every), list);
  return strip;
}
