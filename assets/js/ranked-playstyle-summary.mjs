// <!-- check-allow: ranked -->
// The Playstyle tab's first view, and the strip of it on the Overview: the moves used most, a few figures for each part
// of the game, weaknesses and strengths, and the same figures against each opponent. Every value is set as text, never
// as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=8db1fad070';
import { el, empty, fmt, link, record as score, section } from '/assets/js/ranked-kit.mjs?v=2ec4faab75';
import { meter, percent } from '/assets/js/playstyle-charts.mjs?v=f7b4bda95f';
import { notation } from '/assets/js/playstyle-notation.mjs?v=1aab424e27';
import { without } from '/assets/js/playstyle-data.mjs?v=de1c1fbc93';
import { clearlyApart, figures, lead, mostlyAgainst, practise, works } from '/assets/js/playstyle-read.mjs?v=8c4dc06a2f';
import { FEW_GAMES, block, bookBlock, moreButton, pair, punishedBlock, table } from '/assets/js/ranked-playstyle-views.mjs?v=3b5372cadc';

const TABS = [['offense', 'Offense'], ['defense', 'Defense'], ['movement', 'Movement']];
const TOP_OPPONENTS = 10;
const TOP_ADVICE = 4;
// The figures the Overview shows.
const STRIP = ['landed', 'given', 'big', 'broke', 'side'];

function button(className, text, press) {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', press);
  return node;
}
const outOf = (part, of) => `${fmt(part)} of ${fmt(of)}`;
const said = ({ part, of, pace, rounds }) => (rounds ? (pace / rounds).toFixed(1) : percent(part, of));

// ---- The moves used most ----

function leadBlock({ title, moves }) {
  const most = Math.max(...moves.map(({ uses }) => uses));
  const five = el('ol', 'ps-top');
  for (const { label, uses, of } of moves) {
    const item = el('li');
    item.append(el('b', '', percent(uses, of)), meter(uses / most), notation(label));
    five.append(item);
  }
  const box = el('section', 'ps-lead');
  box.setAttribute('aria-label', title);
  box.append(section(title), five);
  return box;
}

// ---- The figures ----

// One list for each part of the game. Against one opponent, everyone else's figure stands beside each.
function figuresBlock({ all, row, others }, open) {
  const usual = new Map(others ? figures(others, all).map((figure) => [figure.key, figure]) : []);
  const found = figures(row, all);
  const box = el('div', 'ps-figures');
  for (const [view, title] of TABS) {
    const own = found.filter((figure) => figure.view === view);
    if (!own.length) continue;
    const part = el('section');
    part.setAttribute('aria-label', title);
    const head = el('h2', 'ps-part');
    head.append(button('', title, () => open(view)));
    const list = el('ul');
    for (const figure of own) {
      const other = usual.get(figure.key);
      const line = el('li');
      const name = el('span', '', figure.title);
      if (figure.of) name.append(el('small', '', outOf(figure.part, figure.of)));
      const value = el('b', other && clearlyApart(figure, other) ? 'is-apart' : '', said(figure));
      if (other) value.append(el('small', '', `others ${said(other)}`));
      line.append(name, value);
      if (figure.of) line.append(meter(figure.part / figure.of, other && other.part / other.of));
      list.append(line);
    }
    part.append(head, list);
    box.append(part);
  }
  return box.children.length ? box : null;
}

// ---- Weaknesses and strengths ----

function advice(title, items, open) {
  if (!items.length) return null;
  const list = el('ol', 'ps-advice');
  for (const { title: name, view, text, part, of } of items.slice(0, TOP_ADVICE)) {
    const words = el('div');
    words.append(button('ps-title', name, () => open(view)));
    if (text) words.append(el('p', '', text));
    const count = el('span', 'ps-count');
    count.append(el('b', '', percent(part, of)), el('small', '', outOf(part, of)));
    const line = el('li');
    line.append(words, count);
    list.append(line);
  }
  return block(title, '', list);
}

// ---- Against each opponent ----

