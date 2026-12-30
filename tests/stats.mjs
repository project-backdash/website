// Run from the site root with "node tests/stats.mjs". Set CHROME to a Chromium executable if needed.
// The browser reads the checkout and the checked-in playstyle sample only. The other responses are fixtures.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const browser = process.env.CHROME || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'chromium');
const profile = mkdtempSync(join(tmpdir(), 'stats-test-'));
const script = readFileSync('assets/js/ranked-stats.js', 'utf8');
const modulePath = (name) => script.match(new RegExp('/assets/js/' + name + '\\.mjs\\?v=[0-9a-f]{10}'))?.[0];
if (!modulePath('ranked-player') || !modulePath('ranked-data')) throw Error('Missing module version');

const board = readFileSync('ranked/index.html', 'utf8').match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
const page = [
  '<!doctype html><html data-art="off"><meta charset="utf-8">',
  ...['fonts', 'site', 'resurrection', 'pages/ranked', 'noart', 'pages/stats-sheet'].map(
    (file) => '<link rel="stylesheet" href="/assets/css/' + file + '.css">',
  ),
  '<body><main></main><template id="board">' + board + '</template><output>Pending</output><script type="module">',
  'import {playerPage} from "' + modulePath('ranked-player') + '";',
  'import {parsePlayerRoute} from "' + modulePath('ranked-data') + '";',
  'const check = ' + checks.toString() + ';',
  'try { await check(playerPage, parsePlayerRoute); document.querySelector("output").textContent = "PASS"; }',
  'catch (e) { document.querySelector("output").textContent = String(e) + " " + e.stack; }',
  '</script></body></html>',
].join('\n');
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page);
  }
  const file = path.slice(1);
  const match = /^assets\/(?:js|css|fonts|playstyle)\/(?:pages\/)?[\w-]+\.(css|mjs|woff2|json)$/.exec(file);
  if (!match || !existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type', { mjs: 'text/javascript', css: 'text/css', woff2: 'font/woff2', json: 'application/json' }[match[1]]);
  res.end(readFileSync(file));
});
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const child = spawn(browser, [
    '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--disable-extensions',
    '--disable-sync', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--user-data-dir=' + profile, '--dump-dom', '--virtual-time-budget=15000',
    'http://127.0.0.1:' + server.address().port + '/',
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let result = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => result += chunk);
  const [status] = await once(child, 'close');
  const answer = result.match(/<output>([\s\S]*?)<\/output>/)?.[1];
  if (status || answer !== 'PASS') throw Error(answer || 'Chrome did not finish the page');
  console.log('Player page and leaderboard checks passed');
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}

