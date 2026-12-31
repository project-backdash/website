// <!-- check-allow: ranked -->
// <!-- check-allow: profiles -->
// A player's page, drawn from 404.html at /player/Name-1234: the header (rank, MMR, record, place, today), then
// Overview, Sets, Matchups, Playstyle and Vs, each with its own address, and set pages at
// /player/Name-1234/set/<id>.
// Parts the stats service does not send yet stay hidden until it does.
import {
  CHARACTERS,
  characterName,
  playerPath,
  setPath,
  profileEndpoint,
  parsePlayerRoute,
  fetchRanked,
} from '/assets/js/ranked-data.mjs?v=8db1fad070';
import {
  el,
  regionName,
  fmt,
  signed,
  pct,
  record,
  ago,
  shortDate,
  clock,
  dayLabel,
  sameDay,
  seasonLabel,
  face,
  plate,
  rankTable,
  settling,
  unsure,
  nextBadge,
  lamps,
  isMe,
  setMe,
  loading,
  empty,
  link,
  section,
  gameLetters,
  setScore,
  rounds,
  isRankId,
  isPlaced,
  isPlacing,
  int,
  playerSearch,
  searchForm,
  boardRow,
  rankMark,
} from '/assets/js/ranked-kit.mjs?v=0bc802c74f';
import { pictures } from '/assets/js/ranked-art.mjs?v=0c8a4c34e2';
import { nameInto, fitNames } from '/assets/js/player-name.mjs?v=f4f589f1dc';
import { seasonSets, recordOf, byCharacter, byMatchup, ratingBy, rivalKey } from '/assets/js/ranked-season.mjs?v=fb86f4ec38';
import { playstyleAddress, fetchPlaystyle } from '/assets/js/playstyle-data.mjs?v=c90ed20094';
import { select, characterOptions } from '/assets/js/ranked-ui.mjs?v=1ae30efd85';
import { sortable } from '/assets/js/table-sort.mjs?v=270571b88d';
import { FEW_GAMES, matchupTable } from '/assets/js/matchup-table.mjs?v=0a4f0c42e3';

const CHEVRON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

const lower = (text) => (text === 'Yesterday' ? 'yesterday' : text);
const placed = (row) => isRankId(row?.rankId);

// The page: a player page is in Ranked, so the bar and the menu mark it (the page's own inline script has already
// marked the address, so the 404 text never shows and the bar's Ranked is gold from the first paint).
function frame(main) {
  for (const item of document.querySelectorAll('.bar-links a, .nav-list a'))
    if (item.getAttribute('href') === '/ranked/') item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  const root = el('div', 'wrap rk rk-player');
  main.className = 'page';
  main.replaceChildren(root);
  return root;
}

// The header's set record, place and region. Until the stats service sends them with the profile they come from
// the player's board row, which counts sets for the character the board lists them by, so the page and the board
// always agree.
function ownFacts(profile, row) {
  const rating = profile.rating;
  const sets = rating && setRecord(rating, row);
  return {
    board: row,
    wins: sets?.wins ?? null,
    losses: sets?.losses ?? null,
    position: int(rating?.position) ?? (rating ? int(row?.position) : null),
    region: profile.player.region ?? row?.region ?? null,
  };
}
// A character's set record: the profile's, else the board row's when the board lists the player by it.
// Take both sides of the record together. The board can be one update behind the profile.
function setRecord(row, board) {
  if (int(row.setWins) != null && int(row.setLosses) != null)
    return { wins: row.setWins, losses: row.setLosses, sets: int(row.ratedSets) };
  if (board && board.character === row.character && int(board.wins) != null && int(board.losses) != null)
    return { wins: board.wins, losses: board.losses, sets: int(board.ratedSets) };
  return null;
}

export function playerPage(main, route, base) {
  const root = frame(main);
  const ctx = { base, route, root, profile: null, table: null, setsByDate: new Map(), cache: new Map() };
  const name = `${route.player.name}#${route.player.tag}`;
  document.title = route.view === 'set' ? 'Ranked set | Project Backdash' : 'Ranked player | Project Backdash';
  if (route.view === 'set') return setPage(ctx);

  async function start() {
    root.replaceChildren(loading(`Loading ${route.player.name}`));
    // Read beside the profile, so waiting for it costs no extra round trip.
    const row = boardRow(base, route.player);
    try {
      const [profile, table] = await Promise.all([
        fetchRanked(base, profileEndpoint(route.player), 'profile'),
        rankTable(base),
      ]);
      ctx.profile = profile;
      ctx.table = table;
      ctx.own = ownFacts(profile, await row);
      ctx.path = playerPath(profile.player);
      ctx.hasSets = Array.isArray(profile.recentSets);
      for (const set of profile.recentSets ?? []) ctx.setsByDate.set(set.date, set);
      ctx.playstyleLoaded = loadPlaystyle();
      draw();
    } catch (error) {
      const search = link('Search players', `/stats/players/?q=${encodeURIComponent(route.player.name)}`);
      // The service answers 400 for a tag no player can have (such as 0000): for the reader that is no player too.
      if (error.status === 404 || error.status === 400) {
        const box = el('section', 'rk-panel rk-tab-panel');
        box.append(el('h1', 'rk-missing', `No player called ${name}.`));
        const text = el('p', 'rk-missing-note');
        text.append(search);
        box.append(text);
        return root.replaceChildren(box);
      }
      const retry = el('button', 'rk-btn rk-retry', 'Try again');
      retry.type = 'button';
      retry.addEventListener('click', start);
      const box = el('section', 'rk-panel');
      box.append(
        empty(
          'Stats are unavailable right now.',
          error.status === 429 ? 'Too many requests. Try again in a minute.' : '',
          retry,
        ),
      );
      const head = el('header', 'page-hero');
      head.append(el('h1', 'hero-title', name));
      root.replaceChildren(head, box);
    }
  }

  // Playstyle is a tab only for a player who has one. `ctx.playstyle` is null for everyone else, undefined while the
  // file loads, then the counts, or the error of a file that cannot be used.
  async function loadPlaystyle() {
    const address = playstyleAddress(ctx.profile);
    ctx.playstyle = address ? undefined : null;
    if (!address) return;
    ctx.playstyle = await fetchPlaystyle(address).catch((error) => error);
    drawTabs();
    if (ctx.route.view === 'playstyle') drawView();
  }

  const view = el('div');
  const tabs = el('nav', 'tabs');
  tabs.setAttribute('aria-label', 'Player');
  function draw() {
    // The Playstyle tab shows the player more than a visitor.
    root.replaceChildren(hero(ctx, () => ctx.route.view === 'playstyle' && drawView()), tabs, view);
    drawTabs();
    drawView();
  }
  function drawTabs() {
    const items = [
      ['overview', 'Overview', ctx.path],
      ['matchups', 'Matchups', `${ctx.path}/matchups`],
      ['vs', 'Vs', `${ctx.path}/vs`],
    ];
    if (ctx.hasSets) items.splice(1, 0, ['sets', 'Sets', `${ctx.path}/sets`]);
    if (ctx.playstyle !== null) items.splice(-1, 0, ['playstyle', 'Playstyle', `${ctx.path}/playstyle`]);
    const focused = tabs.contains(document.activeElement) && document.activeElement.getAttribute('href');
    tabs.replaceChildren(
      ...items.map(([id, title, href]) => {
        const tab = link(title, href, '');
        if (id === 'vs') tab.setAttribute('aria-label', 'Vs · Head to head');
        if (id === ctx.route.view) tab.setAttribute('aria-current', 'page');
        return tab;
      }),
    );
    if (focused) [...tabs.children].find((tab) => tab.getAttribute('href') === focused)?.focus({ preventScroll: true });
  }
  function drawView() {
    // Keep older links useful when the service has no sets or a playstyle file is absent.
    if ((ctx.route.view === 'playstyle' && ctx.playstyle === null) || (ctx.route.view === 'sets' && !ctx.hasSets)) {
      history.replaceState(null, '', ctx.path);
      ctx.route = parsePlayerRoute(location.pathname);
      drawTabs();
    }
    const views = { overview, sets: setsTab, matchups: matchupsTab, vs: headToHeadTab, playstyle: playstyleView };
    const show = views[ctx.route.view] ?? overview;
    const current = tabs.querySelector('[aria-current]');
    document.title = [name, current?.textContent, 'Project Backdash'].filter(Boolean).join(' | ');
    view.replaceChildren();
    show(ctx, view);
  }
  // Tabs and in-page links change the address without reloading the player.
  ctx.go = (href) => {
    const next = parsePlayerRoute(new URL(href, location.origin).pathname);
    if (
      !next ||
      next.view === 'set' ||
      next.player.tag !== route.player.tag ||
      next.player.name.toLowerCase() !== route.player.name.toLowerCase()
    )
      return location.assign(href);
    history.pushState(null, '', href);
    ctx.route = next;
    drawTabs();
    drawView();
    const current = tabs.querySelector('[aria-current]');
    current?.focus({ preventScroll: true });
    if (tabs.getBoundingClientRect().top < 56) window.scrollTo(0, 0);
  };
  root.addEventListener('click', (event) => {
    const anchor = event.target.closest?.('a[href]');
    if (
      !anchor ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!anchor.closest('.tabs, [data-in-page]')) return;
    event.preventDefault();
    ctx.go(anchor.getAttribute('href'));
  });
  addEventListener('popstate', () => {
    const next = parsePlayerRoute(location.pathname);
    if (!next || !ctx.profile || next.view === 'set') return location.reload();
    ctx.route = next;
    drawTabs();
    drawView();
  });
  start();
}

