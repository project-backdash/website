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
    '--user-data-dir=' + profile, '--dump-dom', '--virtual-time-budget=5000',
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
    playerPage(main, parsePlayerRoute(path), location.origin);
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
  await ready('.rk-ps-moves');
  const rows = [...main.querySelectorAll('.rk-ps-moves tbody tr')];
  const electric = rows.find((r) => r.cells[0].innerText.includes('EWGF'));
  const regular = rows.find((r) => /\bWGF\b/.test(r.cells[0].innerText));
  assert(regular && electric && regular !== electric, 'EWGF and WGF must be separate');
  await choose('Situation', 'combo');
  const combos = json.characters.find((c) => c.character === 'devil_jin').moves.filter((m) => m.combo);
  const caption = find('.rk-ps-moves').closest('section').querySelector('.sec-note');
  assert(caption.textContent === combos.length + ' different moves', 'Move count must reflect the situation');
  await choose('Situation', 'all');
  for (const key of ['10', '8', '5', '1', '0', '-1', '-5', '-8', '-10']) {
    await choose('Frame range', key);
    assert(main.querySelectorAll('.frame-row').length === 1, 'Frame group ' + key);
  }
  await choose('Opponent', 'bryan_fury');
  assert(find('.style-answer').innerText.includes('Bryan Fury'), 'Opponent scope');
  const count = find('.frame-top:is(summary) > :last-child').textContent.split(' ')[0].trim();
  assert(find('.frame-list').closest('section').querySelector('.sec-note').innerText.startsWith(count + ' '),
    'Frame total must reflect the selected range');
  await choose('Character', 'kazuya_mishima');
  assert(find('.style-answer').innerText.includes('Small sample'), 'Few counted games');
  await choose('Character', 'mokujin');
  assert(!find('.rk-ps-moves') && /0 of 14 games counted/.test(main.innerText), 'No counted games');
  find('.counted-list button').click();
  assert(find('.rk-ps-moves'), 'Return to a counted character');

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
  const roster = await ready('.roster');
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
