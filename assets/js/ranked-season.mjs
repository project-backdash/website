// <!-- check-allow: ranked -->
// A player's ranked sets since the season began, and what the Overview counts from them.
import { fetchRanked, profileEndpoint } from '/assets/js/ranked-data.mjs?v=23c01b05c7';

// Ten pages of fifty: past that the page keeps the service's own record.
const PAGES = 10;

// Every set of the season, newest first. Null when the season's start is unknown or the sets go back too far to read.
export async function seasonSets(base, player, startedAt) {
  const start = Date.parse(startedAt ?? '');
  if (!Number.isFinite(start)) return null;
  const sets = [];
  let cursor = null;
  for (let page = 0; page < PAGES; page++) {
    const data = await fetchRanked(base, `${profileEndpoint(player)}/sets`, 'sets', { limit: 50, cursor });
    const inSeason = data.rows.filter((set) => Date.parse(set.date) >= start);
    sets.push(...inSeason);
    cursor = data.nextCursor;
    if (!cursor || inSeason.length < data.rows.length) return sets;
  }
  return null;
}

// How often the ratings before a set had the player winning it; null for a set that says nothing of one of them.
function chance(set) {
  const [mine, other] = set.players.map((side) => side.ratingChange?.before);
  return Number.isFinite(mine) && Number.isFinite(other) ? 1 / (1 + 10 ** ((other - mine) / 400)) : null;
}

// Wins and losses in sets and in games, and the wins to expect: null unless every set has both ratings.
export function recordOf(sets) {
  const total = { sets: sets.length, wins: 0, losses: 0, gameWins: 0, gameLosses: 0, expected: 0 };
  for (const set of sets) {
    const [mine, other] = set.players;
    if (mine.won) total.wins++;
    else total.losses++;
    total.gameWins += mine.score ?? 0;
    total.gameLosses += other.score ?? 0;
    const each = chance(set);
    total.expected = each === null || total.expected === null ? null : total.expected + each;
  }
  return total;
}

function grouped(sets, by) {
  const found = new Map();
  for (const set of sets) {
    const key = by(set);
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(set);
  }
  return found;
}
export const rivalKey = (set) => `${set.players[1].player.name}#${set.players[1].player.tag}`;

// The record with each of the player's characters.
export const byCharacter = (sets) =>
  new Map([...grouped(sets, (set) => set.players[0].character)].map(([id, list]) => [id, recordOf(list)]));

// The record against each character, most sets first, with who played it: how many players, and the most frequent one.
export function byMatchup(sets) {
  return [...grouped(sets, (set) => set.players[1].character)]
    .map(([character, list]) => {
      const rivals = [...grouped(list, rivalKey).values()].sort((a, b) => b.length - a.length);
      const [most] = rivals;
      return { character, ...recordOf(list), players: rivals.length, rival: { player: most[0].players[1].player, sets: most.length } };
    })
    .sort((a, b) => b.sets - a.sets || a.character.localeCompare(b.character));
}

// The rating won and lost with each of the player's characters.
export const ratingBy = (sets) =>
  [...grouped(sets, (set) => set.players[0].character)].map(([character, list]) => ({
    character,
    change: list.reduce((sum, set) => sum + (set.players[0].ratingChange?.change ?? 0), 0),
  }));
