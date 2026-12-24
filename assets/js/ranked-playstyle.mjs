// <!-- check-allow: ranked -->
// The Playstyle tab of a player's page: a tab per character, the opponents' characters to narrow it to, then what was
// counted as Offense, Defense and Movement. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, fmt, face, section, empty, shortDate } from '/assets/js/ranked-kit.mjs?v=7d3bca512b';
import { FEW_GAMES, VIEWS, many, total } from '/assets/js/ranked-playstyle-views.mjs?v=3cda0af6b9';

// "Since 16 Nov 2026", in the reader's own day; the year stays, since a count goes on past the new one.
const since = (games) =>
  games.since === null
    ? ''
    : `Since ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(games.since))}`;
// "61 of 317 games", or "61 games" where nothing says how many there were.
const gamesOf = ({ counted, total: played }) =>
  played === null ? many(counted, 'game') : `${fmt(counted)} of ${many(played, 'game')}`;

// What the numbers below come from, and plainly when that is too little.
function counted(row, all) {
  const box = el('div', 'rk-panel rk-ps-counted');
  if (row !== all) {
    const who = el('h3', 'rk-ps-vs');
    who.append(face(all.character, 40), el('b', '', characterName(all.character)), el('span', '', 'vs'));
    who.append(face(row.character, 40), el('b', '', characterName(row.character)));
    box.append(who);
  }
  const list = el('dl', 'rk-stats');
  const tile = (label, value, small) => {
    const item = el('div');
    const number = el('dd', '', fmt(value));
    if (small) number.append(el('small', '', small));
    item.append(el('dt', 'rk-cap', label), number);
    list.append(item);
  };
  const { counted: games, total: played } = row.games;
  const of = row === all ? played : all.games.counted;
  tile('Games counted', games, [of === null ? '' : `of ${fmt(of)}`, since(row.games)].filter(Boolean).join(' · '));
  tile('Rounds', row.rounds);
  tile('Moves', total(row.moves, 'all'));
  tile('Throws', total(row.throws, 'uses'));
  box.append(list);
  if (games < FEW_GAMES) box.append(el('p', 'rk-ps-few', `Too few games (${games} of ${FEW_GAMES})`));
  return box;
}

// On a phone the buttons are one row to scroll: the chosen one stays in view.
function inView(list, { offsetLeft, offsetWidth }) {
  if (offsetLeft < list.scrollLeft || offsetLeft + offsetWidth > list.scrollLeft + list.clientWidth)
    list.scrollLeft = offsetLeft - (list.clientWidth - offsetWidth) / 2;
}
// A tab list: the arrow keys, Home and End move between its tabs. Gives the function that marks the chosen one.
function tabList(list, buttons, choose) {
  list.setAttribute('role', 'tablist');
  for (const [index, button] of buttons.entries()) {
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.addEventListener('click', () => choose(index));
  }
  list.append(...buttons);
  list.addEventListener('keydown', (event) => {
    const at = buttons.indexOf(document.activeElement);
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: buttons.length - 1 }[event.key];
    if (at < 0 || next === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    choose((next + buttons.length) % buttons.length);
  });
  return (index) => {
    for (const [at, button] of buttons.entries()) {
      button.setAttribute('aria-selected', String(at === index));
      button.tabIndex = at === index ? 0 : -1;
    }
    if (list.contains(document.activeElement)) buttons[index].focus();
    inView(list, buttons[index]);
  };
}

// Everyone, then the opponents' characters, the most played against first; those with too few games are faded.
function versus(all, row, choose) {
  const box = el('div', 'rk-panel rk-ps-versus');
  const list = el('div', 'rk-ps-foes');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Versus');
  for (const each of [all, ...[...all.opponents].sort((a, b) => b.games.counted - a.games.counted)]) {
    const button = el('button', each !== all && each.games.counted < FEW_GAMES ? 'is-few' : '');
    button.type = 'button';
    button.title = `${each === all ? 'All' : characterName(each.character)} · ${many(each.games.counted, 'game')}`;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(each === row));
    button.append(
      each === all ? el('b', '', 'All') : face(each.character, 40),
      el('small', '', fmt(each.games.counted)),
    );
    button.addEventListener('click', () => choose(each === all ? null : each.character));
    list.append(button);
  }
  box.append(el('span', 'rk-cap', 'Versus'), list);
  return box;
}

// `cache` keeps what was chosen while the reader visits the page's other tabs.
let tabs = 0;
export function playstyleTab(playstyle, view, cache) {
  const { characters } = playstyle;
  if (!cache.has('playstyle'))
    cache.set('playstyle', {
      character: characters[0].character,
      opponent: null,
      view: VIEWS[0][0],
      filter: 'all',
      everyone: false,
    });
  const state = cache.get('playstyle');
  const id = `playstyle-${++tabs}`;
  const list = el('div', 'rk-ps-chars rk-panel');
  list.setAttribute('aria-label', 'Character');
  const panel = el('div', 'rk-ps');
  panel.id = id;
  panel.setAttribute('role', 'tabpanel');
  const buttons = characters.map((row) => {
    const button = el('button');
    button.id = `${id}-${row.character}`;
    button.setAttribute('aria-controls', id);
    const words = el('span');
    words.append(el('b', '', characterName(row.character)), el('small', '', gamesOf(row.games)));
    button.append(face(row.character, 40), words);
    return button;
  });
  const mark = tabList(list, buttons, choose);
  function choose(index) {
    state.character = characters[index].character;
    mark(index);
    panel.setAttribute('aria-labelledby', buttons[index].id);
    draw(characters[index]);
  }
  function draw(all) {
    if (!all.games.counted) {
      const none = el('div', 'rk-panel rk-ps-counted');
      none.append(empty(`${gamesOf(all.games)} counted`));
      panel.replaceChildren(none);
      return;
    }
    // The opponent stays when the character changes, if that character met them.
    const row = all.opponents.find((other) => other.character === state.opponent) ?? all;
    const against = (opponent) => {
      state.opponent = opponent;
      draw(all);
      panel.querySelector('.rk-ps-foes [aria-pressed="true"]').focus({ preventScroll: true });
    };
    const shown = el('div');
    shown.id = `${id}-view`;
    shown.setAttribute('role', 'tabpanel');
    const views = el('div', 'rk-ps-views rk-panel');
    views.setAttribute('aria-label', 'View');
    const names = VIEWS.map(([name, title]) => {
      const button = el('button', '', title);
      button.id = `${id}-${name}`;
      button.setAttribute('aria-controls', shown.id);
      return button;
    });
    const markView = tabList(views, names, look);
    function look(index) {
      const [name, , blocks] = VIEWS[index];
      state.view = name;
      markView(index);
      shown.setAttribute('aria-labelledby', names[index].id);
      shown.replaceChildren(...blocks(row, all, state, against));
    }
    panel.replaceChildren(counted(row, all), views, shown);
    if (all.opponents.length) {
      const foes = versus(all, row, against);
      panel.prepend(foes);
      const [, choices] = foes.children;
      inView(choices, choices.querySelector('[aria-pressed="true"]'));
    }
    look(VIEWS.findIndex(([name]) => name === state.view));
  }
  const head = section(
    'Playstyle',
    [`${gamesOf(playstyle.games)} counted`, since(playstyle.games), `Updated ${shortDate(playstyle.updatedAt)}`]
      .filter(Boolean)
      .join(' · '),
  );
  head.classList.add('rk-ps-head');
  view.replaceChildren(head, list, panel);
  choose(
    Math.max(
      0,
      characters.findIndex((row) => row.character === state.character),
    ),
  );
}
