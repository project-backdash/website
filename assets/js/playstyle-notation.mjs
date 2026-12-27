// <!-- check-allow: ranked -->
// A move's command drawn the way players write it on paper: an arrow for each direction, filled while it is held, and a
// disc for each button. The written command stays in the page for a screen reader and for copying.
import { el } from '/assets/js/ranked-kit.mjs?v=8e54eff214';

const TURN = { f: 0, 'd/f': 45, d: 90, 'd/b': 135, b: 180, 'u/b': 225, u: 270, 'u/f': 315 };
const MOTIONS = ['qcf', 'qcb', 'hcf', 'hcb'];
const NS = 'http://www.w3.org/2000/svg';

function arrow(way, held) {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', '0 0 20 20');
  node.setAttribute('class', held ? 'nt-way is-held' : 'nt-way');
  const line = document.createElementNS(NS, 'path');
  line.setAttribute('d', 'M2.5 7.5H10V3L17.5 10L10 17V12.5H2.5Z');
  line.setAttribute('transform', `rotate(${TURN[way]} 10 10)`);
  node.append(line);
  return node;
}

// The parts of one step of a command: "d/f+1+2" is a direction and two buttons. Null for anything that is neither.
export function stepOf(text) {
  const parts = text.split('+');
  const way = parts[0].toLowerCase();
  const moved = way in TURN || MOTIONS.includes(way);
  const buttons = moved ? parts.slice(1) : parts;
  if (!buttons.every((button) => /^[1-4]$/.test(button))) return null;
  return { way: moved ? way : '', held: way in TURN && parts[0] !== way, buttons };
}

// A command, or a name such as "EWGF", which stays as written.
export function notation(command) {
  const box = el('span', 'nt');
  const [, stance = '', rest] = /^((?:[A-Z][\w-]*|ws|\([a-z]+\))(?=[ +]))?[ +]?(.*)$/.exec(command);
  const steps = rest.split(',').map((text) => (text === 'n' ? 'n' : stepOf(text)));
  if (steps.includes(null)) {
    box.append(command);
    return box;
  }
  const drawn = el('span', 'nt-row');
  drawn.setAttribute('aria-hidden', 'true');
  if (stance) drawn.append(el('span', 'nt-stance', stance));
  for (const step of steps) {
    const one = el('span', 'nt-step');
    if (step === 'n') one.append(el('span', 'nt-neutral'));
    else {
      if (step.way) one.append(step.way in TURN ? arrow(step.way, step.held) : el('span', 'nt-stance', step.way));
      if (step.buttons.length) one.append(el('b', step.buttons.length > 1 ? 'nt-button is-wide' : 'nt-button', step.buttons.join('+')));
    }
    drawn.append(one);
  }
  box.append(el('span', 'nt-text', command), drawn);
  return box;
}
