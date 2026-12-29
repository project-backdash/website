// <!-- check-allow: ranked -->
// Sorting for a finished table: each heading becomes a button, and choosing one reorders the rows.

// A cell sorts by its data-sort, or by the text on show without the small print under it. "3 of 9" is a share.
function valueOf(cell) {
  if (cell.dataset.sort !== undefined) {
    const given = cell.dataset.sort;
    return given === '' ? null : Number.isNaN(Number(given)) ? given : Number(given);
  }
  const copy = cell.cloneNode(true);
  for (const small of copy.querySelectorAll('small')) small.remove();
  const text = copy.textContent.trim().replace('−', '-').replace(/,(?=\d{3})/g, '');
  if (!text || text === '–' || text === '—') return null;
  const share = /^(\d+) of (\d+)$/.exec(text);
  if (share) return Number(share[2]) ? share[1] / share[2] : null;
  // "<1%" stays under "1%".
  const amount = /^i?(<?)([+-]?\d+(?:\.\d+)?)%?(?: .*)?$/.exec(text);
  return amount ? Number(amount[2]) / (amount[1] ? 2 : 1) : text;
}

// `order` is the column and direction in use; a caller that draws its table again keeps it. `top` limits the rows on
// show, `pinned` rows stay first and `last` rows stay last, and the columns in `given` sort in the order the rows came in.
export function sortable(table, { order = {}, top, pinned = 0, last = 0, given = [], onSort } = {}) {
  const heads = [...table.tHead.rows[0].cells];
  const body = table.tBodies[0];
  const all = [...body.rows];
  const first = all.slice(0, pinned);
  const end = all.slice(all.length - last);
  const rows = all.slice(pinned, all.length - last).map((row, place) => ({
    row,
    place,
    values: [...row.cells].map((cell, at) => (given.includes(at) ? place : valueOf(cell))),
  }));
  const isText = (at) => rows.some(({ values }) => typeof values[at] === 'string');
  function draw() {
    const { column, direction } = order;
    for (const [at, head] of heads.entries()) {
      if (at === column) head.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
      else head.removeAttribute('aria-sort');
    }
    if (column !== undefined) {
      const text = isText(column);
      rows.sort((a, b) => {
        const left = a.values[column], right = b.values[column];
        // A cell without a value goes last in either direction.
        if ((left === null) !== (right === null)) return left === null ? 1 : -1;
        const apart = left === null ? 0 : text ? String(left).localeCompare(String(right)) : left - right;
        return direction * apart || a.place - b.place;
      });
    }
    body.replaceChildren(...first, ...rows.slice(0, top).map(({ row }) => row), ...end);
  }
  for (const [at, head] of heads.entries()) {
    if (!head.textContent) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sort-head';
    button.append(...head.childNodes);
    button.addEventListener('click', () => {
      // Names and given orders start from the first, amounts from the largest.
      order.direction = order.column === at ? -order.direction : isText(at) || given.includes(at) ? 1 : -1;
      order.column = at;
      draw();
      onSort?.(at);
    });
    head.append(button);
  }
  draw();
  return table;
}