async function checks(playerPage, parsePlayerRoute) {
  const main = document.querySelector('main');
  const find = (selector) => main.querySelector(selector);
  const assert = (value, message) => { if (!value) throw Error(message); };
  // Chrome never paints while it only dumps the page, so a picture would wait for its width forever.
  window.ResizeObserver = class {
    constructor(sized) {
      this.sized = sized;
    }
    observe(node) {
      setTimeout(() => this.sized([{ contentRect: node.getBoundingClientRect() }]));
    }
  };
  const ready = (selector) => new Promise((done) => {
    const observer = new MutationObserver(check);
    function check() {
      if (find(selector)) {
        observer.disconnect();
        done(find(selector));
      }
    }
    observer.observe(main, { childList: true, subtree: true });
    check();
  });
  // Headless Chrome paints no frames on virtual time.
  window.requestAnimationFrame = (paint) => setTimeout(paint, 16);
  const choose = async (field, value) => {
    const input = find('select[aria-label="' + field + '"]');
    input.value = value;
    assert(input.value === value, field + ' missing ' + value);
    const before = main.innerHTML;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    assert(input.isConnected && main.innerHTML === before, field + ' redrew while its list was still open');
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  };
  const sample = await (await fetch('/assets/playstyle/deesam.json')).text();
  const json = JSON.parse(sample);
  const player = { ...json.player, region: 'na' };
  const opponent = { name: 'W'.repeat(40), tag: '4356' };
  const date = '2026-12-01T00:00:00Z';
  Date.now = () => Date.parse(date);
  const meta = { version: 1, mode: 'ranked', season: 'launch-1', updatedAt: date };
  const game = { character: 'devil_jin', games: 2, wins: 1, losses: 1, draws: 0, winRate: .5 };
  const row = { ...game, mmr: 1510, rank: 'Unranked', provisional: true };
  const profile = { player, rating: row, characters: [row, { ...row, character: 'nina_williams' }],
    recentMatches: [], recentSets: [], ratingHistory: [], matchesCursor: null, ratingHistoryCursor: null };
  const response = (fields) => new Response(JSON.stringify({ ...meta, ...fields }));
  const empty = { rows: [], nextCursor: null };
  const gameSet = (id) => {
    const side = (player, character, won) => ({ player, character, won, score: won ? 2 : 0, ratingChange: null });
    return { id: 'aaaaaaaaaaaaaaaa', date, games: 2, replayUrl: null, outcome: 'completed',
      players: [side(player, id, true), side(opponent, 'king', false)] };
  };
  const pending = Promise.withResolvers();
  let failed = false;
  let season = null;
  window.fetch = async (address) => {
    const url = new URL(address, location.href);
    const part = url.pathname.split('/').at(-1);
    if (failed) return new Response('', { status: 503 });
    if (part === 'deesam.json') return new Response(sample);
    if (part === player.tag) return response(profile);
    if (url.searchParams.has('character') && part === 'leaderboard')
      return response({ ...empty, rows: [
        { ...row, player, position: 1, rank: 'Master', rankId: 'rank_20', wins: 3, losses: 2, ratedSets: 5 },
      ] });
    if (url.searchParams.has('character') && part === 'rank-distribution')
      return response({ population: 'highest', unit: 'players', total: 1, rows: [
        { rankId: 'rank_20', rank: 'Master', players: 1, share: 1, mmr: null },
      ] });
    if (part === 'rank-distribution') {
      const rows = [[1, '9th Kyu'], [9, '1st Kyu'], [10, '1st Dan'], [16, '7th Dan'], [17, 'Shihan'], [32, 'Dragon Lord']]
        .map(([index, rank], at) => ({ rankId: 'rank_' + String(index).padStart(2, '0'), rank,
          players: at ? 10 : 50, share: at ? .1 : .5, mmr: null }));
      return response({ population: 'highest', unit: 'players', total: 100, rows });
    }
    if (part === 'leaderboard') return response({ ...empty, rows: [
      { ...row, player, position: 1, rank: 'Master', rankId: 'rank_20', wins: 8, losses: 4, ratedSets: 12 },
    ] });
    if (part === 'matchups') return response({ totalGames: 3, rows: [
      { ...game, opponentCharacter: 'king' },
      { ...game, opponentCharacter: 'lili', games: 1, wins: 0, winRate: 0 },
    ] });
    if (part === 'head-to-head') return response({ totalGames: 2, rows: [{ ...game, opponent, lastPlayedAt: date }] });
    if (part === 'sets' && season) return response({ ...empty, rows: season });
    if (part === 'sets') {
      const c = url.searchParams.get('character');
      if (url.searchParams.has('opponent')) {
        const set = gameSet('devil_jin');
        if (opponent.name === 'Other') set.players[1].player = { name: 'Rival', tag: '4356' };
        return response({ ...empty, rows: [set] });
      }
      if (c === 'devil_jin') return pending.promise;
      if (c) return response({ ...empty, rows: [gameSet(c)] });
    }
    return response(empty);
  };
  function open(route) {
    const path = '/player/' + player.name + '-' + player.tag + route;
    history.replaceState(null, '', path);
    playerPage(main, parsePlayerRoute(location.pathname), location.origin);
  }
  open('/matchups');
  const button = await ready('thead th:nth-child(2) button');
  button.focus();
  button.click();
  assert(document.activeElement === button, 'Sort must retain focus');
  assert(find('tbody tr').cells[1].innerText === '1', 'Ascending games');
  button.click();
  assert(find('tbody tr').cells[1].innerText === '2', 'Descending games');
  assert(find('tbody .few-note, tbody small'), 'Small samples must be labelled');

  find('a[href$="/sets"]').click();
  await ready('.player-list select');
  await choose('Character', 'devil_jin');
  await choose('Character', 'nina_williams');
  const current = await ready('.set-line');
  pending.resolve(response({ ...empty, rows: [gameSet('devil_jin')] }));
  // Run the pending network microtasks before inspecting which character won the race.
  await new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(null);
  });
  assert(current.isConnected && current.innerText.includes('Nina Williams'), 'Stale sets replaced the selected character');

  find('a[href$="/playstyle"]').click();
  await ready('.ps-figures');
  const tab = (name) => [...main.querySelectorAll('.style-tabs button')].find((b) => b.innerText === name);
  assert(main.innerText.includes('Strengths') && !main.innerText.includes('Weaknesses'), 'What to practise is for the player');
  const claim = [...main.querySelectorAll('.rk-btn')].find((b) => b.innerText === 'This is me');
  claim.click();
  await ready('.ps-figures');
  assert(main.innerText.includes('Weaknesses'), 'The player sees what to practise');
  claim.click();
  await ready('.ps-figures');
  tab('Offense').click();
  await ready('.rk-ps-moves');
  find('.rk-ps-moves + .rk-ps-more').click();
  const rows = [...main.querySelectorAll('.rk-ps-moves tbody tr')];
  const electric = rows.find((r) => r.cells[0].innerText.includes('EWGF'));
  const regular = rows.find((r) => /\bWGF\b/.test(r.cells[0].innerText));
  assert(regular && electric && regular !== electric, 'EWGF and WGF must be separate');
  const style = json.characters.find((c) => c.character === 'devil_jin');
  const { readPlaystyle, without, STEPS } = await import('/assets/js/playstyle-data.mjs');
  const checked = readPlaystyle(json).characters.find((c) => c.character === 'devil_jin');
  const bryan = checked.opponents.find((c) => c.character === 'bryan_fury');
  const rest = without(checked, bryan);
  // Against the others is everything less that opponent, never the same games counted twice.
  for (const [at, step] of rest.afterBlocked.entries())
    for (const key of ['chances', 'attack', 'backdash', 'block', 'hit'])
      assert(step[key] === checked.opponents.filter((c) => c !== bryan)
        .reduce((sum, c) => sum + (c.afterBlocked?.[at][key] ?? 0), 0), `Others at ${STEPS[at]}: ${key}`);
  assert(rest.movement.rounds + bryan.movement.rounds === checked.movement.rounds, 'Rounds against the others');
  assert(rest.moves.every((move) => move.all > 0), 'A move never used against the others is not theirs');
  const jab = (from) => from.movesOnBlock.find((move) => move.command === '1,1');
  assert(jab(rest).chances + jab(bryan).chances === jab(checked).chances, 'A blocked move against the others');

  assert(find('select[aria-label="Situation"]').value === 'neutral', 'Neutral first');
  assert(rows[0].cells.length === 5 && /^(h|m|l|sm|!|t)(, (h|m|l|sm|!|t))*$/.test(rows[0].cells[1].innerText) && /^i\d+$/.test(rows[0].cells[2].innerText) && /^[+−]?\d+$/.test(rows[0].cells[3].innerText), 'Level, speed and frames on block');
  await choose('Situation', 'combo');
  const combos = style.moves.filter((m) => m.combo);
  const uses = combos.reduce((sum, move) => sum + move.combo, 0);
  assert(find('.rk-ps-moves thead').innerText.includes(uses.toLocaleString('en-US') + ' moves'), 'Moves in the situation');
  assert(location.search.includes('situation=combo'), 'The address keeps the situation');
  // What follows a blocked move, most frequent first, whatever was chosen.
  const next = () => [...main.querySelectorAll('.ps-to tbody tr')].map((row) => [...row.cells].map((cell) => cell.innerText.trim()));
  for (const key of [...find('select[aria-label="Blocked"]').options].map((option) => option.value).slice(0, 12)) {
    await choose('Blocked', key);
    const times = next().filter(([name]) => !/^\d+ more$/.test(name)).map((cells) => Number(cells[2].replace(',', '')));
    assert(times.length && times.every((n, at) => n > 0 && (!at || n <= times[at - 1])), 'Most frequent first after ' + key);
  }
  await choose('Situation', 'neutral');
  await ready('.ps-move');
  await choose('Blocked', '~f+1~');
  assert(find('.ps-move.is-on'), 'Its move is marked on the frame line');
  assert(find('.ps-choices button[aria-pressed=true]').dataset.key === '~f+1~', 'And in the list');
  await choose('Opponent', 'bryan_fury');
  assert(find('.style-answer').innerText.includes('Bryan Fury'), 'Opponent scope');
  await choose('Blocked', '-1');
  const step = STEPS.indexOf(-1);
  const backdashed = next().find(([name]) => name === 'Backdash');
  const said = (from) => Math.round((100 * from.backdash) / from.chances) + '%';
  assert(backdashed[1] === said(bryan.afterBlocked[step]) && backdashed[2] === said(rest.afterBlocked[step]),
    'Backdashes against the opponent and the others');
  for (const [title, name] of [['Defense', 'breaks'], ['Movement', 'movement']]) {
    tab(title).click();
    if (name === 'breaks') {
      const heads = find('.rk-ps-breaks thead').innerText;
      for (const result of ['Broke', 'Too late', 'Wrong button', 'No press']) assert(heads.includes(result), 'Throw breaks: ' + result);
      const column = find('.ps-choices button[data-key="10"]');
      column.click();
      assert(column.getAttribute('aria-pressed') === 'true' && find('.ps-from').innerText.includes('+10'), 'A frame range opens');
    }
    assert(find('.rk-ps').innerText.includes('vs others'), title + ' compares too');
  }
  const address = location.pathname.replace(/^.*(?=\/playstyle)/, '') + location.search;
  assert(/character=devil_jin.*opponent=bryan_fury.*view=movement/.test(address), 'The address keeps the choice');
  open(address);
  await ready('.rk-ps-movement');
  assert(find('.style-answer').innerText.includes('Devil Jin vs Bryan Fury'), 'The address brings the choice back');
  open('/playstyle?character=nobody&opponent=x&view=y&blocked=3');
  await ready('.ps-figures');
  tab('Offense').click();
  // Two quick changes: the last one stands.
  const picker = find('select[aria-label="Character"]');
  for (const id of ['nina_williams', 'heihachi_mishima']) {
    picker.value = id;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  assert(find('.style-answer').innerText.includes('Heihachi'), 'The last character chosen is the one shown');
  await choose('Character', 'raven');
  assert(find('.style-answer').innerText.includes('Small sample'), 'Few counted games');
  await choose('Opponent', json.characters.find((c) => c.character === 'raven').opponents[0].character);
  assert(find('.rk-ps-moves') && !/NaN|undefined|Infinity/.test(main.innerText), 'One opponent and nobody else');
  await choose('Character', 'mokujin');
  assert(!find('.rk-ps-moves') && /0 of 14 games counted/.test(main.innerText), 'No counted games');
  find('.counted-list button').click();
  assert(find('.rk-ps-moves'), 'Return to a counted character');

  // The Overview counts the season's sets and leaves older ones out.
  const { seasonSets, byCharacter, byMatchup } = await import('/assets/js/ranked-season.mjs');
  const rated = (day, won, name, mine, theirs, change) => {
    const set = gameSet('devil_jin');
    set.date = `2026-11-${day}T00:00:00Z`;
    set.players[0] = { ...set.players[0], won, score: won ? 2 : 1, ratingChange: { before: mine, after: mine + change, change } };
    set.players[1] = { ...set.players[1], won: !won, score: won ? 0 : 2, player: { name, tag: '4356' },
      ratingChange: { before: theirs, after: theirs - change, change: -change } };
    return set;
  };
  season = [rated('09', true, 'Rival', 1500, 1500, 15), rated('08', false, 'Rival', 1500, 1500, -19),
    rated('07', true, 'Other', 1700, 1300, 2), rated('01', true, 'Old', 1500, 1500, 10)];
  const inSeason = await seasonSets(location.origin, player, '2026-11-05T00:00:00Z');
  const total = byCharacter(inSeason).get('devil_jin');
  assert(inSeason.length === 3 && total.wins === 2 && total.losses === 1, 'Only the season counts');
  assert(Math.abs(total.expected - (1 + 1 / 1.1)) < 1e-9, 'Expected wins from the ratings before each set');
  const [king] = byMatchup(inSeason);
  assert(king.players === 2 && king.rival.player.name === 'Rival' && king.rival.sets === 2, 'Who played the matchup');
  profile.recentSets = season.slice(0, 3);
  open('');
  await ready('.result-row');
  const lines = [...main.querySelectorAll('.result-row')];
  lines[1].click();
  assert(lines[0].classList.contains('is-rival') && lines[1].classList.contains('is-rival')
    && !lines[2].classList.contains('is-rival'), 'Every set against that player is marked');
  assert(/1–1 · Games 3–2 · Devil Jin −4 MMR/.test(find('.rival-sum').innerText), 'Their sets add up: ' + find('.rival-sum').innerText);
  lines[1].click();
  assert(!find('.is-rival') && !find('.rival-sum').innerText, 'A second tap clears it');
  profile.recentSets = [];
  season = null;

  const realName = opponent.name;
  opponent.name = 'Rival';
  open('/vs/Rival-4356');
  await ready('.rk-h2h-vs');
  assert(find('.rk-h2h-score').textContent.includes('Sets'), 'A full set history may supply the score');
  opponent.name = 'Other';
  open('/vs/Other-4356');
  await ready('.rk-h2h-vs');
  assert(find('.rk-h2h-score').textContent.includes('Games') && !find('.set-line'), 'Mismatched sets must not count');
  opponent.name = realName;
  open('/vs/Absent-1111');
  await ready('.rk-h2h-vs, .rk-empty');
  assert(!find('.rk-h2h-vs'), 'An unrelated opponent must not supply the score');
  const partial = { ...row, rank: 'Master', rankId: 'rank_20', setWins: 9, ratedSets: 13 };
  profile.rating = partial;
  profile.characters = [partial];
  open('');
  const score = await ready('.profile-score');
  assert(score.innerText.includes('8–4 sets'), 'Use one complete record for both wins and losses');
  assert(find('.roster summary').innerText.includes('12 sets'), 'Set count must come from the same record');
  profile.rating = row;
  Object.assign(player, { name: 'W'.repeat(40), tag: '4321' });
  profile.characters = [row];
  open('/playstyle');
  await ready('.roster');
  assert(find('h1').textContent.includes(player.name), 'Full long name');
  assert(!find('.tabs a[href$="/playstyle"]'), 'No data should not create a tab');
  assert(main.querySelectorAll('.roster-item').length === 1, 'One character');
  profile.rating = { mmr: 1510, rank: 'Unranked', provisional: true };
  open('');
  await ready('.roster, .rk-retry');
  assert(find('.roster'), 'A partial rating needs no leaderboard row');
  profile.characters = [{ ...row, ratedSets: 4, rank: 'Master', rankId: 'rank_20' }];
  open('');
  await ready('.roster summary > :nth-child(3):not(:empty)');
  const roster = find('.roster');
  assert(roster.querySelector('summary').innerText.includes('2 games'), 'Do not label a game record as sets');
  profile.characters = [];
  profile.rating = null;
  open('');
  await ready('.rk-empty');
  assert(main.querySelectorAll('.rk-empty').length === 1, 'Empty profiles get one coherent state');
  profile.characters = [row];
  failed = true;
  open('');
  await ready('.rk-retry');
  failed = false;
  find('.rk-retry').click();
  await ready('.roster');

  // At 100 placed players the leaderboard switches to an interactive chart.
  main.replaceChildren(document.querySelector('#board').content.cloneNode(true));
  find('[data-board]').style.width = '288px';
  await import('/assets/js/ranked-board.mjs');
  const bars = await ready('.rk-bars');
  await document.fonts.ready;
  for (const box of main.querySelectorAll('.rk-groups, .rk-groups > div, .rk-distc .rk-readout'))
    assert(box.scrollWidth <= box.clientWidth + 1, 'Rank labels must fit on narrow phones');
  bars.focus();
  for (const [key, index] of [['End', 32], ['ArrowLeft', 31], ['Home', 1]]) {
    bars.dispatchEvent(new KeyboardEvent('keydown', { key }));
    assert(Number(bars.getAttribute('aria-valuenow')) === index, 'Rank chart ' + key);
  }

  const { characterPopulation } = await import('/assets/js/ranked-character-population.mjs');
  main.replaceChildren();
  characterPopulation({ base: location.origin, content: main }, 'devil_jin');
  await ready('.top-sub.top-c-rate');
  await ready('.ranked-bars');
  assert(find('.top-c-rate .few-note'), 'Flag short set records on character pages');
  assert(main.textContent.includes('1 player · Small sample'), 'Flag small rank populations');
}