// ---- Header ----------------------------------------------------------------------------------------------------

// Today's change from rating rows (one per set), in the reader's own day. When every row read is from today and
// older ones exist, the day may have started further back, so it is left unsaid.
function todayFrom(rows, character, complete) {
  const now = Date.now();
  const done = rows.filter((row) => row.character === character && sameDay(row.date, now));
  if (!complete && done.length && rows.every((row) => sameDay(row.date, now))) return null;
  return {
    change: done.reduce((sum, row) => sum + (Number.isFinite(row.change) ? row.change : 0), 0),
    wins: done.filter((row) => row.change > 0).length,
    losses: done.filter((row) => row.change < 0).length,
  };
}

// A character's rating rows, oldest first: one page, or two when the first does not reach back to the season's
// start. The header's Today and the graph share the read.
function ratingRows(ctx, character) {
  const key = 'history:' + character;
  if (!ctx.cache.has(key))
    ctx.cache.set(
      key,
      (async () => {
        const start = ctx.table?.startedAt ? Date.parse(ctx.table.startedAt) : null;
        const endpoint = profileEndpoint(ctx.profile.player) + '/rating-history';
        const first = await fetchRanked(ctx.base, endpoint, 'rating-history', { character, limit: 50 });
        let rows = first.rows,
          cursor = first.nextCursor;
        if (cursor && start && rows.length && Date.parse(rows.at(-1).date) >= start) {
          const second = await fetchRanked(ctx.base, endpoint, 'rating-history', { character, limit: 50, cursor });
          rows = rows.concat(second.rows);
          cursor = second.nextCursor;
        }
        return {
          rows: rows.filter((row) => Number.isFinite(row.before) && Number.isFinite(row.after)).reverse(),
          complete: !cursor,
        };
      })(),
    );
  return ctx.cache.get(key);
}

// The character of the header's rank, or the player's most played one, beside the name.
function heroArt(box, ...characters) {
  const character = characters.find((id) => CHARACTERS.includes(id));
  if (!character) return;
  const image = el('img', 'profile-art');
  image.alt = characterName(character);
  image.width = 672;
  image.height = 720;
  image.addEventListener('error', () => image.remove());
  image.src = pictures.render(character);
  box.append(image);
}

function hero(ctx, claimed) {
  const { profile, table, own } = ctx;
  const player = profile.player;
  const rating = profile.rating;
  const games = profile.characters.find((row) => row.character === rating?.character);
  const box = el('header', 'profile');
  const main = el('div', 'identity');
  const title = el('h1', 'rk-hero-name');
  const nameText = el('span', 'rk-hero-text', player.name);
  title.append(nameText);
  if (player.tag) title.append(el('span', 'rk-hero-tag', `#${player.tag}`));
  fitName(box, title, nameText, player.name);
  const last = profile.recentSets?.[0]?.date ?? profile.ratingHistory[0]?.date;
  main.append(title, el('p', '', [seasonLabel(profile), regionName(own.region)].filter(Boolean).join(' · ')));
  box.append(main);
  heroArt(box, rating?.character, player.avatarCharacter);
  if (own.position) {
    const place = link('', '/ranked/', 'standing');
    place.append(el('b', '', `#${fmt(own.position)}`), el('span', '', 'Global'));
    box.append(place);
  }

  const actions = el('div', 'profile-actions');
  const copy = el('button', 'rk-btn');
  copy.type = 'button';
  const copyText = el('span', '', 'Copy link');
  copyText.setAttribute('aria-live', 'polite');
  copy.append(copyText);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      copyText.textContent = 'Link copied';
    } catch {
      copyText.textContent = 'Copy failed';
    }
    setTimeout(() => (copyText.textContent = 'Copy link'), 2000);
  });
  const mine = el('button', 'rk-btn', 'This is me');
  mine.type = 'button';
  mine.setAttribute('aria-pressed', String(isMe(player)));
  mine.addEventListener('click', () => {
    setMe(isMe(player) ? null : player);
    mine.setAttribute('aria-pressed', String(isMe(player)));
    claimed();
  });
  // The player card shows a placed character's badge and MMR, or a character's placement sets while none is placed.
  if (profile.characters.some((row) => isPlaced(row) || isPlacing(row))) {
    const share = el('button', 'rk-btn');
    share.type = 'button';
    const shareText = el('span', '', 'Share');
    share.append(shareText);
    share.setAttribute('aria-haspopup', 'dialog');
    share.addEventListener('click', () =>
      import('/assets/js/ranked-share.mjs?v=727c7348d1').then(
        ({ openShare }) => openShare(ctx, { ratingRows, matchupRows }, share),
        () => {
          shareText.textContent = 'Share failed';
          setTimeout(() => (shareText.textContent = 'Share'), 2000);
        },
      ),
    );
    actions.append(share);
  }
  actions.append(copy, mine);
  const rank = el('div', 'profile-rank');
  const score = el('div', 'profile-score');
  if (placed(rating)) {
    const held = el('b');
    held.append(rankMark(rating.rank, rating.rankId));
    rank.append(held);
    const mmr = el('b', '', `${fmt(rating.mmr)} MMR`);
    if (settling(rating.rd, table)) mmr.append(unsure());
    score.append(mmr);
    // The ranked record belongs to this character. Never divide its wins by the account's games.
    const sets = own.wins != null && own.losses != null;
    if (sets || games) {
      const result = el('span');
      const show = ({ wins, losses }, unit) => {
        result.textContent = `${record(wins, losses)} ${unit}`;
        if (wins + losses >= FEW_GAMES) result.append(` · ${pct(wins, losses)} wins`);
      };
      const usual = () => show(sets ? own : games, sets ? 'sets' : 'games');
      // A space keeps the line's place until the season's own record is here.
      result.textContent = '\u00a0';
      season(ctx).then((list) => {
        const found = list && byCharacter(list).get(rating.character);
        if (found) show(found, 'sets');
        else usual();
      });
      score.append(result);
    }
  } else if (rating) rank.append(placingLine(rating, 'rk-hero-placing'));
  else rank.append(el('b', '', 'Unranked'));
  if (rating?.character) rank.append(el('span', '', characterName(rating.character)));
  box.append(rank, score, actions);
  if (last) actions.append(el('span', '', `Last set ${lower(ago(last))}`));
  if (placed(rating)) {
    // Today is local. The server's UTC fields can refer to a different day.
    const showToday = (today) => {
      if (today && (today.wins || today.losses))
        actions.append(el('span', '', `Today ${record(today.wins, today.losses)} · ${signed(today.change)} MMR`));
    };
    const today = todayFrom(profile.ratingHistory, rating.character, !profile.ratingHistoryCursor);
    if (today) showToday(today);
    else ratingRows(ctx, rating.character).then(
      (data) => showToday(todayFrom(data.rows, rating.character, data.complete)),
      () => {},
    );
  }
  return box;
}

// A long name steps down in size until it fits on one line with its tag, so it never breaks inside a word. The
// tag steps down with it, on the page's type scale. Where none fits, the tag takes the next line and the name the
// largest size at which it fits a line of its own; a name too long even for that, at the smallest size, wraps at
// its natural breaks (player-name.mjs), so it is never cut short. The break points go in only then: a browser
// breaks at a <wbr> even in a line that may not wrap, which would split a name that fits.
function fitName(box, title, text, name) {
  let width = 0;
  const tag = title.querySelector('.rk-hero-tag');
  const fit = () => {
    title.style.fontSize = '';
    title.classList.remove('is-wrapped', 'is-broken');
    text.textContent = name;
    const start = parseFloat(getComputedStyle(title).fontSize);
    const sizes = [start, 34, 28, 24, 20].filter((value) => value <= start);
    const size = (value) => {
      title.style.fontSize = `${value}px`;
      if (tag) tag.style.fontSize = value >= 34 ? '' : value >= 24 ? 'var(--fs-3)' : 'var(--fs-2)';
    };
    const room = () =>
      text.scrollWidth + (tag ? tag.offsetWidth + parseFloat(getComputedStyle(title).columnGap || 0) : 0) <=
      title.clientWidth;
    for (const value of sizes) {
      size(value);
      if (room()) return;
    }
    title.classList.add('is-wrapped');
    for (const value of sizes) {
      size(value);
      if (text.scrollWidth <= title.clientWidth) return;
    }
    title.classList.add('is-broken');
    text.replaceChildren();
    nameInto(text, name);
    fitNames([text]);
  };
  new ResizeObserver(() => {
    if (Math.abs(box.clientWidth - width) < 2) return;
    width = box.clientWidth;
    fit();
  }).observe(box);
  // Measured in a fallback face the name is wider: fit it again once the display face is in.
  document.fonts?.ready.then(fit);
  document.fonts?.addEventListener('loadingdone', fit);
}

