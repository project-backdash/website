// <!-- check-allow: ranked -->
// The Playstyle tab of a player's page: a character and the opponents' characters to narrow it to, and what was
// counted as Offense, Defense and Movement. Every value is set as text, never as markup.
import { characterName } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, fmt, empty, shortDate } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { select } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { without } from '/assets/js/playstyle-data.mjs?v=0f9a3d3fef';
import { mostlyAgainst, punishBook } from '/assets/js/playstyle-read.mjs?v=20ad126e11';
import { SUMMARY } from '/assets/js/ranked-playstyle-summary.mjs?v=59c2db05f7';
import { FEW_GAMES, FILTERS, VIEWS as COUNTS, many } from '/assets/js/ranked-playstyle-views.mjs?v=794eb5f116';

// The read first, then the counts behind it.
const VIEWS = [SUMMARY, ...COUNTS];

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

// What the page's address says to show, each part only where it is one the page has.
function fromAddress(state, characters) {
  const query = new URLSearchParams(location.search);
  if (![...query.keys()].length) return;
  const pick = (key, allowed, usual) => (allowed.includes(query.get(key)) ? query.get(key) : usual);
  state.character = pick('character', characters.map((c) => c.character), state.character);
  const met = characters.find((c) => c.character === state.character).opponents.map((c) => c.character);
  state.opponent = pick('opponent', met, null);
  state.view = pick('view', VIEWS.map(([name]) => name), VIEWS[0][0]);
  state.filter = pick('situation', FILTERS.map(([id]) => id), START.filter);
  // The view keeps only what this character has, and opens on the usual one otherwise.
  state.afterBlocked = query.get('blocked');
  state.beside = query.get('beside');
  state.afterBlocking = query.get('blocking');
}
// The address names the character and whatever is not as the page opens, so it can be shared and reloaded.
function toAddress(state) {
  const query = new URLSearchParams({ character: state.character });
  if (state.opponent) query.set('opponent', state.opponent);
  if (state.view !== VIEWS[0][0]) query.set('view', state.view);
  if (state.filter !== START.filter) query.set('situation', state.filter);
  if (state.view === 'offense' && state.afterBlocked !== state.usual.afterBlocked) query.set('blocked', state.afterBlocked);
  if (state.view === 'offense' && state.beside) query.set('beside', state.beside);
  if (state.view === 'defense' && state.afterBlocking !== state.usual.afterBlocking) query.set('blocking', state.afterBlocking);
  history.replaceState(history.state, '', `${location.pathname}?${query}`);
}

// `cache` keeps what was chosen while the reader visits the page's other tabs. `record(character)` gives a promise of
// the ranked games won and lost with it against each opponent's character, and the player most of them were against, as
// [{ character, wins, losses, rival: { name, games } }], with null for a rival nobody knows. `standing(character)` gives
// the rank and rating of it, or nothing. `mine()` says whether the reader marked this player as themselves, who also
// sees what to practise.
const START = { filter: 'neutral', afterBlocked: null, afterBlocking: null, beside: null };
let tabCount = 0;
export function playstyleTab(playstyle, view, cache, record = async () => [], standing = () => '', mine = () => false) {
  const { characters } = playstyle;
  if (!cache.has('playstyle'))
    cache.set('playstyle', {
      character: (characters.find((c) => c.games.counted) ?? characters[0]).character,
      opponent: null,
      view: VIEWS[0][0],
      ...START,
      // What each opens on, which the address leaves out.
      usual: {},
    });
  const state = cache.get('playstyle');
  fromAddress(state, characters);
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
  panel.append(answer, filters, body);
  const foot = el('p', 'rk-foot', [
    'All characters, ranked and unranked · ' + gamesOf(playstyle.games) + ' counted', since(playstyle.games), 'Updated ' + shortDate(playstyle.updatedAt),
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
    const title = characterName(all.character) + (row === all ? '' : ` vs ${characterName(row.character)}`);
    const sample = [standing(all.character), gamesOf(row.games) + ' counted'].filter(Boolean);
    if (row.games.counted) sample.push(many(row.rounds, 'round'));
    if (row.games.counted && row.games.counted < FEW_GAMES) sample.unshift('Small sample');
    const line = el('p', 'style-sample', sample.join(' · '));
    answer.replaceChildren(el('h2', 'rk-h', title), line);
    // The ranked games against that character, when the stats service has them.
    if (row !== all)
      record(all.character).then((list) => {
        const won = list.find((each) => each.character === row.character);
        if (!won) return;
        const against = mostlyAgainst(won);
        line.textContent = [...sample, `${fmt(won.wins)}–${fmt(won.losses)} ranked${against && `, ${against}`}`].join(' · ');
      }).catch(() => {});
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
    } else {
      const shown = {
        all,
        row,
        others: row === all ? null : without(all, row),
        book: punishBook(all, row),
        mine: mine(),
        record: () => record(all.character),
      };
      body.replaceChildren(
        ...VIEWS[index][2](shown, state, {
          choose: against,
          changed: () => toAddress(state),
          open: (name) => {
            look(VIEWS.findIndex(([each]) => each === name));
            names[index].focus();
            tabs.scrollIntoView({ block: 'nearest' });
          },
        }),
      );
    }
    toAddress(state);
    if (focus) filters.querySelector(`select[aria-label="${focus}"]`)?.focus();
  }
  look(Math.max(0, VIEWS.findIndex(([name]) => name === state.view)));
}
