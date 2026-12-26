// <!-- check-allow: ranked -->
// The Playstyle tab's first view, and the strip of it on the Overview. Against everyone: how the player plays in four
// lines, what to practise, what already works, and what changes against each opponent beside the ranked record. Against
// one opponent it is the sheet to read before a set. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, empty, fmt, link, record as score, section } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { meter, parts, percent, sideBar } from '/assets/js/playstyle-charts.mjs?v=3aa31b84dd';
import { changes, lines, mostlyAgainst, practise, sideOf, works } from '/assets/js/playstyle-read.mjs?v=51fb708094';
import { FEW_GAMES, block, bookBlock, moreButton, pair, punishedBlock, table } from '/assets/js/ranked-playstyle-views.mjs?v=19741fa851';

const TABS = { offense: 'Offense', defense: 'Defense', movement: 'Movement' };
const TOP_OPPONENTS = 10;
const TOP_CHANGES = 3;

function button(className, text, press) {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', press);
  return node;
}

// ---- The four lines ----

// Rows of a small chart: what it is, its bar and its number.
function rows(items) {
  const list = el('ul', 'ps-rows');
  for (const [name, bar, number] of items) {
    const item = el('li');
    item.append(el('span', '', name), bar, el('b', '', number));
    list.append(item);
  }
  return list;
}
const PICTURES = {
  // The five most used moves, as circles like the ones on the map.
  moves(moves) {
    const most = Math.max(...moves.map(({ uses }) => uses));
    const list = el('ol', 'ps-five');
    for (const { label, uses, of, onBlock } of moves) {
      const item = el('li');
      const circle = el('b', onBlock > 0 ? 'is-plus' : '', percent(uses, of));
      circle.style.setProperty('--size', Math.sqrt(uses / most).toFixed(3));
      item.append(circle, el('span', '', label));
      list.append(item);
    }
    return [list, el('p', 'ps-note', 'Share of neutral moves')];
  },
  turn({ plus, minus }) {
    const row = (name, { presses, chances }) => [name, meter(presses / chances), percent(presses, chances)];
    return [rows([row('At plus', plus), row('At minus', minus)]), el('p', 'ps-note', 'Attack, throw or wave dash after being blocked')];
  },
  free({ taken, chances, launch }) {
    const missed = launch.chances - launch.taken;
    const kinds = [
      ['good', taken, 'punished'],
      ['hit', missed, 'unpunished at −15 or worse'],
      ['other', chances - taken - missed, 'unpunished at −10 to −14'],
    ];
    const legend = el('div', 'ps-legend');
    for (const [kind, uses, name] of kinds) {
      const item = el('span');
      item.append(el('i', `ps-key is-${kind}`), el('b', '', fmt(uses)), ` ${name}`);
      legend.append(item);
    }
    return [parts(kinds.map(([kind, uses]) => ({ kind, uses })), chances), legend];
  },
  sides(all) {
    return [
      rows(all.map(({ character, right, of }) => {
        const { side, part } = sideOf(right, of);
        return [character ? characterName(character) : 'Sidesteps', sideBar(right / of), `${percent(part, of)} ${side}`];
      })),
    ];
  },
};
function lineBlock({ view, title, text, ...proof }, open) {
  const box = el('section', 'ps-said');
  box.setAttribute('aria-label', title);
  const [[kind, counts]] = Object.entries(proof);
  const picture = el('div', `ps-proof is-${kind}`);
  picture.append(...PICTURES[kind](counts));
  box.append(section(title, '', button('rk-link', TABS[view], () => open(view))), el('p', '', text), picture);
  return box;
}

// ---- What to practise and what works ----

// Each with its number on the left; the title opens the tab with the counts.
function advice(items, figure, body, open) {
  const list = el('ol', 'ps-advice');
  for (const item of items) {
    const [number, under] = figure(item);
    const count = el('span', 'ps-count');
    count.append(el('b', '', number), el('small', '', under));
    const text = el('div');
    text.append(button('ps-title', item.title, () => open(item.view)), ...body(item).filter(Boolean).map((line) => el('p', '', line)));
    const row = el('li');
    row.append(count, text);
    list.append(row);
  }
  return list;
}
function practiseBlock({ all, row, book }, open) {
  const items = practise(all, row, book);
  if (!items.length) return null;
  return block('Practise next', 'Most often first', advice(
    items,
    ({ often }) => [often.toFixed(1), 'a game'],
    ({ text, start }) => [text, start],
    open,
  ));
}
function worksBlock({ all, row, book }, open) {
  const items = works(all, row, book);
  if (!items.length) return null;
  return block('Already works', '', advice(
    items,
    ({ part, of }) => [percent(part, of), `${fmt(part)} of ${fmt(of)}`],
    ({ text }) => [text],
    open,
  ));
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
  function draw(open) {
    opened = open;
    const every = [...new Set([...met.keys(), ...ranked.keys()])]
      .map((character) => {
        const won = ranked.get(character);
        return { character, games: met.get(character)?.games.counted ?? 0, won, sets: won ? won.wins + won.losses : 0 };
      })
      .filter(({ games, sets }) => games >= FEW_GAMES || sets >= FEW_GAMES)
      .sort((a, b) => b.games - a.games || b.sets - a.sets);
    if (!every.length) return holder.closest('section')?.remove();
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
  const box = block('By opponent', '', holder);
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

export const SUMMARY = [
  'summary',
  'Summary',
  (shown, state, { choose, open }) => {
    const { all, row } = shown;
    if (row.games.counted < FEW_GAMES)
      return [empty(`Too few games to sum up`, `It takes ${FEW_GAMES}. The other tabs show every count so far.`)];
    const [next, working] = [shown.mine ? practiseBlock(shown, open) : null, worksBlock(shown, open)];
    if (row !== all) {
      // Both sides of the punishes: theirs to take, and the player's own that they take.
      const [book, punished] = [bookBlock(shown), punishedBlock(shown)];
      return book
        ? [pair([changesBlock(shown), next], [working]), pair([book], [punished])]
        : [pair([changesBlock(shown), next], [working, punished])];
    }
    const said = el('div', 'ps-read');
    said.append(...lines(all).map((line) => lineBlock(line, open)));
    return [said, ...(next ? [pair([next], [working])] : working ? [working] : []), opponentsBlock(shown, choose)];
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