// The season's sets, read once for the page; null when they cannot be read, and the service's record stands in.
function season(ctx) {
  if (!ctx.cache.has('season'))
    ctx.cache.set(
      'season',
      ctx.hasSets ? seasonSets(ctx.base, ctx.profile.player, ctx.table?.startedAt).catch(() => null) : Promise.resolve(null),
    );
  return ctx.cache.get('season');
}

function placingLine(row, className) {
  const line = el('div', className);
  const done = int(row.placementSets),
    total = int(row.placementTotal);
  if (done != null && total) {
    line.append(lamps(done, total), `Placing ${done}/${total} · ${total - done} to go`);
  } else line.append('Placing');
  return line;
}

// ---- Overview ------------------------------------------------------------------------------------------------

function overview(ctx, view) {
  const { profile } = ctx;
  if (!profile.characters.length && !profile.recentMatches.length && !profile.recentSets?.length) {
    view.append(empty('No ranked games yet.', '', link('Leaderboard', '/ranked/')));
    return;
  }
  const lead = el('div', 'profile-columns');
  const roster = el('section');
  const latest = el('section');
  lead.append(roster, latest);
  // How they play, for a player whose playstyle is counted: its place is kept while the file loads.
  const style = el('div', ctx.playstyle === null ? '' : 'ps-strip-place');
  view.append(style, lead);
  ctx.playstyleLoaded
    .then(async () => {
      if (!ctx.playstyle || ctx.playstyle instanceof Error) return null;
      const { playstyleStrip } = await import('/assets/js/ranked-playstyle-summary.mjs?v=a14c86c8b3');
      return playstyleStrip(ctx.playstyle, `${ctx.path}/playstyle`);
    })
    .catch(() => null)
    .then((strip) => {
      style.className = '';
      if (strip) style.append(strip);
    });
  roster.append(characterTable(ctx));
  season(ctx).then((sets) => roster.replaceChildren(characterTable(ctx, sets)));
  if (ctx.hasSets) {
    const sets = profile.recentSets.slice(0, 10);
    const all = link('All sets', `${ctx.path}/sets`);
    all.dataset.inPage = '';
    const n = sets.length;
    latest.append(section(n ? `Last ${n} ${n === 1 ? 'set' : 'sets'}` : 'Recent sets', '', all));
    if (n) {
      const wins = sets.filter((set) => set.players[0].won).length;
      const form = el('div', 'recent-form');
      form.append(el('b', '', record(wins, n - wins)));
      form.setAttribute('role', 'group');
      form.setAttribute('aria-label', `${wins} set wins, ${n - wins} losses, oldest first`);
      for (const set of [...sets].reverse()) {
        const [mine, other] = set.players;
        const path = setPath(mine.player, set.id);
        const result = el(path ? 'a' : 'span', mine.won ? 'rk-win' : 'rk-loss', mine.won ? 'W' : 'L');
        if (path) result.href = path;
        result.title = `${shortDate(set.date)} · ${mine.won ? 'Win' : 'Loss'} ${setScore(set)} vs ${other.player.name}`;
        result.setAttribute('aria-label', result.title);
        form.append(result);
      }
      latest.append(form, ...lastSets(ctx, sets));
    } else latest.append(empty('No rated sets yet.'));
  } else {
    latest.append(section('Recent games'), recentGames(profile.recentMatches.slice(0, 10)));
  }
  if (profile.characters.some(placed)) view.append(ratingGraph(ctx));
  const left = el('div', 'season'),
    right = el('div', 'rivals');
  left.append(section('Matchups', 'Sets this season'));
  right.append(section('Head to head', 'All games W–L'));
  const muBox = el('section', 'rk-panel');
  const hhBox = el('section', 'rk-panel');
  muBox.append(loading('Loading matchups'));
  hhBox.append(loading('Loading opponents'));
  left.append(muBox);
  right.append(hhBox);
  lead.append(right);
  view.append(left);
  season(ctx).then(async (sets) => {
    const every = link('Every matchup', `${ctx.path}/matchups`, 'rk-link rk-more-link');
    every.dataset.inPage = '';
    if (sets) return muBox.replaceChildren(sets.length ? seasonMatchups(ctx, sets) : empty('No matchups yet.'), every);
    // Without the sets there are only games to count.
    left.querySelector('.sec-note').textContent = 'Games';
    const { table, update } = matchupTable({ player: true, caption: 'Games by opposing character' });
    update(byOpponent(await matchupRows(ctx)).slice(0, TOP_MATCHUPS));
    muBox.replaceChildren(table, every);
  }).catch(() => muBox.replaceChildren(empty('Matchups are unavailable right now.')));
  opponents(ctx).then(
    (rows) => hhBox.replaceChildren(...rivalList(ctx, rows.slice(0, 5), true)),
    () => hhBox.replaceChildren(empty('Head to head is unavailable right now.')),
  );
  view.append(footNote(ctx));
}

// Games, while the stats service sends no sets: one row per game with its rounds, grouped by day. The portrait
// is the opponent's character, beside their name. A set's MMR change sits on its latest game only, since every
// game of the set carries the same one.
function recentGames(games) {
  const box = el('section', 'rk-panel rk-tab-panel rk-games');
  box.setAttribute('aria-label', 'Recent games');
  if (!games.length) {
    box.append(empty('No rated games yet.'));
    return box;
  }
  let lastDay = null,
    lastSet = null;
  for (const game of games) {
    const day = dayLabel(game.date);
    if (day !== lastDay) box.append(el('p', 'rk-day', day));
    lastDay = day;
    const href = playerPath(game.opponent);
    const row = el(href ? 'a' : 'div', 'rk-mini');
    if (href) row.href = href;
    const word = { win: 'Win', loss: 'Loss', draw: 'Draw' }[game.result];
    const res = el('span');
    const tone = game.result === 'win' ? 'rk-win' : game.result === 'loss' ? 'rk-loss' : '';
    res.append(el('span', `rk-res ${tone}`, word));
    if (game.score?.player != null && game.score?.opponent != null)
      res.append(' ', el('span', 'rk-sc', `${game.score.player}–${game.score.opponent}`));
    const who = el('span');
    if (game.opponent) who.append(el('b', '', game.opponent.name), ' ');
    who.append(el('span', 'rk-faint', characterName(game.opponentCharacter)));
    const change = game.ratingChange;
    const set = change ? `${game.opponent?.tag}:${change.before}:${change.after}` : null;
    const delta = el('b');
    if (change && set !== lastSet && Number.isFinite(change.change)) {
      delta.textContent = signed(change.change);
      delta.className = change.change > 0 ? 'rk-win' : change.change < 0 ? 'rk-loss' : '';
    }
    lastSet = set;
    row.append(
      res,
      face(game.opponentCharacter, 24, { label: characterName(game.opponentCharacter) }),
      who,
      el('span'),
      delta,
      el('span', 'rk-faint', clock(game.date)),
    );
    box.append(row);
  }
  return box;
}

