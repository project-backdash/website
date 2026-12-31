// <!-- check-allow: ranked -->
// The Playstyle tab's pictures: the moves placed on the frames they leave when blocked, what follows a block, throw
// breaks as bars and movement as directions. Every number in them is
// also written beside them or in a list, and every value is set as text, never as markup.
import { el, fmt } from '/assets/js/ranked-kit.mjs?v=8cbeccffd1';
import { sortable } from '/assets/js/table-sort.mjs?v=270571b88d';
import { notation } from '/assets/js/playstyle-notation.mjs?v=8ef4c5daf3';

function svg(tag, attributes = {}, ...content) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...content);
  return node;
}
export const signed = (value, digits = 0) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(digits);
// "<1%" where something happened and rounds to nothing: 0% only ever means never.
export const percent = (part, of, digits = 0) => {
  const share = of ? (100 * part) / of : 0;
  const least = 10 ** -digits;
  if (share && share < least / 2) return `<${least}%`;
  return `${share ? share.toFixed(digits) : 0}%`;
};

// Draws again whenever the picture's own width changes, never for its height.
function sized(node, draw) {
  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    const now = Math.round(contentRect.width);
    if (!now || now === width) return;
    width = now;
    draw(now);
  }).observe(node);
  return node;
}

// One line of text beside the pointer.
function tip(holder) {
  const box = el('div', 'ps-tip');
  box.hidden = true;
  holder.append(box);
  return {
    show(event, title, ...lines) {
      box.replaceChildren(el('b', '', title), ...lines.map((line) => el('span', '', line)));
      box.hidden = false;
      const frame = holder.getBoundingClientRect();
      const left = Math.min(Math.max(event.clientX - frame.left - box.offsetWidth / 2, 0), frame.width - box.offsetWidth);
      const above = event.clientY - frame.top - box.offsetHeight - 16;
      box.style.transform = `translate(${left}px, ${above < 0 ? event.clientY - frame.top + 20 : above}px)`;
    },
    hide() {
      box.hidden = true;
    },
  };
}

// ---- Moves by the frames they leave on block ----

