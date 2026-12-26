// <!-- check-allow: ranked -->
// The Playstyle tab of a player's page: a character and the opponents' characters to narrow it to, and what was
// counted as Offense, Defense and Movement. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, fmt, empty, shortDate } from '/assets/js/ranked-kit.mjs?v=7d3bca512b';
import { select } from '/assets/js/ranked-ui.mjs?v=d1d2695caf';
import { FEW_GAMES, VIEWS, many, highlight } from '/assets/js/ranked-playstyle-views.mjs?v=7e1cf7548e';

// "Since 16 Nov 2026", in the reader's own day; the year stays, since a count goes on past the new one.
const since = (games) =>
  games.since === null
    ? ''
    : `Since ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(games.since))}`;
// "61 of 317 games", or "61 games" where nothing says how many there were.
const gamesOf = ({ counted, total: played }) =>
  played === null ? many(counted, 'game') : `${fmt(counted)} of ${many(played, 'game')}`;

function picker(label, options, value, change) {
  const field = select(label, options, value, change);
  field.className = 'sheet-select';
  return field;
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
  };
}

// `cache` keeps what was chosen while the reader visits the page's other tabs.
let tabCount = 0;
export function playstyleTab(playstyle, view, cache) {
  const { characters } = playstyle;
  if (!cache.has('playstyle'))
    cache.set('playstyle', {
      character: (characters.find((c) => c.games.counted) ?? characters[0]).character,
      opponent: null,
      view: VIEWS[0][0],
      filter: 'all',
      everyone: false,
    });
  const state = cache.get('playstyle');
  const id = `playstyle-${++tabCount}`;
  const tabs = el('div', 'style-tabs');
  tabs.setAttribute('aria-label', 'Playstyle');
  const panel = el('div', 'rk-ps');
  panel.id = id;
  panel.setAttribute('role', 'tabpanel');
  const names = VIEWS.map(([name, title]) => {
    const button = el('button', '', title);
    button.id = `${id}-${name}`;
    button.setAttribute('aria-controls', id);
    return button;
  });
  const mark = tabList(tabs, names, look);
  const answer = el('div', 'style-answer');
  answer.setAttribute('role', 'status');
  const filters = el('div', 'style-filters');
  const body = el('div');
  const figures = el('div', 'style-numbers');
  panel.append(answer, filters, figures, body);
  const foot = el('p', 'rk-foot', [
    'All characters · ' + gamesOf(playstyle.games) + ' counted', since(playstyle.games), 'Updated ' + shortDate(playstyle.updatedAt),
  ].filter(Boolean).join(' · '));
  view.replaceChildren(tabs, panel, foot);

  let index;
  function look(next) {
    index = next;
    state.view = VIEWS[index][0];
    mark(index);
    panel.setAttribute('aria-labelledby', names[index].id);
    draw();
  }
  function draw(focus) {
    const all = characters.find((c) => c.character === state.character) ?? characters[0];
    // The opponent stays when the character changes, if that character met them.
    const row = all.opponents.find((c) => c.character === state.opponent) ?? all;
    state.opponent = row === all ? null : row.character;
    const against = (opponent) => {
      state.opponent = opponent;
      draw('Opponent');
    };
    filters.replaceChildren();
    if (characters.length > 1) {
      const options = characters.map((c) => [c.character, characterName(c.character)]);
      filters.append(picker('Character', options, all.character, (value) => {
        state.character = value;
        draw('Character');
      }));
    }
    if (all.opponents.length) {
      // Everyone first, then the most played opponents. The count stays beside each name.
      const options = [...all.opponents].sort((a, b) => b.games.counted - a.games.counted)
        .map((c) => [c.character, `${characterName(c.character)} (${fmt(c.games.counted)})`]);
      filters.append(picker('Opponent', [['', 'All characters'], ...options], state.opponent ?? '', against));
    }
    const describe = () => {
      const vs = row === all ? '' : ' vs ' + characterName(row.character);
      const title = el('h2', 'rk-h', characterName(all.character) + vs);
      const sample = [gamesOf(row.games) + ' counted'];
      if (row.games.counted) sample.push(many(row.rounds, 'round'));
      if (row.games.counted && row.games.counted < FEW_GAMES) sample.unshift('Small sample');
      const basis = el('p', 'style-sample', sample.join(' · '));
      answer.replaceChildren(title, basis);
      figures.replaceChildren(...(row.games.counted ? highlight(row, state) : []));
    };
    if (!row.games.counted) {
      body.replaceChildren();
      const counted = characters.filter((c) => c.games.counted).sort((a, b) => b.games.counted - a.games.counted);
      if (counted.length) {
        const list = el('section', 'counted-list');
        list.append(el('h2', 'rk-h', 'Counted games'));
        for (const other of counted) {
          const pick = el('button', '', characterName(other.character));
          pick.type = 'button';
          pick.append(el('b', '', fmt(other.games.counted)));
          pick.addEventListener('click', () => {
            state.character = other.character;
            draw('Character');
          });
          list.append(pick);
        }
        body.append(list);
      } else body.append(empty('No playstyle data yet.'));
    } else body.replaceChildren(...VIEWS[index][2](row, all, state, against, describe));
    describe();
    if (focus) filters.querySelector(`select[aria-label="${focus}"]`)?.focus();
  }
  look(Math.max(0, VIEWS.findIndex(([name]) => name === state.view)));
}