function footNote(ctx) {
  const { profile, table } = ctx;
  const anyRd = profile.characters.some((row) => int(row.rd) != null);
  return el(
    'p',
    'rk-foot',
    [
      `${seasonLabel(profile)}${table?.startedAt ? `, from ${shortDate(table.startedAt)}` : ''}.`,
      `Updated ${ago(profile.updatedAt)}.`,
      anyRd ? '? = provisional rating.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}

// ---- Rating graph ----

function ratingGraph(ctx) {
  const { profile, table } = ctx;
  const panel = el('section', 'rk-graph rk-panel');
  panel.setAttribute('aria-label', 'Rating');
  const head = el('div', 'rk-graph-head');
  head.append(el('h2', 'rk-h', 'Rating'));
  panel.append(head);
  const chars = profile.characters.filter(placed);
  if (!chars.length) {
    const first = table?.placementSets ?? 5;
    panel.append(el('div', 'rk-graph-empty', `Shown after placement (${first} sets).`));
    return panel;
  }
  let character = placed(profile.rating) ? profile.rating.character : chars[0].character;
  const start = table?.startedAt ? Date.parse(table.startedAt) : null;
  let range = start ? 'season' : 'last';
  const label = seasonLabel(profile);

  const chips = chars.map((row) => {
    const chip = el('button', 'rk-chip');
    chip.type = 'button';
    chip.append(face(row.character, 24), el('span', 'rk-cn', characterName(row.character)));
    chip.setAttribute('aria-label', characterName(row.character));
    chip.addEventListener('click', () => {
      character = row.character;
      range = start ? 'season' : 'last';
      load();
    });
    chip.dataset.character = row.character;
    return chip;
  });
  head.append(...chips);
  const seg = el('span', 'rk-seg');
  const segButtons = [
    ['season', label],
    ['last', 'Last 50 sets'],
  ].map(([id, text]) => {
    const button = el('button', '', text);
    button.type = 'button';
    button.dataset.range = id;
    button.addEventListener('click', () => {
      range = id;
      load();
    });
    seg.append(button);
    return button;
  });
  if (start) head.append(seg);
  const readout = el('div', 'rk-readout');
  readout.setAttribute('aria-live', 'polite');
  const holder = el('div');
  const sum = el('p', 'rk-graph-sum');
  panel.append(readout, holder, sum);

  let drawn = null;
  async function load() {
    drawn = null;
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.character === character));
    holder.replaceChildren(loading('Loading the rating'));
    readout.replaceChildren();
    sum.replaceChildren();
    const wanted = character;
    let data;
    try {
      data = await ratingRows(ctx, character);
    } catch {
      if (wanted === character)
        holder.replaceChildren(el('div', 'rk-graph-empty', 'The rating is unavailable right now.'));
      return;
    }
    if (wanted !== character) return;
    let points = range === 'season' ? data.rows.filter((row) => Date.parse(row.date) >= start) : data.rows.slice(-50);
    if (range === 'season' && !points.length) {
      range = 'last';
      points = data.rows.slice(-50);
    }
    for (const button of segButtons) button.setAttribute('aria-pressed', String(button.dataset.range === range));
    if (!points.length) {
      holder.replaceChildren(el('div', 'rk-graph-empty', 'No rated sets with this character yet.'));
      return;
    }
    drawn = { points, all: data.rows, complete: data.complete };
    paint();
  }

  function paint() {
    if (!drawn) return;
    const { points, all, complete } = drawn;
    const width = Math.max(260, Math.round(holder.clientWidth || panel.clientWidth - 44 || 900));
    const phone = width < 560;
    const W = width,
      H = phone ? 205 : 240,
      L = phone ? 4 : 8,
      R = phone ? 80 : 104,
      T = 24,
      B = 30,
      fs = 13,
      r = phone ? 2.8 : 3.6;
    const n = points.length;
    const values = [points[0].before, ...points.map((row) => row.after)];
    // The rating now, where weeks without a set have lowered it since the last one.
    const rated = profile.characters.find((row) => row.character === character);
    const idle = (Date.now() - Date.parse(points.at(-1).date)) / 86_400_000 > 13;
    const lost = idle && Number.isFinite(rated?.mmr) ? Math.round(rated.mmr - values.at(-1)) : 0;
    const now = lost < 0 ? rated.mmr : null;
    const span = n + (now == null ? 0 : Math.max(1, n * 0.12));
    const known = values.concat(points.map((row) => row.before), now ?? []);
    let lo = Math.min(...known),
      hi = Math.max(...known);
    const pad = Math.max(16, (hi - lo) * 0.14);
    lo -= pad;
    hi += pad;
    const x = (i) => L + (n ? i / span : 0) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const parts = [];
    const text = (px, py, value, anchor = 'start', fill = '#8A9C9C') =>
      parts.push(
        `<text x="${px.toFixed(1)}" y="${py.toFixed(1)}" fill="${fill}" font-size="${fs}" text-anchor="${anchor}">${value}</text>`,
      );
    const lines = table?.ranks.slice(1, 33).filter((row) => row.from != null && row.from >= lo && row.from <= hi) ?? [];
    if (table) {
      const index = isRankId(rated?.rankId) ? Number(rated.rankId.slice(5)) : null;
      const here = index != null ? table.ranks[index] : null,
        next = index != null ? table.ranks[index + 1] : null;
      if (here?.from != null) {
        const top = y(Math.min(hi, next?.from ?? hi)),
          bottom = y(Math.max(lo, here.from));
        if (bottom > top)
          parts.push(
            `<rect x="${L}" width="${W - L - R}" y="${top.toFixed(1)}" height="${(bottom - top).toFixed(1)}" fill="rgba(233,238,237,0.045)"/>`,
          );
      }
      const named = [];
      const order = [...lines].sort(
        (a, b) => (b.rankId === rated?.rankId) - (a.rankId === rated?.rankId) || b.from - a.from,
      );
      for (const row of order)
        if (named.length < 3 && named.every((other) => Math.abs(y(other.from) - y(row.from)) >= fs * 2.2))
          named.push(row);
      for (const row of lines) {
        const isNamed = named.includes(row);
        parts.push(
          `<line x1="${L}" x2="${W - R}" y1="${y(row.from).toFixed(1)}" y2="${y(row.from).toFixed(1)}" stroke="rgba(233,238,237,${isNamed ? 0.14 : 0.05})"/>`,
        );
        if (isNamed) text(W - R + 14, y(row.from) + fs * 0.35, escapeText(row.rank));
      }
    } else {
      const step = hi - lo < 120 ? 20 : hi - lo < 300 ? 50 : 100;
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
        parts.push(
          `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="rgba(233,238,237,0.08)"/>`,
        );
        text(W - R + 14, y(v) + fs * 0.35, fmt(v));
      }
    }
    // The placing sets, shaded up to the set that placed the character.
    const placedAt = points.findIndex((row) => row.rankBefore == null && row.rankAfter != null);
    if (placedAt >= 0) {
      parts.push(
        `<rect x="${L}" width="${(x(placedAt + 1) - L).toFixed(1)}" y="${T}" height="${H - T - B}" fill="rgba(233,238,237,0.035)"/>`,
      );
      text(L + 6, T + fs + 2, 'Placing');
    }
    // One stretch of line per run of sets that follow on from each other: a set that starts away from where the one
    // before it ended (the rating moved between them) starts a new one.
    const runs = [];
    for (let i = 1; i <= n; i++) {
      const row = points[i - 1];
      if (i === 1 || Math.abs(row.before - points[i - 2].after) >= 0.5) runs.push([[i - 1, row.before]]);
      runs.at(-1).push([i, row.after]);
    }
    const spot = ([i, v]) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    for (const run of runs)
      parts.push(
        `<path d="M${run.map(spot).join(' L')} L${x(run.at(-1)[0]).toFixed(1)} ${H - B} L${x(run[0][0]).toFixed(1)} ${H - B} Z" fill="rgba(233,238,237,0.04)"/>`,
      );
    const path = runs.map((run) => `M${run.map(spot).join(' L')}`).join(' ');
    parts.push(`<path d="${path}" fill="none" stroke="#AEBDBD" stroke-width="1.6" stroke-linejoin="round"/>`);
    for (let i = 1; i <= n; i++) {
      const won = wonSet(ctx, points[i - 1]);
      const cx = x(i).toFixed(1),
        cy = y(values[i]).toFixed(1);
      parts.push(
        won === true
          ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#3CC47E"/>`
          : won === false
            ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#140608" stroke="#FF9470" stroke-width="1.6"/>`
            : `<circle cx="${cx}" cy="${cy}" r="${r - 0.8}" fill="#AEBDBD"/>`,
      );
    }
    let peak = 1;
    for (let i = 2; i <= n; i++) if (values[i] >= values[peak]) peak = i;
    const px = x(peak),
      py = y(values[peak]);
    parts.push(`<path d="M${px.toFixed(1)} ${(py - 15).toFixed(1)} l5 5 l-5 5 l-5 -5 Z" fill="#E9EEED"/>`);
    const left = px - L > 96;
    text(
      left ? px - 9 : px + 9,
      py - 14 < T ? py + 24 : py - 14,
      `Peak ${fmt(values[peak])}`,
      left ? 'end' : 'start',
      '#E9EEED',
    );
    parts.push(
      `<circle cx="${x(n).toFixed(1)}" cy="${y(values[n]).toFixed(1)}" r="${r + 4}" fill="none" stroke="#E9EEED" stroke-width="1.5"/>`,
    );
    if (now != null) {
      parts.push(
        `<path d="M${x(n).toFixed(1)} ${y(values[n]).toFixed(1)} L${x(span).toFixed(1)} ${y(now).toFixed(1)}" fill="none" stroke="#AEBDBD" stroke-width="1.6" stroke-dasharray="4 4"/>`,
        `<circle cx="${x(span).toFixed(1)}" cy="${y(now).toFixed(1)}" r="${r}" fill="#E9EEED"/>`,
      );
      text(x(span) - 9, y(now) + 5, `Now ${fmt(now)}`, 'end', '#E9EEED');
    }
    // Day marks along the bottom: where each day's sets begin, the last one "Today" when it is.
    const marks = [];
    for (let i = 1; i <= n; i++)
      if (i === 1 || !sameDay(points[i - 1].date, points[i - 2].date)) marks.push(i === 1 ? 0 : i - 1);
    let kept = [];
    for (const i of marks) {
      if (kept.length && x(i) - x(kept.at(-1)) < 72) {
        if (i === marks.at(-1) && kept.length > 1) kept.pop();
        else continue;
      }
      kept.push(i);
    }
    if (phone) kept = kept.length > 1 ? [kept[0], kept.at(-1)] : kept;
    for (const [at, i] of kept.entries()) {
      const date = points[Math.min(n - 1, i)].date;
      const label = sameDay(date, Date.now()) ? 'Today' : shortDate(date);
      text(x(i), H - 8, label, at === 0 && i === 0 ? 'start' : i === n ? 'end' : x(i) > W - R - 30 ? 'end' : 'middle');
    }
    parts.push(
      `<line class="rk-cursor" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="rgba(233,238,237,0.45)" stroke-dasharray="3 3" visibility="hidden"/>`,
    );

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'rk-chart');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute(
      'aria-label',
      `${characterName(character)} rating, ${n} sets. Use the arrow keys to read each set.`,
    );
    svg.innerHTML = parts.join('');
    const card = el('div', 'rk-pointcard');
    card.hidden = true;
    holder.replaceChildren(svg, card);
    const cursor = svg.querySelector('.rk-cursor');

    let at = n;
    const show = (i) => {
      at = Math.max(1, Math.min(n, i));
      const row = points[at - 1];
      const set = ctx.setsByDate.get(row.date);
      const won = wonSet(ctx, row);
      const bits = [];
      if (won != null)
        bits.push(
          el(
            'span',
            `rk-res ${won ? 'rk-win' : 'rk-loss'}`,
            `${won ? 'Win' : 'Loss'}${set ? ' ' + setScore(set) : ''}`,
          ),
        );
      if (set)
        bits.push(el('span', '', `vs ${set.players[1].player.name} (${characterName(set.players[1].character)})`));
      const number = complete ? all.indexOf(row) + 1 : null;
      const state = row.rankAfter == null ? 'placing' : row.rankBefore == null ? 'placed' : '';
      bits.push(
        el(
          'span',
          'rk-faint',
          [
            number
              ? `Set ${number}${state ? ', ' + state : ''}`
              : state
                ? state.charAt(0).toUpperCase() + state.slice(1)
                : '',
            `${shortDate(row.date)}, ${clock(row.date)}`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      bits.push(
        el('span', `rk-delta ${row.change > 0 ? 'rk-win' : row.change < 0 ? 'rk-loss' : ''}`, signed(row.change)),
      );
      bits.push(el('span', 'rk-faint', `${fmt(row.before)} → ${fmt(row.after)}`));
      readout.replaceChildren(...bits);
      cursor.setAttribute('x1', x(at));
      cursor.setAttribute('x2', x(at));
      cursor.setAttribute('visibility', 'visible');
    };
    // The card over a point: the set it was, against whom, the score and what it did to the rating; a click opens the
    // set. It is placed above the point, below it near the top, and kept inside the chart.
    const pointSet = (row) => {
      if (row.set) return row.set;
      const set = ctx.setsByDate.get(row.date);
      return set
        ? {
            id: set.id,
            won: set.players[0].won,
            games: set.games,
            score: { player: set.players[0].score, opponent: set.players[1].score },
            opponent: { player: set.players[1].player, character: set.players[1].character },
          }
        : null;
    };
    const pointHref = (row) => {
      const set = pointSet(row);
      return set?.id ? setPath(profile.player, set.id) : null;
    };
    let cardAt = 0;
    const showCard = () => {
      // The pointer moving over the same point keeps the card as drawn, its portrait already loaded.
      if (cardAt === at && !card.hidden) return;
      cardAt = at;
      const row = points[at - 1];
      const set = pointSet(row);
      const won = wonSet(ctx, row);
      const head = el('div', 'rk-pc-head');
      if (won != null) {
        const score =
          set && Number.isSafeInteger(set.score?.player) && Number.isSafeInteger(set.score?.opponent)
            ? ` ${set.score.player}–${set.score.opponent}`
            : '';
        head.append(el('span', `rk-res ${won ? 'rk-win' : 'rk-loss'}`, `${won ? 'Win' : 'Loss'}${score}`));
      }
      head.append(
        el('span', `rk-delta ${row.change > 0 ? 'rk-win' : row.change < 0 ? 'rk-loss' : ''}`, signed(row.change)),
      );
      const parts = [head];
      if (set?.opponent?.player) {
        const who = el('div', 'rk-pc-who');
        const name = el('span', 'rk-pc-name', set.opponent.player.name);
        if (set.opponent.player.tag) name.append(el('span', 'rk-faint', ` #${set.opponent.player.tag}`));
        const words = el('span', 'rk-pc-words');
        words.append(name, el('span', 'rk-faint', characterName(set.opponent.character) || ''));
        const portrait = face(set.opponent.character, 40);
        // Drawn on demand under the pointer: a lazy image would wait for a scroll that never comes.
        if (portrait instanceof HTMLImageElement) portrait.loading = 'eager';
        who.append(portrait, words);
        parts.push(who);
      }
      const number = complete ? all.indexOf(row) + 1 : null;
      parts.push(
        el(
          'div',
          'rk-pc-foot rk-faint',
          [number ? `Set ${number}` : '', `${shortDate(row.date)}, ${clock(row.date)}`, `${fmt(row.before)} → ${fmt(row.after)}`]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      if (pointHref(row)) parts.push(el('div', 'rk-pc-open', 'Click to open the set'));
      card.replaceChildren(...parts);
      card.hidden = false;
      const box = svg.getBoundingClientRect(),
        scale = box.width / W;
      const px = x(at) * scale,
        py = y(values[at]) * scale;
      const width = card.offsetWidth,
        height = card.offsetHeight;
      card.style.left = `${Math.max(0, Math.min(box.width - width, px - width / 2))}px`;
      card.style.top = `${py - height - 14 < 0 ? py + 14 : py - height - 14}px`;
      svg.style.cursor = pointHref(row) ? 'pointer' : '';
    };
    const hideCard = () => {
      card.hidden = true;
      cardAt = 0;
      svg.style.cursor = '';
    };
    const pointAt = (event) => {
      const box = svg.getBoundingClientRect();
      const fx = ((event.clientX - box.left) / box.width) * W;
      return Math.round(((fx - L) / (W - L - R)) * span);
    };
    show(n);
    svg.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      show(pointAt(event));
      showCard();
    });
    svg.addEventListener('mouseleave', () => {
      show(n);
      hideCard();
    });
    // A tap shows the card first; a second tap on the same point opens the set, as a click does with a mouse.
    svg.addEventListener('click', (event) => {
      const i = Math.max(1, Math.min(n, pointAt(event)));
      if (event.pointerType === 'touch' && (card.hidden || i !== at)) {
        show(i);
        showCard();
        return;
      }
      const href = pointHref(points[i - 1]);
      if (href) location.assign(href);
    });
    svg.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const href = pointHref(points[at - 1]);
        if (href) location.assign(href);
        return;
      }
      if (event.key === 'Escape') return hideCard();
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[event.key];
      if (!step) return;
      event.preventDefault();
      show(at + step);
      showCard();
    });
    svg.addEventListener('blur', hideCard);

    // The change adds up the sets themselves, so a move between sets is not counted as one.
    const change = points.reduce(
      (sum, row) => sum + (Number.isFinite(row.change) ? row.change : row.after - row.before),
      0,
    );
    const bits = [];
    const total = el('span');
    if (range === 'season') {
      total.append(el('b', '', signed(change)), ` this ${label}`);
      const count = el('span');
      count.append(el('b', '', fmt(n)), ` ${n === 1 ? 'set' : 'sets'} with ${characterName(character)}`);
      bits.push(total, count);
    } else {
      total.append(
        el('b', '', signed(change)),
        ` over the last ${fmt(n)} ${n === 1 ? 'set' : 'sets'} with ${characterName(character)}`,
      );
      bits.push(total);
    }
    if (now != null) {
      const away = el('span');
      away.append(el('b', '', signed(lost)), ' inactive');
      bits.push(away);
    }
    if (placedAt >= 0 && complete) bits.push(el('span', '', `Placed at set ${all.indexOf(points[placedAt]) + 1}`));
    const flat = points.some((row) => wonSet(ctx, row) == null);
    for (const [cls, word] of [
      ['kw', 'Win'],
      ['kl', 'Loss'],
      ...(flat ? [['kn', 'No change']] : []),
    ]) {
      const key = el('span', 'rk-key');
      key.append(el('i', cls), word);
      bits.push(key);
    }
    sum.replaceChildren(...bits);
  }

  let lastWidth = 0;
  new ResizeObserver(() => {
    const width = Math.round(holder.clientWidth);
    if (drawn && width && Math.abs(width - lastWidth) > 8) {
      lastWidth = width;
      paint();
    }
  }).observe(holder);
  load();
  return panel;
}

