// <!-- check-allow: ranked -->
// The Playstyle tab's pictures: the moves placed on the frames they leave when blocked, what follows a blocked move as
// a flowchart, the choices at each frame range, throw breaks as bars and movement as directions. Every number in them is
// also written beside them or in a list, and every value is set as text, never as markup.
import { el, fmt } from '/assets/js/ranked-kit.mjs?v=8e54eff214';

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

// ---- A flowchart: one blocked move and what follows it ----

// `rows`: { label, kind, uses, share, other, note }. The ribbons are as thick as the choices are common.
export function flowchart(start, rows, heads) {
  const holder = el('div', 'ps-flow');
  const node = el('div', 'ps-from');
  node.append(...start);
  const ribbons = el('div', 'ps-ribbons');
  const table = el('table', 'ps-to');
  const head = el('tr');
  for (const [at, title] of heads.entries()) {
    const cell = el('th', at ? 'rk-r' : '', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = el('tbody');
  for (const row of rows) {
    const line = el('tr');
    const name = el('td');
    name.append(el('i', `ps-key is-${row.kind}`), row.label);
    if (row.note) name.append(el('small', '', row.note));
    line.append(name, el('td', 'rk-r ps-share', row.share));
    line.append(el('td', 'rk-r', row.other ?? fmt(row.uses)));
    body.append(line);
  }
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  holder.append(node, ribbons, table);
  const all = rows.reduce((sum, row) => sum + row.uses, 0);
  let drawn = '';
  function draw() {
    const width = Math.round(ribbons.clientWidth);
    // A name or a note on two lines makes its row taller, so each row is asked where it is.
    const first = body.rows[0]?.offsetTop ?? 0;
    const places = [...body.rows].map((line) => [line.offsetTop - first, line.offsetHeight]);
    if (!width || drawn === [width, places].join()) return;
    drawn = [width, places].join();
    const height = places.reduce((sum, [, tall]) => sum + tall, 0);
    // The start is as tall as all choices together; each ends at the middle of its own row.
    const full = Math.min(height, 270);
    node.style.height = `${full}px`;
    const drawing = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    let from = 0;
    for (const [at, row] of rows.entries()) {
      const thick = all ? (row.uses / all) * full : 0;
      const [top, tall] = places[at];
      const end = Math.min(Math.max(thick, 1.5), tall - 8);
      const to = top + tall / 2 - end / 2;
      const bend = width * 0.55;
      const shape = `M0 ${from}C${bend} ${from} ${width - bend} ${to} ${width} ${to}V${to + end}C${width - bend} ${to + end} ${bend} ${from + thick} 0 ${from + thick}Z`;
      drawing.append(svg('path', { class: `ps-ribbon is-${row.kind}`, d: shape }));
      from += thick;
    }
    ribbons.replaceChildren(drawing);
  }
  const watch = new ResizeObserver(draw);
  watch.observe(ribbons);
  watch.observe(body);
  return holder;
}

// ---- The choices after a block, as columns ----

// `ranges`: { key, title, name, chances, parts: [{ kind, name, uses }] }, one column each. The bar under each says how
// often it came up, and one that came up less than `few` times is faded. A column with `under`, a second line for its
// title, can have `hang`: { part, of }, drawn down from the title on the same scale and faded the same way; `hanging`
// says what that is. A narrow page leaves out the `rare` ones. `selected` is a key or a list of them.
export function frameColumns(ranges, kinds, selected, choose, few, hanging = '') {
  const most = Math.max(...ranges.map((range) => range.chances));
  const holder = el('div', 'ps-columns');
  const legend = el('div', 'ps-legend');
  for (const [kind, name] of kinds) {
    const item = el('span');
    item.append(el('i', `ps-key is-${kind}`), name);
    legend.append(item);
  }
  if (hanging) {
    const item = el('span');
    item.append(el('i', 'ps-key is-hanging'), hanging);
    legend.append(item);
  }
  const plot = el('div', 'ps-plot');
  const hover = tip(holder);
  const mark = (keys) => {
    const on = [keys].flat().map(String);
    for (const button of plot.children) button.setAttribute('aria-pressed', String(on.includes(button.dataset.key)));
  };
  for (const range of ranges) {
    const button = el('button', [range.chances < few && 'is-few', range.rare && 'is-rare'].filter(Boolean).join(' '));
    button.type = 'button';
    button.dataset.key = range.key;
    const said = range.parts.filter((part) => part.uses).map((part) => `${part.name} ${percent(part.uses, range.chances)}`);
    if (range.hang) said.push(`${hanging} ${percent(range.hang.part, range.hang.of)}`);
    button.setAttribute('aria-label', `${range.name}, ${fmt(range.chances)} times: ${said.join(', ')}`);
    const stack = el('span', 'ps-stack');
    for (const part of range.parts) {
      if (!part.uses) continue;
      const share = part.uses / range.chances;
      const piece = el('span', `is-${part.kind}`);
      piece.style.flexGrow = part.uses;
      if (share >= 0.1 && range.chances >= 10) piece.append(percent(part.uses, range.chances));
      stack.append(piece);
    }
    button.append(stack, el('b', '', range.title));
    if (range.under) button.append(el('span', 'ps-under', range.under));
    else button.append(meter(range.chances / most));
    button.append(el('small', '', `${fmt(range.chances)}×`));
    if (range.hang) {
      const bar = el('span', range.hang.of < few ? 'ps-hang is-few' : 'ps-hang');
      bar.style.setProperty('--share', (range.hang.part / range.hang.of).toFixed(3));
      button.append(bar, el('span', 'ps-hung', percent(range.hang.part, range.hang.of)));
    }
    button.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') hover.show(event, range.name, ...said);
    });
    button.addEventListener('pointerleave', hover.hide);
    button.addEventListener('click', () => {
      mark(range.key);
      choose(range.key);
    });
    plot.append(button);
  }
  mark(selected);
  holder.prepend(legend, plot);
  holder.mark = mark;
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

// The player in the middle, the opponent ahead. `ways`: { side, name, value, other }; each side has one or two.
export function compass(ways) {
  const holder = el('div', 'ps-compass');
  const most = Math.max(...ways.flatMap((way) => [way.value, way.other ?? 0])) || 1;
  sized(holder, (width) => {
    const height = Math.min(520, Math.max(340, width));
    const [mx, my] = [width / 2, height / 2];
    const start = 26;
    // Room for the words at each end.
    const reach = { left: mx - start - 14, right: mx - start - 14, up: my - start - 40, down: my - start - 40 };
    const length = Math.min(...Object.values(reach));
    const drawing = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    for (const part of [1 / 3, 2 / 3, 1]) drawing.append(svg('circle', { class: 'ps-ring', cx: mx, cy: my, r: start + length * part }));
    for (const side of ['up', 'down', 'left', 'right']) {
      const own = ways.filter((way) => way.side === side);
      for (const [at, way] of own.entries()) {
        const off = own.length > 1 ? (at ? 34 : -34) : 0;
        const far = start + length * (way.value / most);
        const flat = side === 'left' || side === 'right';
        const sign = side === 'left' || side === 'up' ? -1 : 1;
        const point = (along, across) => (flat ? `${mx + sign * along} ${my + off + across}` : `${mx + across} ${my + sign * along}`);
        const head = Math.min(18, (far - start) * 0.7);
        const [half, tip] = [Math.min(10, 2 + head / 2), Math.min(19, 4 + head)];
        drawing.append(svg('path', {
          class: `ps-way is-${way.kind}`,
          d: `M${point(start, -half)}L${point(far - head, -half)}L${point(far - head, -tip)}L${point(far, 0)}L${point(far - head, tip)}L${point(far - head, half)}L${point(start, half)}Z`,
        }));
        if (way.other !== undefined) {
          const mark = start + length * (way.other / most);
          drawing.append(svg('path', { class: 'ps-other', d: `M${point(mark, -17)}L${point(mark, 17)}` }));
        }
        const words = svg('text', flat
          ? { class: 'ps-word', x: side === 'left' ? 0 : width, y: my + off + (at ? 38 : -26), 'text-anchor': side === 'left' ? 'start' : 'end' }
          : { class: 'ps-word', x: mx, y: side === 'up' ? 20 : height - 10, 'text-anchor': 'middle' });
        words.append(svg('tspan', { class: 'ps-figure' }, way.value.toFixed(1)), ` ${way.name}`);
        drawing.append(words);
      }
    }
    drawing.append(svg('circle', { class: 'ps-self', cx: mx, cy: my, r: 12 }));
    holder.replaceChildren(drawing);
  });
  return holder;
}
