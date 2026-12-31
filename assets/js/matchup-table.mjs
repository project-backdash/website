// <!-- check-allow: ranked -->
import { el, number, percent } from '/assets/js/ranked-ui.mjs?v=7ed399619b';
import { face } from '/assets/js/ranked-kit.mjs?v=8cbeccffd1';
import { characterName } from '/assets/js/ranked-data.mjs?v=8db1fad070';

export const FEW_GAMES = 10;

// Player rows combine the selected characters and keep whole percentages. The site-wide
// matchup table uses the service's rate (one decimal). Draws stay out of both denominators.
export function matchupTable({ player = false, href, caption = 'Matchups' } = {}) {
  const table = el('table', 'matchup-table');
  table.setAttribute('aria-label', caption);
  const body = table.createTBody();
  const head = table.createTHead().insertRow();
  const name = (row) => characterName(row.opponentCharacter);
  const columns = [
    ['Opponent', name],
    ['Games', (row) => row.games],
    ['W–L', (row) => row.wins - row.losses],
    ['Win', (row) => row.winRate],
  ];
  let data = [], column = 1, direction = -1;
  for (const [i, [label]] of columns.entries()) {
    const th = el('th');
    th.scope = 'col';
    const button = el('button', '', label);
    button.type = 'button';
    if (i === 2) button.setAttribute('aria-label', 'W–L, sort by wins minus losses');
    button.addEventListener('click', () => {
      direction = i === column ? -direction : i ? -1 : 1;
      column = i;
      draw();
    });
    th.append(button);
    head.append(th);
  }

  function draw() {
    for (const th of head.cells) th.removeAttribute('aria-sort');
    head.cells[column].setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
    const value = columns[column][1];
    const sorted = [...data].sort((a, b) => {
      const left = value(a), right = value(b);
      // A game without a decision has no win rate and sorts last in either direction.
      if ((left == null) !== (right == null)) return left == null ? 1 : -1;
      const order = column ? left - right : left.localeCompare(right);
      return direction * order || b.games - a.games || name(a).localeCompare(name(b));
    });
    body.replaceChildren();
    for (const row of sorted) {
      const tr = body.insertRow();
      const who = el('th');
      who.scope = 'row';
      const title = el(href ? 'a' : 'span', 'with-face');
      title.append(face(row.opponentCharacter, 40), name(row));
      if (href) title.href = href(row.opponentCharacter);
      who.append(title);
      const few = row.games < FEW_GAMES;
      tr.classList.toggle('is-few', few);
      const cell = el('td', 'matchup-rate');
      const share = row.winRate;
      if (share != null && !few) {
        const track = el('span', 'rk-dv');
        const fill = el('i');
        fill.style.left = Math.min(50, share * 100) + '%';
        fill.style.width = Math.abs(share - .5) * 100 + '%';
        fill.className = share > .5 ? 'gain' : 'loss';
        track.setAttribute('aria-hidden', 'true');
        track.append(fill);
        cell.append(track);
      }
      cell.append(share == null ? '–' : player ? Math.round(share * 100) + '%' : percent(share));
      if (few) cell.append(el('small', '', 'Few games'));
      tr.append(who, el('td', '', number(row.games)), el('td', '', number(row.wins) + '–' + number(row.losses)), cell);
    }
  }
  // Only the body changes so the sort button keeps keyboard focus across sorts.
  return { table, update(rows) { data = rows; draw(); } };
}