const escapeText = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// A Glicko-2 win always raises the rating; with no set to say, a zero change tells nothing either way.
function wonSet(ctx, row) {
  if (typeof row.set?.won === 'boolean') return row.set.won;
  const set = ctx.setsByDate.get(row.date);
  if (set) return set.players[0].won;
  return row.change > 0 ? true : row.change < 0 ? false : null;
}

// ---- Characters ----

// `season` is the season's sets, undefined while they load and null without them.
function characterTable(ctx, season) {
  const { profile, table } = ctx;
  const title = el('h2', 'rk-h', 'Characters');
  const list = el('div', 'roster');
  const records = season && byCharacter(season);
  if (!profile.characters.length) {
    list.append(title, empty('No characters yet.'));
    return list;
  }
  const head = el('div', 'roster-row columns');
  head.append(title);
  for (const label of ['MMR', 'W–L', 'Win']) head.append(el('span', '', label));
  list.append(head);
  const played = (row) => (records ? Number(records.has(row.character)) : 1);
  for (const row of [...profile.characters].sort((a, b) => played(b) - played(a))) {
    const setRec = records ? (records.get(row.character) ?? recordOf([])) : setRecord(row, ctx.own.board);
    const { wins, losses } = setRec ?? row;
    // Some responses give the number of sets without the set record. Label W–L by its own unit.
    const sets = setRec ? setRec.sets : int(row.ratedSets);
    const count = setRec ? sets ?? wins + losses : row.games;
    const games = fmt(count) + (setRec ? ' set' : ' game') + (count === 1 ? '' : 's');
    const pending = season === undefined && ctx.hasSets;
    const rank = placed(row) ? row.rank : Number.isFinite(row.mmr) ? 'Placing' : 'Unranked';
    const name = el('span', 'with-face');
    const words = el('span');
    words.append(el('b', '', characterName(row.character)), el('small', '', pending ? rank : `${rank} · ${games}`));
    name.append(face(row.character, 40), words);
    const mmr = el('b', '', placed(row) ? fmt(row.mmr) : '–');
    if (placed(row) && settling(row.rd, table)) mmr.append(unsure());
    const rate = setRec ? pct(wins, losses) : row.winRate == null ? '–' : Math.round(row.winRate * 100) + '%';
    const details = el('details', 'roster-item');
    const summary = el('summary', 'roster-row');
    summary.append(
      name,
      mmr,
      el('span', '', pending ? '' : wins + losses ? record(wins, losses) : '–'),
      el('span', '', pending ? '' : wins + losses < FEW_GAMES ? '–' : rate),
    );
    const more = el('div', 'roster-more');
    if (placed(row)) {
      const next = nextBadge(table, row.rankId, row.mmr);
      if (int(row.rd) != null) more.append(el('span', '', `MMR ± ${fmt(row.rd)}`));
      if (int(row.peakMmr) != null) more.append(el('span', '', `Peak ${fmt(row.peakMmr)}`));
      if (next) more.append(el('span', '', `${fmt(next.need)} to ${next.name}`));
    } else if (Number.isFinite(row.mmr)) more.append(placingLine(row, 'rk-hero-placing'));
    else more.append(el('span', '', 'No rated set yet'));
    if (wins + losses && wins + losses < FEW_GAMES)
      more.append(el('span', '', `Small sample · ${rate} on ${record(wins, losses)} ${setRec ? 'sets' : 'games'}`));
    if (setRec?.expected != null && setRec.sets)
      more.append(el('span', '', `Expected ${setRec.expected.toFixed(1)} wins, won ${fmt(setRec.wins)}`));
    if (setRec) {
      const [won, lost] = records ? [setRec.gameWins, setRec.gameLosses] : [row.wins, row.losses];
      more.append(el('span', '', `Games ${record(won, lost)}`));
    }
    else if (sets != null) more.append(el('span', '', `Rated sets ${fmt(sets)}`));
    if (playstyleAddress(profile)) {
      const style = link('Playstyle', `${ctx.path}/playstyle?character=${row.character}`);
      style.dataset.inPage = '';
      more.append(style);
    }
    details.append(summary, more);
    list.append(details);
  }
  return list;
}