// `moves`: { key, label, words, onBlock, uses, share, name, note, picks, hit }. `hit` is how often a block of the move
// got the player hit back, null where too few were blocked to say: that much of its circle is filled. Anything past the
// ends of the line sits at its end.
const WORST = -16;
const BEST = 9;
// The part of a circle under a level line that is `share` of its area.
function level(cx, cy, r, share) {
  // The angle over the cut, found by halving: the area under it grows with the angle.
  let [low, high] = [0, 2 * Math.PI];
  for (let step = 0; step < 24; step += 1) {
    const angle = (low + high) / 2;
    if ((angle - Math.sin(angle)) / (2 * Math.PI) < share) low = angle;
    else high = angle;
  }
  const [half, y] = [r * Math.sin(low / 2), cy + r * Math.cos(low / 2)];
  return `M${cx - half} ${y}A${r} ${r} 0 ${low > Math.PI ? 1 : 0} 0 ${cx + half} ${y}Z`;
}
export function frameLine(moves, selected, choose) {
  const holder = el('div', 'ps-line');
  const picture = el('div');
  holder.append(picture);
  const hover = tip(holder);
  holder.mark = (key) => {
    selected = key;
    for (const move of picture.querySelectorAll('.ps-move')) move.classList.toggle('is-on', move.dataset.key === key);
  };
  sized(picture, (width) => {
    const wide = width > 700;
    const edge = wide ? 46 : 26;
    const x = (frames) => edge + ((Math.min(BEST, Math.max(WORST, frames)) - WORST) / (BEST - WORST)) * (width - 2 * edge);
    const most = Math.max(...moves.map((move) => move.uses));
    const largest = wide ? 60 : 34;
    const placed = [];
    for (const move of [...moves].sort((a, b) => b.uses - a.uses)) {
      const r = Math.max(4.5, largest * Math.sqrt(move.uses / most));
      const at = { ...move, r, x: x(move.onBlock), y: 0 };
      // The nearest free height to the middle, first above and then below it.
      for (let step = 0; step < 900; step += 1) {
        at.y = Math.ceil(step / 2) * 3 * (step % 2 ? -1 : 1);
        if (placed.every((other) => Math.hypot(other.x - at.x, other.y - at.y) >= other.r + r + 2)) break;
      }
      placed.push(at);
    }
    const top = Math.min(...placed.map((at) => at.y - at.r)) - 14;
    const bottom = Math.max(...placed.map((at) => at.y + at.r)) + 14;
    const height = bottom - top;
    const drawing = svg('svg', { width, height: height + 56, viewBox: `0 ${top} ${width} ${height + 56}`, 'aria-hidden': 'true' });
    const punishable = x(-9.5);
    drawing.append(
      svg('rect', { class: 'ps-zone-bad', x: 0, y: top, width: punishable, height }),
      svg('line', { class: 'ps-zero', x1: x(0), x2: x(0), y1: top, y2: bottom }),
      svg('line', { class: 'ps-axis', x1: 0, x2: width, y1: bottom, y2: bottom }),
    );
    for (const frames of [WORST, -10, -5, 0, 5, BEST]) {
      const words = `${frames === WORST ? '≤ ' : frames === BEST ? '≥ ' : ''}${signed(frames)}`;
      drawing.append(svg('text', { class: 'ps-tick', x: x(frames), y: bottom + 23, 'text-anchor': 'middle' }, words));
    }
    for (const [at, words] of [[punishable / 2, '−10 or worse'], [(punishable + width) / 2, 'Frames on block']])
      drawing.append(svg('text', { class: 'ps-tick', x: at, y: bottom + 47, 'text-anchor': 'middle' }, words));
    for (const at of placed) {
      const mark = svg('g', { class: `ps-move${at.onBlock > 0 ? ' is-plus' : ''}`, 'data-key': at.key });
      mark.append(svg('circle', { cx: at.x, cy: at.y, r: at.r }));
      if (at.hit) mark.append(svg('path', { class: 'ps-hit', d: level(at.x, at.y, at.r, at.hit) }));
      mark.append(svg('circle', { class: 'ps-rim', cx: at.x, cy: at.y, r: at.r }));
      // The command, or a long one's name with a word on each line; neither where it would not fit.
      const fits = (lines) => Math.min(wide ? 21 : 17, 1.9 * at.r, (1.8 * at.r) / (0.56 * Math.max(...lines.map((line) => line.length))) / (lines.length > 1 ? 1.12 : 1));
      let lines = [at.label];
      if (fits(lines) < 12 && at.words.length === 2) lines = at.words;
      const size = fits(lines);
      if (size >= 12) {
        const share = at.r > (wide ? 30 : 27) && lines.length === 1;
        for (const [index, line] of lines.entries()) {
          const y = share ? at.y + size * 0.1 : at.y + size * (0.35 + 1.05 * (index - (lines.length - 1) / 2));
          mark.append(svg('text', { x: at.x, y, 'text-anchor': 'middle', 'font-size': size }, line));
        }
        if (share) mark.append(svg('text', { class: 'ps-small', x: at.x, y: at.y + size * 0.1 + 17, 'text-anchor': 'middle' }, at.share));
      }
      mark.addEventListener('pointermove', (event) => hover.show(event, at.label, at.name, `${signed(at.onBlock)} on block`, ...at.note));
      mark.addEventListener('pointerleave', hover.hide);
      if (at.picks) {
        mark.classList.add('is-pick');
        mark.addEventListener('click', () => choose(at.key));
      }
      drawing.append(mark);
    }
    picture.replaceChildren(drawing);
    holder.mark(selected);
  });
  return holder;
}

// ---- What follows a block ----