const COLUMNS = [
  ['big', 'Punishes', '−15 or worse'],
  ['given', 'Punished', 'on block'],
  ['broke', 'Throws', 'broken'],
  ['side', 'Sidesteps', 'right'],
  ['steps', 'Sidesteps', 'a round'],
  ['backdashes', 'Backdashes', 'a round'],
];
// The figures against each opponent met often enough, under the ones against everybody. One that is clearly apart from
// the rest stands out.
function opponentsBlock({ all, record }, choose) {
  const met = new Map(all.opponents.map((other) => [other.character, other]));
  const byKey = (row) => new Map(figures(row, all).map((figure) => [figure.key, figure]));
  const everyone = byKey(all);
  const columns = COLUMNS.filter(([key]) => everyone.has(key));
  const cells = new Map();
  const cellsOf = (character) => {
    if (!cells.has(character)) {
      const row = met.get(character);
      const [own, rest] = [byKey(row), byKey(without(all, row))];
      cells.set(character, columns.map(([key]) => {
        const [figure, other] = [own.get(key), rest.get(key)];
        return figure ? { text: said(figure), apart: other && clearlyApart(figure, other) } : null;
      }));
    }
    return cells.get(character);
  };
  let ranked = new Map();
  let opened = false;
  const orders = {};
  const holder = el('div');
  const box = block('By opponent', '', holder);
  const cell = (key, text, className = '') => el('td', `rk-r is-${key} ${className}`.trim(), text);
  function draw(open) {
    opened = open;
    const every = [...new Set([...met.keys(), ...ranked.keys()])]
      .map((character) => {
        const won = ranked.get(character);
        return { character, games: met.get(character)?.games.counted ?? 0, won, played: won ? won.wins + won.losses : 0 };
      })
      .filter(({ games, played }) => games >= FEW_GAMES || played >= FEW_GAMES)
      .sort((a, b) => b.games - a.games || b.played - a.played);
    // Nobody met often enough yet: the ranked games can still bring some.
    box.hidden = !every.length;
    if (box.hidden) return;
    const heads = columns.map(([, name, under]) => {
      const head = el('span', '', name);
      head.append(el('small', '', under));
      return head;
    });
    const rows = every.map(({ character, games, won, played }) => {
      const result = cell('ranked', played ? score(won.wins, won.losses) : '–', played ? '' : 'is-none');
      const rival = won && mostlyAgainst(won);
      if (rival) result.title = rival;
      result.dataset.sort = played ? won.wins / played : '';
      const counted = games >= FEW_GAMES ? cellsOf(character) : columns.map(() => null);
      return [
        games ? button('', characterName(character), () => choose(character)) : characterName(character),
        cell('games', fmt(games)),
        ...(ranked.size ? [result] : []),
        ...counted.map((each, at) => cell(columns[at][0], each?.text ?? '–', each ? (each.apart ? 'is-apart' : '') : 'is-none')),
      ];
    });
    const usual = [
      'Everyone',
      cell('games', fmt(all.games.counted)),
      ...(ranked.size ? [cell('ranked', score(...['wins', 'losses'].map((key) => [...ranked.values()].reduce((sum, won) => sum + won[key], 0))))] : []),
      ...columns.map(([key]) => cell(key, said(everyone.get(key)))),
    ];
    const made = table('versus', ['Opponent', 'Games', ...(ranked.size ? ['Ranked'] : []), ...heads], [usual, ...rows], {
      order: (orders[ranked.size ? 'ranked' : 'all'] ??= {}),
      top: open ? undefined : TOP_OPPONENTS,
      pinned: 1,
    });
    // The headings leave a narrow page with their columns.
    const names = ['games', ...(ranked.size ? ['ranked'] : []), ...columns.map(([key]) => key)];
    for (const [at, name] of names.entries()) made.tHead.rows[0].cells[at + 1].classList.add(`is-${name}`);
    made.tBodies[0].rows[0].classList.add('is-everyone');
    holder.replaceChildren(made);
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

export const SUMMARY = [
  'summary',
  'Summary',
  (shown, state, { choose, open }) => {
    const { all, row, book } = shown;
    if (row.games.counted < FEW_GAMES)
      return [empty(`Too few games to sum up`, `It takes ${FEW_GAMES}. The other tabs show every count so far.`)];
    const first = lead(row);
    const weak = shown.mine ? advice('Weaknesses', practise(all, row), open) : null;
    const strong = advice('Strengths', works(all, row, book), open);
    return [
      first && leadBlock(first),
      figuresBlock(shown, open),
      (weak || strong) && pair([weak ?? strong], [weak && strong]),
      row === all ? opponentsBlock(shown, choose) : pair([bookBlock(shown)], [punishedBlock(shown)]),
    ].filter(Boolean);
  },
];

// The same lines on the Overview, for the character with the most games: each leads to its tab. Null from too few games.
export function playstyleStrip({ characters }, href) {
  const all = characters.find((each) => each.games.counted);
  const shown = all && all.games.counted >= FEW_GAMES ? figures(all).filter(({ key }) => STRIP.includes(key)) : [];
  if (!shown.length) return null;
  const strip = el('section', 'ps-strip');
  const every = link('All stats', `${href}?character=${all.character}`);
  every.dataset.inPage = '';
  const list = el('ul', 'ps-top');
  for (const figure of shown) {
    const item = el('li');
    item.append(el('b', '', said(figure)));
    if (figure.of) item.append(meter(figure.part / figure.of));
    const to = link(figure.title, `${href}?character=${all.character}&view=${figure.view}`, '');
    to.dataset.inPage = '';
    item.append(to);
    list.append(item);
  }
  strip.append(section('Playstyle', `${characterName(all.character)}, ${fmt(all.games.counted)} games`, every), list);
  return strip;
}