// ---- Sets ----

// The latest sets. Opening one marks every set against the same player and adds them up, with the rating kept apart for
// each of the player's own characters.
function lastSets(ctx, sets) {
  const rows = sets.map((set) => ({ set, key: rivalKey(set), nodes: setRow(ctx, set) }));
  const sum = el('p', 'rival-sum');
  sum.setAttribute('role', 'status');
  let open = null;
  const show = (next) => {
    open = next;
    for (const each of rows) {
      const [button, detail] = each.nodes;
      button.setAttribute('aria-expanded', String(each === open));
      button.classList.toggle('is-rival', each.key === open?.key);
      detail.hidden = each !== open;
    }
    sum.replaceChildren();
    if (!open) return;
    const met = rows.filter((each) => each.key === open.key).map((each) => each.set);
    const { wins, losses, gameWins, gameLosses } = recordOf(met);
    const rating = ratingBy(met).map(({ character, change }) => `${characterName(character)} ${signed(change)} MMR`);
    const { player } = open.set.players[1];
    const href = vsPath(ctx, player);
    const name = href ? link(player.name, href) : el('b', '', player.name);
    if (href) name.dataset.inPage = '';
    sum.append(name, ` · ${record(wins, losses)} · Games ${record(gameWins, gameLosses)} · ${rating.join(' · ')}`);
  };
  for (const each of rows) each.nodes[0].addEventListener('click', () => show(each === open ? null : each));
  return [sum, ...rows.flatMap((each) => each.nodes)];
}

// One set from the player's side: result and score, their character, the opponent, the games, the MMR change.
// It opens to show the rounds, both players before and after, and a link to the set page.
function setRow(ctx, set) {
  const [mine, other] = set.players;
  const won = mine.won;
  const row = el('button', 'result-row');
  row.type = 'button';
  row.setAttribute('aria-expanded', 'false');
  const res = el('span', 'rk-s-res');
  res.append(
    el('span', `rk-res ${won ? 'rk-win' : 'rk-loss'}`, won ? 'Win' : 'Loss'),
    el('span', 'rk-sc', setScore(set)),
  );
  const opp = el('span', 'rk-s-opp with-face');
  const names = el('span', 'rk-n');
  names.append(el('b', '', other.player.name));
  if (other.player.tag) names.append(' ', el('span', 'rk-faint', `#${other.player.tag}`));
  names.append(el('span', 'rk-sub', `${characterName(mine.character)} vs ${characterName(other.character)}`));
  opp.append(face(other.character, 40), names);
  const games = el('span', 'rk-s-games');
  games.append(gameLetters(set));
  const delta = el('span', 'rk-s-delta');
  const change = mine.ratingChange?.change;
  delta.append(
    el('b', change > 0 ? 'rk-win' : change < 0 ? 'rk-loss' : '', change == null ? '' : signed(change)),
    el('span', '', ago(set.date)),
  );
  const more = el('span', 'rk-s-more');
  more.innerHTML = CHEVRON;
  row.append(opp, res, delta, more);

  const detail = el('div', 'rk-set-detail');
  detail.hidden = true;
  const fact = (label, value, after = '') => {
    const item = el('span', '', label ? label + ' ' : '');
    item.append(el('b', '', value));
    if (after) item.append(after);
    detail.append(item);
  };
  const roundText = rounds(set);
  if (games.textContent) detail.append(games);
  if (roundText) fact('Rounds', roundText);
  for (const side of [mine, other])
    if (side.ratingChange)
      fact(
        side.player.name,
        `${fmt(side.ratingChange.before)} → ${fmt(side.ratingChange.after)}`,
        side === other ? ` (${signed(side.ratingChange.change)})` : '',
      );
  if (set.outcome === 'quit') detail.append(el('span', '', 'Forfeit'));
  detail.append(el('span', 'rk-faint', `${dayLabel(set.date)}, ${clock(set.date)}`));
  const page = setPath(mine.player, set.id);
  if (page) detail.append(link('Set page', page));
  const sheet = matchupSheet(mine, other);
  if (sheet) {
    sheet.dataset.inPage = '';
    detail.append(sheet);
  }
  const them = playerPath(other.player);
  if (them) detail.append(link(`${other.player.name}'s page`, them));
  return [row, detail];
}

// From a set to how the player plays that matchup, for a player whose playstyle is counted.
function matchupSheet(mine, other) {
  const home = playerPath(mine.player);
  if (!home || !playstyleAddress({ player: mine.player })) return null;
  return link(`How ${mine.player.name} plays ${characterName(mine.character)} vs ${characterName(other.character)}`, `${home}/playstyle?character=${mine.character}&opponent=${other.character}`);
}