// `rows`: { label, kind, uses, share, other, note }, most frequent first, each with a bar as long as it is common.
export function followed(rows, heads, sort) {
  const table = el('table', 'ps-to');
  const head = el('tr');
  for (const [at, title] of heads.entries()) {
    const cell = el('th', at ? 'rk-r' : '', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const thead = el('thead');
  thead.append(head);
  const body = el('tbody');
  const all = rows.reduce((sum, row) => sum + row.uses, 0);
  for (const row of rows) {
    const line = el('tr', `is-${row.kind}`);
    const name = el('td');
    name.append(row.kind === 'attack' || row.kind === 'throw' ? notation(row.label) : row.label);
    if (row.note) name.append(el('small', '', row.note));
    name.append(meter(row.uses / all));
    line.append(name, el('td', 'rk-r ps-share', row.share), el('td', 'rk-r', row.other ?? fmt(row.uses)));
    body.append(line);
  }
  table.append(thead, body);
  return sortable(table, sort);
}

// One line for each thing that was blocked: what it was, what came next as one bar, and `last`, a number of its own.
// `rows`: { key, title, under, name, chances, parts: [{ kind, name, uses }], last }. Fewer than `few` times is faded.
export function choiceList(rows, kinds, selected, choose, few, heads) {
  const holder = el('div', 'ps-choices');
  const legend = el('div', 'ps-legend');
  for (const [kind, name] of kinds) {
    const item = el('span');
    item.append(el('i', `ps-key is-${kind}`), name);
    legend.append(item);
  }
  const top = el('div', 'ps-choices-top');
  top.append(...heads.map((title) => el('span', '', title)));
  const list = el('div');
  const hover = tip(holder);
  for (const row of rows) {
    const button = el('button', row.chances < few ? 'is-few' : '');
    button.type = 'button';
    button.dataset.key = row.key;
    const said = row.parts.filter((part) => part.uses).map((part) => `${part.name} ${percent(part.uses, row.chances)}`);
    button.setAttribute('aria-label', `${row.name}, ${fmt(row.chances)} times: ${said.join(', ')}`);
    const title = el('span', 'ps-choice');
    title.append(row.drawn ? notation(row.title) : el('b', '', row.title));
    if (row.under) title.append(el('small', '', row.under));
    button.append(title, parts(row.parts, row.chances, 0.14), el('span', 'ps-last', row.last));
    button.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') hover.show(event, row.name, ...said);
    });
    button.addEventListener('pointerleave', hover.hide);
    button.addEventListener('click', () => choose(row.key));
    list.append(button);
  }
  holder.mark = (keys) => {
    const on = [keys].flat().map(String);
    for (const button of list.children) button.setAttribute('aria-pressed', String(on.includes(button.dataset.key)));
  };
  holder.mark(selected);
  holder.prepend(legend, top, list);
  return holder;
}

// ---- Parts of one whole ----

// `least` is the smallest share with its number written in it; without one, none has.
export function parts(items, of, least = Infinity) {
  const line = el('span', 'ps-parts');
  line.setAttribute('aria-hidden', 'true');
  for (const { kind, uses } of items) {
    if (!uses) continue;
    const piece = el('span', `is-${kind}`);
    piece.style.flexGrow = uses / of;
    if (uses / of >= least) piece.append(percent(uses, of));
    line.append(piece);
  }
  return line;
}
export function meter(share, other) {
  const line = el('span', 'ps-meter');
  line.setAttribute('aria-hidden', 'true');
  const fill = el('i');
  fill.style.width = `${100 * Math.min(1, share)}%`;
  line.append(fill);
  if (other !== undefined) {
    const mark = el('u');
    mark.style.left = `${100 * Math.min(1, other)}%`;
    line.append(mark);
  }
  return line;
}

// ---- Movement ----

// The two sides of one choice, left and right, with the middle marked.
export function sideBar(right) {
  const line = el('span', 'ps-side');
  line.setAttribute('aria-hidden', 'true');
  const left = el('i');
  left.style.width = `${(100 * (1 - right)).toFixed(1)}%`;
  line.append(left, el('u'));
  return line;
}
