// <!-- check-allow: ranked -->
// Home: the live numbers under the downloads (games of the last 24 hours, online, playing, searching, lobbies, Ranked
// games and players), then the top ten, the latest sets and the characters, all from the public stats service. A count
// the service does not send reads "–", never 0. A part whose answer does not come keeps its place, says so and tries
// again.
import { characterName, setPath, fetchRanked } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, fmt, signed, ago, face } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { nameInto, fitNames } from '/assets/js/player-name.mjs?v=f4f589f1dc';
import { drawTopPlayers } from '/assets/js/top-players.mjs?v=6596ad03d2';

const root = document.querySelector('[data-hub]');
const base = root.dataset.rankedApi;
// Latest sets lists ten, as tall as the top ten beside it (phones show five).
const FEED = 10;
const q = (selector) => root.querySelector(selector);

// ---- Small parts ----
function message(list, text) {
  list.replaceChildren(el('li', 'hub-msg', text));
}
const set = (key, text) => {
  for (const node of root.querySelectorAll(`[data-n="${key}"]`)) node.textContent = text;
};

// A count as the service sends it, or null when it is missing, null or not a count.
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

// ---- Site totals (/v1/public/stats): players, Ranked games and the games of the last 24 hours ----
// The service recomputes them every five minutes, and a read its edge has not kept takes it about ten seconds, so
// this read waits longer than the others and nothing on screen waits for it. A failed read keeps the last numbers.
async function drawTotals() {
  const response = await fetch(new URL('/v1/public/stats', base), {
    credentials: 'omit',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Object.assign(new Error('totals'), { status: response.status });
  const { totals } = await response.json();
  set('day', fmt(count(totals?.gamesLast24h)));
  set('ranked', fmt(count(totals?.rankedGames)));
  set('accounts', fmt(count(totals?.accounts)));
}

// ---- Who is online, the open lobbies and who is searching or playing (/v2/online) ----
let live = null;
async function online() {
  try {
    const response = await fetch(new URL('/v2/online', base), {
      credentials: 'omit',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return count(data?.players) != null ? data : null;
  } catch {
    return null;
  }
}
// A page that has never read /v2/online stops asking after its first try; one that has keeps its last answer.
let onlineTried = false;
let onlineSeen = false;
async function drawOnline() {
  if (onlineTried && !onlineSeen) return;
  onlineTried = true;
  const answer = await online();
  if (answer) {
    live = answer;
    onlineSeen = true;
  }
  set('online', fmt(count(live?.players)));
  set('lobbies', fmt(count(live?.lobbies)));
  // Players in a set are always two a set, so a service that predates playingPlayers still gives them.
  const sets = count(live?.setsPlaying);
  set('playing', fmt(count(live?.playingPlayers) ?? (sets == null ? null : 2 * sets)));
  set('searching', fmt(count(live?.searching)));
}

// ---- The top ten ----
async function drawTop() {
  try {
    drawTopPlayers(q('[data-board]'), (await fetchRanked(base, 'leaderboard', 'leaderboard', { limit: 10 })).rows);
  } catch (error) {
    if (!q('[data-board] .top-row')) message(q('[data-board]'), 'The board is not available right now.');
    throw error;
  }
}

// A player's name wraps at its natural breaks and steps down a size when a part is too wide for its column (see
// player-name.mjs); Latest sets fits its names again whenever it changes width (Top players does so itself).
const nameOf = (name) => nameInto(el('b'), name);
const refit = new ResizeObserver((entries) => {
  for (const entry of entries) fitNames(entry.target.querySelectorAll('.pbd-name'));
});
refit.observe(q('[data-feed]'));

// ---- Latest sets: winner, score, loser, both rating changes and when; each row opens its set ----
const sides = (row) => (row.players[1].won && !row.players[0].won ? [row.players[1], row.players[0]] : row.players);
async function drawSets() {
  try {
    drawFeed((await fetchRanked(base, 'recent-sets', 'recent-sets', { limit: FEED })).rows);
  } catch (error) {
    if (!q('[data-feed] .hub-set')) message(q('[data-feed]'), 'The latest Ranked sets are not available right now.');
    throw error;
  }
}
function drawFeed(rows) {
  const list = q('[data-feed]');
  if (!rows.length) return message(list, 'No Ranked sets yet.');
  list.replaceChildren(
    ...rows.map((row) => {
      const [winner, loser] = sides(row);
      const href = setPath(winner.player, row.id);
      const line = el(href ? 'a' : 'div', 'hub-set');
      if (href) line.href = href;
      // The character, then the rating change, which keeps to itself on the next line when the two do not fit one.
      const side = (entry, className) => {
        const box = el('span', 'hub-side ' + className);
        const detail = el('span', '', characterName(entry.character));
        const change = entry.ratingChange?.change;
        if (Number.isFinite(change)) {
          const shift = el('span', 'hub-shift');
          shift.append(
            el('span', 'hub-dot', '· '),
            el('span', change > 0 ? 'hub-up' : change < 0 ? 'hub-down' : '', signed(change)),
          );
          detail.append(' ', shift);
        }
        box.append(nameOf(entry.player.name), detail);
        return box;
      };
      const score = winner.score != null && loser.score != null ? `${winner.score}–${loser.score}` : '–';
      line.append(
        face(winner.character, 40, { className: 'hub-f32' }),
        side(winner, 'hub-won'),
        el('span', 'hub-score', score),
        face(loser.character, 40, { className: 'hub-f32 hub-lost' }),
        side(loser, 'hub-lost-side'),
        el('span', 'hub-when', ago(row.date) + (row.outcome === 'quit' ? ' · Forfeit' : '')),
      );
      line.setAttribute(
        'aria-label',
        `${winner.player.name} beat ${loser.player.name} ${score}, ${ago(row.date)}${row.outcome === 'quit' ? ', forfeit' : ''}`,
      );
      const item = el('li');
      item.append(line);
      return item;
    }),
  );
  fitNames(list.querySelectorAll('.pbd-name'));
}

// ---- Characters: share of picks, and the best win rates from 30 games. Bars stay neutral; the numbers say it. ----
async function drawCharacters() {
  const picks = q('[data-picks]');
  const rates = q('[data-rates]');
  let data;
  try {
    data = await fetchRanked(base, 'characters', 'characters');
  } catch (error) {
    if (!picks.querySelector('.hub-char')) message(picks, 'Not available right now.');
    if (!rates.querySelector('.hub-char')) message(rates, 'Not available right now.');
    throw error;
  }
  const row = (entry, bar, value, note, half) => {
    const item = el('li', 'hub-char');
    const name = el('span', 'hub-char-name', characterName(entry.character));
    name.append(el('span', '', note));
    const track = el('span', 'hub-track' + (half ? ' hub-half' : ''));
    track.setAttribute('aria-hidden', 'true');
    const fill = el('i');
    fill.style.width = `${(Math.min(1, Math.max(0, bar)) * 100).toFixed(1)}%`;
    track.append(fill);
    item.append(face(entry.character, 40, { className: 'hub-f32' }), name, track, el('span', 'hub-pct', value));
    return item;
  };
  const played = [...data.rows].sort((a, b) => b.games - a.games).slice(0, 8);
  const top = played[0]?.pickRate || 1;
  if (played.length)
    picks.replaceChildren(
      ...played.map((entry) =>
        row(entry, entry.pickRate / top, `${(entry.pickRate * 100).toFixed(1)}%`, `${fmt(entry.games)} games`),
      ),
    );
  else message(picks, 'No Ranked games yet.');
  const rated = data.rows
    .filter((entry) => entry.games >= 30 && entry.winRate != null)
    .sort((a, b) => b.winRate - a.winRate);
  if (rated.length)
    rates.replaceChildren(
      ...rated
        .slice(0, 8)
        .map((entry) =>
          row(
            entry,
            entry.winRate,
            `${Math.round(entry.winRate * 100)}%`,
            `${fmt(entry.wins)} won, ${fmt(entry.losses)} lost`,
            true,
          ),
        ),
    );
  else message(rates, 'No character has 30 games yet.');
  q('[data-rates-foot]').textContent = '30+ games';
}

// ---- Load, then keep it current while the tab is in view ----
// Each part keeps its own time: online and the sets every minute; the totals (recomputed every five minutes), the
// board and the characters every five. A part that failed tries again sooner: a minute after the service said too
// many requests (it asks for a minute), 20 s after anything else.
const jobs = [
  { run: drawTotals, every: 300000 },
  { run: drawOnline, every: 60000 },
  { run: drawSets, every: 60000 },
  { run: drawTop, every: 300000 },
  { run: drawCharacters, every: 300000 },
].map((job) => ({ ...job, next: 0, busy: false }));
async function run(job) {
  job.busy = true;
  try {
    await job.run();
    job.next = Date.now() + job.every;
  } catch (error) {
    job.next = Date.now() + (error?.status === 429 ? 60000 : 20000);
  }
  job.busy = false;
}
function due() {
  if (document.hidden) return;
  const now = Date.now();
  for (const job of jobs) if (!job.busy && now >= job.next) run(job);
}
due();
setInterval(due, 5000);