// A compact set line keeps both characters beside the score, even with the art off.
function miniRow(set, label) {
  const [mine, other] = set.players;
  const href = setPath(mine.player, set.id);
  const row = el(href ? 'a' : 'div', 'set-line');
  if (href) row.href = href;
  const who = el('span');
  who.append(el('b', '', label || other.player.name),
    el('small', '', `${characterName(mine.character)} vs ${characterName(other.character)}`));
  const res = el('span');
  res.append(el('b', mine.won ? 'rk-win' : 'rk-loss', mine.won ? 'Win' : 'Loss'), ' ', setScore(set));
  const change = mine.ratingChange?.change;
  const when = el('span');
  if (Number.isFinite(change))
    when.append(el('b', change > 0 ? 'rk-win' : change < 0 ? 'rk-loss' : '', signed(change)));
  when.append(el('small', '', clock(set.date)));
  row.append(who, res, gameLetters(set), when);
  return row;
}

function characterFilter(ids, change) {
  const filter = select('Character', [['', 'All characters'], ...characterOptions(ids)], '', change);
  filter.className = 'sheet-select';
  return filter;
}

function setsTab(ctx, view) {
  const { profile, base } = ctx;
  const panel = el('section', 'player-list');
  const filters = el('div', 'list-tools');
  filters.append(el('h2', 'rk-h', 'Ranked sets'));
  const list = el('div');
  const more = el('button', 'rk-btn', 'Older sets');
  more.type = 'button';
  more.hidden = true;
  more.classList.add('rk-more-link');
  panel.append(filters, list, more);
  view.append(panel);
  const ids = profile.characters.filter((row) => Number.isFinite(row.mmr)).map((row) => row.character);
  let character = '', cursor = null, lastDay = null, generation = 0;
  if (ids.length > 1) filters.append(characterFilter(ids, (id) => {
    character = id;
    load(false);
  }));
  async function load(append) {
    const current = ++generation;
    if (!append) {
      list.replaceChildren(loading('Loading sets'));
      lastDay = null;
    }
    more.disabled = true;
    try {
      const data = await fetchRanked(base, profileEndpoint(profile.player) + '/sets', 'sets', {
        character,
        limit: 20,
        cursor: append ? cursor : null,
      });
      if (current !== generation) return;
      if (!append) list.replaceChildren();
      for (const set of data.rows) {
        ctx.setsByDate.set(set.date, set);
        const day = dayLabel(set.date);
        if (day !== lastDay) list.append(el('p', 'rk-day', day));
        lastDay = day;
        list.append(miniRow(set));
      }
      if (!list.childElementCount) list.append(empty('No rated sets here yet.'));
      cursor = data.nextCursor;
      more.hidden = !cursor;
    } catch (error) {
      if (current !== generation) return;
      if (append && error.status === 400) return load(false);
      list.replaceChildren(empty('Sets are unavailable right now.'));
      more.hidden = true;
    } finally {
      if (current === generation) more.disabled = false;
    }
  }
  more.addEventListener('click', () => load(true));
  load(false);
}

// ---- Matchups ----

function matchupRows(ctx) {
  if (!ctx.cache.has('matchups'))
    ctx.cache.set(
      'matchups',
      fetchRanked(ctx.base, profileEndpoint(ctx.profile.player) + '/matchups', 'player-matchups').then(
        (data) => data.rows,
      ),
    );
  return ctx.cache.get('matchups');
}
function byOpponent(rows, character) {
  const total = new Map();
  for (const row of rows) {
    if (character && row.character !== character) continue;
    const item = total.get(row.opponentCharacter) ?? { character: row.opponentCharacter, games: 0, wins: 0, losses: 0 };
    item.games += row.games;
    item.wins += row.wins;
    item.losses += row.losses;
    total.set(row.opponentCharacter, item);
  }
  return [...total.values()].map((row) => ({ ...row, opponentCharacter: row.character, winRate: winShare(row) })).sort(
    (a, b) => b.games - a.games || characterName(a.character).localeCompare(characterName(b.character)),
  );
}
const winShare = (row) => (row.wins + row.losses ? row.wins / (row.wins + row.losses) : null);

// The season's sets against each character: who played it, the record and the wins to expect from the ratings.
const TOP_MATCHUPS = 8;
function seasonMatchups(ctx, sets) {
  const table = el('table', 'matchup-table season-matchups');
  table.setAttribute('aria-label', 'Sets by opposing character');
  const head = table.createTHead().insertRow();
  for (const title of ['Opponent', 'W–L', 'Expected wins']) {
    const cell = el('th', '', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of byMatchup(sets)) {
    const line = body.insertRow();
    const who = el('th', '', characterName(row.character));
    who.scope = 'row';
    const { player, sets: times } = row.rival;
    const href = vsPath(ctx, player);
    const rival = href ? link(player.name, href, '') : el('span', '', player.name);
    if (href) rival.dataset.inPage = '';
    const small = el('small');
    if (row.players === 1) small.append('Only ', rival);
    else small.append(`${row.players} players · `, rival, ` ${fmt(times)} of ${fmt(row.sets)}`);
    who.append(small);
    const expected = row.expected === null ? '–' : row.expected.toFixed(1);
    const won = el('td', '', record(row.wins, row.losses));
    won.dataset.sort = row.wins - row.losses;
    line.append(who, won, el('td', '', expected));
  }
  return sortable(table, { top: TOP_MATCHUPS });
}

function matchupsTab(ctx, view) {
  const panel = el('section', 'player-list');
  panel.append(loading('Loading matchups'));
  view.append(panel);
  matchupRows(ctx).then(
    (rows) => {
      if (!rows.length) return panel.replaceChildren(empty('No matchups yet.'));
      const ids = [...new Set(rows.map((row) => row.character))];
      const tools = el('div', 'list-tools');
      tools.append(el('h2', 'rk-h', 'Matchups'));
      const { table, update } = matchupTable({ player: true, caption: 'Games by opposing character' });
      if (ids.length > 1) tools.append(characterFilter(ids, (id) => update(byOpponent(rows, id))));
      panel.replaceChildren(tools, table);
      update(byOpponent(rows));
    },
    () => panel.replaceChildren(empty('Matchups are unavailable right now.')),
  );
}

// ---- Playstyle ----

async function playstyleView(ctx, view) {
  const panel = el('section', 'rk-panel rk-tab-panel');
  view.append(panel);
  const unavailable = () => panel.replaceChildren(empty('Playstyle is unavailable right now.'));
  if (ctx.playstyle instanceof Error) return unavailable();
  panel.append(loading('Loading playstyle'));
  if (!ctx.playstyle) return;
  try {
    const { playstyleTab } = await import('/assets/js/ranked-playstyle.mjs?v=25f122d4a1');
    // The ranked games against each character, and the player most of them were against, from the season's sets.
    const record = async (character) => {
      const [rows, sets] = await Promise.all([matchupRows(ctx), season(ctx)]);
      const met = new Map();
      for (const set of sets ?? []) {
        const [mine, other] = set.players;
        if (mine.character !== character) continue;
        const rivals = met.get(other.character) ?? met.set(other.character, new Map()).get(other.character);
        const rival = rivals.get(rivalKey(set)) ?? { name: other.player.name, games: 0 };
        rival.games += (mine.score ?? 0) + (other.score ?? 0);
        rivals.set(rivalKey(set), rival);
      }
      const most = (id) => [...(met.get(id)?.values() ?? [])].sort((a, b) => b.games - a.games)[0] ?? null;
      return byOpponent(rows, character).map((row) => ({ ...row, rival: most(row.character) }));
    };
    const standing = (character) => {
      const own = ctx.profile.characters.find((each) => each.character === character);
      return own && placed(own) ? `${own.rank}, ${fmt(own.mmr)} MMR` : '';
    };
    if (panel.isConnected) playstyleTab(ctx.playstyle, view, ctx.cache, record, standing, () => isMe(ctx.profile.player));
  } catch {
    unavailable();
  }
}

// ---- Head to head ----

function opponents(ctx) {
  if (!ctx.cache.has('h2h'))
    ctx.cache.set(
      'h2h',
      fetchRanked(ctx.base, profileEndpoint(ctx.profile.player) + '/head-to-head', 'head-to-head').then((data) =>
        [...data.rows].sort((a, b) => b.games - a.games || b.lastPlayedAt.localeCompare(a.lastPlayedAt)),
      ),
    );
  return ctx.cache.get('h2h');
}
const vsPath = (ctx, player) => {
  const path = playerPath(player);
  return path ? `${ctx.path}/vs/${path.slice('/player/'.length)}` : null;
};

function rivalList(ctx, rows, teaser) {
  if (!rows.length) return [empty('No opponents yet.')];
  const out = rows.map((row) => {
    const href = vsPath(ctx, row.opponent);
    const line = el(href ? 'a' : 'div', 'rk-rival');
    if (href) {
      line.href = href;
      line.dataset.inPage = '';
    }
    const names = el('div');
    names.append(nameInto(el('b'), row.opponent.name));
    if (row.opponent.tag) names.append(' ', el('span', 'rk-faint', `#${row.opponent.tag}`));
    names.append(el('div', 'rk-faint', `Last met ${lower(ago(row.lastPlayedAt))}`));
    line.append(names, el('span', 'rk-sc', record(row.wins, row.losses)));
    return line;
  });
  if (teaser) {
    out.unshift(el('p', 'summary-unit', 'Most played'));
    const every = link('Every opponent', `${ctx.path}/vs`, 'rk-link rk-more-link');
    every.dataset.inPage = '';
    out.push(every);
  }
  return out;
}

function headToHeadTab(ctx, view) {
  const { profile, base } = ctx;
  const panel = el('section', 'rk-panel rk-tab-panel');
  const pick = el('div', 'rk-h2h-pick');
  const form = searchForm('Find an opponent', { big: false });
  playerSearch(form, {
    base,
    slash: false,
    onPick: (path) => ctx.go(`${ctx.path}/vs/${path.slice('/player/'.length)}`),
  });
  pick.append(el('h2', 'rk-h', 'Head to head'), form);
  const body = el('div');
  panel.classList.add('player-list');
  panel.append(pick, body);
  view.append(panel);
  const opponent = ctx.route.opponent;
  if (!opponent) {
    body.append(loading('Loading opponents'));
    opponents(ctx).then(
      (rows) => body.replaceChildren(el('p', 'summary-unit', 'Most played · Games W–L'), ...rivalList(ctx, rows, false)),
      () => body.replaceChildren(empty('Head to head is unavailable right now.')),
    );
    return;
  }
  form.querySelector('input').value = `${opponent.name}#${opponent.tag}`;
  body.append(loading(`Loading ${opponent.name}`));
  const query = `${opponent.name}#${opponent.tag}`;
  const endpoint = profileEndpoint(profile.player);
  Promise.all([
    fetchRanked(base, endpoint + '/head-to-head', 'head-to-head', { opponent: query }),
    ctx.hasSets
      ? fetchRanked(base, endpoint + '/sets', 'sets', { opponent: query, limit: 50 }).catch(() => null)
      : null,
  ]).then(
    ([games, sets]) => {
      const matches = (player) => player.tag === opponent.tag && player.name.toLowerCase() === opponent.name.toLowerCase();
      const row = games.rows.find((item) => matches(item.opponent));
      if (!row) return body.replaceChildren(empty(`No rated games against ${opponent.name} yet.`));
      const setRows = sets?.rows.filter((set) => matches(set.players[1].player)) ?? [];
      for (const set of setRows) ctx.setsByDate.set(set.date, set);
      const setWins = setRows.filter((set) => set.players[0].won).length;
      const setLosses = setRows.length - setWins;
      const vs = el('div', 'rk-h2h-vs');
      const side = (player, character, right) => {
        const box = el('div', 'rk-side' + (right ? ' rk-r' : ''));
        const names = el('div');
        const href = playerPath(player);
        names.append(
          href && right ? link(player.name, href, '') : el('b', '', player.name),
          el('div', 'rk-faint', characterName(character)),
        );
        box.append(names);
        return box;
      };
      const mainCharacter = setRows[0]?.players[0].character ?? profile.player.avatarCharacter;
      const theirCharacter = setRows[0]?.players[1].character ?? row.opponent.avatarCharacter;
      const useSets = setRows.length > 0 && setRows.length === sets.rows.length && !sets.nextCursor;
      const score = el('div', 'rk-h2h-score');
      score.append(
        el('span', 'rk-cap', useSets ? 'Sets' : 'Games'),
        el('div', 'rk-big', useSets ? record(setWins, setLosses) : record(row.wins, row.losses)),
      );
      vs.append(side(profile.player, mainCharacter, false), score, side(row.opponent, theirCharacter, true));
      const facts = el('div', 'rk-h2h-facts');
      const fact = (label, value) => {
        const item = el('span', '', label + ' ');
        item.append(el('b', '', value));
        facts.append(item);
      };
      if (useSets) fact('Games', record(row.wins, row.losses));
      fact('Last met', lower(ago(row.lastPlayedAt)));
      body.replaceChildren(vs, facts);
      for (const set of setRows)
        body.append(miniRow(set, sameDay(set.date, Date.now()) ? 'Today' : shortDate(set.date)));
    },
    (error) =>
      body.replaceChildren(
        empty(error.status === 404 ? `No player called ${query}.` : 'Head to head is unavailable right now.'),
      ),
  );
}

// ---- Set page ----

function setPage(ctx) {
  const { root, base, route } = ctx;
  root.replaceChildren(loading('Loading the set'));
  fetchRanked(base, `sets/${route.setId}`, 'set').then(
    (data) => {
      const set = data.set;
      const first = set.players.findIndex(
        (side) =>
          side.player.tag === route.player.tag && side.player.name.toLowerCase() === route.player.name.toLowerCase(),
      );
      const sides = first === 1 ? [set.players[1], set.players[0]] : set.players;
      const flipped = first === 1;
      const head = el('header', 'page-hero');
      const line = el('p', 'eyebrow');
      line.append(
        el('span', 'rk-pill', seasonLabel(data)),
        el('span', '', `${dayLabel(set.date)}, ${clock(set.date)}${set.outcome === 'quit' ? ' · Forfeit' : ''}`),
      );
      head.append(line, el('h1', 'hero-title', 'Set'));
      const panel = el('section', 'rk-setpage rk-panel');
      const vs = el('div', 'rk-setpage-vs');
      const side = (s, right) => {
        const box = el('div', 'rk-setpage-side' + (right ? ' rk-r' : ''));
        const href = playerPath(s.player);
        // A long name wraps at its natural breaks, so it stays in its own column, clear of the score.
        const name = nameInto(href ? link('', href, '') : el('b'), s.player.name);
        box.append(
          face(s.character, 80, { label: characterName(s.character) }),
          name,
          el('span', 'rk-sub', characterName(s.character)),
        );
        const image = plate(s.ratingChange?.rankAfter);
        if (image) {
          image.classList.add('rk-plate');
          box.append(image);
        }
        if (s.ratingChange) {
          const change = el('span', 'rk-sub', `${fmt(s.ratingChange.before)} → ${fmt(s.ratingChange.after)} `);
          change.append(
            el(
              'b',
              s.ratingChange.change > 0 ? 'rk-win' : s.ratingChange.change < 0 ? 'rk-loss' : '',
              signed(s.ratingChange.change),
            ),
          );
          box.append(change);
        }
        return box;
      };
      const score = sides.every((s) => s.score != null) ? `${sides[0].score}–${sides[1].score}` : '–';
      vs.append(side(sides[0], false), el('div', 'rk-big', score), side(sides[1], true));
      panel.append(vs);
      new ResizeObserver(() => fitNames(vs.querySelectorAll('.pbd-name'))).observe(vs);
      if (set.gameList?.length) {
        const list = el('div', 'rk-setpage-games');
        for (const game of set.gameList) {
          const row = el('div', 'rk-game');
          const winner = game.winner === null ? null : flipped ? 1 - game.winner : game.winner;
          const letter = el('span', 'rk-wl');
          letter.append(
            el('i', winner === null ? 'd' : winner === 0 ? 'w' : 'l', winner === null ? '–' : winner === 0 ? 'W' : 'L'),
          );
          const detail = el('span');
          const roundPair = game.rounds ? (flipped ? [game.rounds[1], game.rounds[0]] : game.rounds) : null;
          detail.append(winner === null ? 'Drawn, replayed' : `${sides[winner].player.name} won`);
          if (roundPair) detail.append(' · Rounds ', el('b', '', roundPair.join('–')));
          row.append(el('span', '', `Game ${game.number ?? ''}`), letter, detail);
          list.append(row);
        }
        panel.append(list);
      }
      const back = el('p', 'rk-foot');
      const home = playerPath(sides[0].player);
      const sheet = matchupSheet(...sides);
      if (sheet) back.append(sheet, ' · ');
      if (home) back.append(link(`${sides[0].player.name}'s page`, home), ' · ');
      back.append(link('The board', '/ranked/'));
      root.replaceChildren(head, panel, back);
    },
    (error) => {
      const box = el('section', 'rk-panel rk-tab-panel');
      box.append(
        el('h1', 'rk-missing', error.status === 404 ? 'No set at this address.' : 'This set is unavailable right now.'),
      );
      const text = el('p', 'rk-missing-note');
      const home = playerPath(route.player);
      if (home) text.append(link(`${route.player.name}'s page`, home));
      box.append(text);
      root.replaceChildren(box);
    },
  );
}
