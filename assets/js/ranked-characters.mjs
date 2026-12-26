// <!-- check-allow: ranked -->
import { characterName, RANK_BANDS, CHARACTERS, fetchRanked } from '/assets/js/ranked-data.mjs?v=23c01b05c7';
import { el, number, count, percent, note, select, characterOptions, section, utcDay } from '/assets/js/ranked-ui.mjs?v=545347aa81';
import { plate } from '/assets/js/ranked-kit.mjs?v=8e54eff214';
import { FEW_GAMES, matchupTable } from '/assets/js/matchup-table.mjs?v=080edfcad5';
import { gameFilters, gameQuery } from '/assets/js/ranked-filters.mjs?v=18a2386a5b';
import { metricBars } from '/assets/js/ranked-metrics.mjs?v=3a06c69d08';
import { characterPopulation } from '/assets/js/ranked-character-population.mjs?v=f2d67f4e01';

export function charactersView(app) {
  let band = app.band(),
    character = CHARACTERS.includes(app.params.get('character')) ? app.params.get('character') : '',
    query = gameQuery(app.params),
    sort = app.params.get('sort') || (app.params.get('view') === 'win-rate' ? 'winRate' : 'games'),
    data;
  const choices = [['games', 'Most played'], ['pickRate', 'Pick rate'], ['winRate', 'Win rate'], ['name', 'Name']];
  if (!choices.some(([key]) => key === sort)) sort = 'games';
  const sortBy = select('Sort by', choices, sort, (value) => {
    sort = value;
    app.setParam('sort', sort);
    render();
  });
  const render = () => {
    if (!data) return;
    app.content.replaceChildren();
    const rows = [...(data.rows || [data])]
      .filter((row) => !character || row.character === character)
      .sort((a, b) =>
        sort === 'name'
          ? characterName(a.character).localeCompare(characterName(b.character))
          : (b[sort] ?? -1) - (a[sort] ?? -1) || a.character.localeCompare(b.character),
      );
    if (!rows.length || (character && !data.games))
      return app.content.append(note('No Ranked games for these filters yet.'));
    const characterLink = (id) => {
      const link = el('a', '', characterName(id));
      const search = new URLSearchParams({ ...query, character: id });
      if (band !== 'all') search.set('rankBand', band);
      link.href = '/stats/characters/?' + search;
      return link;
    };
    if (!character) {
      const summary = el('p', 'stats-total');
      if (Number.isSafeInteger(data.totalPicks)) summary.append(el('b', '', count(data.totalPicks, 'pick')), ' · ');
      summary.append(count(rows.length, 'character'));
      app.content.append(summary);
      const list = rates('Character records', rows, (row) => characterLink(row.character), sort);
      app.content.append(list);
      const { node: distribution, body: distributionBody } = section('Rank distribution');
      distributionBody.classList.add('analytics-panel', 'analytics-distribution');
      const output = el('div', 'analytics-distribution-output', 'Loading…');
      distributionBody.append(output);
      app.content.append(distribution);
      fetchRanked(app.base, 'rank-distribution', 'rank-distribution', { region: query.region, population: 'highest' })
        .then((rankData) => {
          if (!distribution.isConnected) return;
          output.replaceChildren();
          if (!rankData.total) return output.append(note('No rank data for this region yet.'));
          output.append(note(`${count(rankData.total, 'player')} · current rating, best character`), metricBars('Rank distribution', rankData.rows.filter((row) => row.players > 0).map((row) => ({ name: row.rank ?? 'Unranked', rankId: row.rankId, image: plate(row.rankId), value: row.players, label: percent(row.share), detail: count(row.players, 'player') }))));
          const link = el('a', '', 'All ranks');
          link.href = '/stats/ranks/' + (query.region ? '?' + new URLSearchParams({ region: query.region }) : '');
          output.append(link);
        })
        .catch(() => { if (distribution.isConnected) output.textContent = 'Rank data is unavailable right now.'; });
    }
    if (character) {
      app.title.textContent = characterName(character);
      const facts = el('div', 'character-record');
      const result = el('b', '', percent(data.winRate));
      facts.append(result, el('span', '', 'wins · ' + gameRecord(data) + ' · ' + count(data.games, 'game')));
      if (data.games < FEW_GAMES) facts.append(el('span', 'few-note', 'Small sample'));
      const sample = el('p', 'stats-total', [
        percent(data.pickRate) + ' pick rate', count(data.players, 'player'),
        count(data.mains, 'main') + (data.mainShare == null ? '' : ' (' + percent(data.mainShare) + ')'),
        data.medianRank && 'Median rank ' + data.medianRank,
      ].filter(Boolean).join(' · '));
      app.content.append(facts, sample);
      if (data.matchups.length) {
        // The Matchups page, filtered to this character, is a click away from the section's head.
        const head = el('div', 'sec-head');
        const all = el('a', 'more-link', 'All matchups');
        const search = new URLSearchParams({ character, ...query });
        if (band !== 'all') search.set('rankBand', band);
        all.href = '/stats/matchups/?' + search;
        head.append(el('h2', 'label-tab', 'Matchups'), all);
        const { table, update } = matchupTable({ href: (id) => characterLink(id).href });
        update(data.matchups);
        app.content.append(head, table);
      }
      if (data.daily.length) {
        const days = el('details', 'daily');
        days.append(el('summary', '', 'Daily records (UTC)'),
          rates('Daily records (UTC)', [...data.daily].reverse(), (day) => utcDay(day.date)));
        app.content.append(days);
      }
      characterPopulation(app, character, query.region);
    }
  };
  const load = () => {
    data = null;
    sortBy.hidden = Boolean(character);
    app.title.textContent = character ? characterName(character) : 'Characters';
    app.load(
      character ? 'characters/' + encodeURIComponent(character) : 'characters',
      { rankBand: band, ...query },
      (answer) => {
        data = answer;
        render();
      },
      character ? 'character-detail' : 'characters',
    );
  };
  app.filters.append(
    select('Rank band', RANK_BANDS, band, (value) => {
      band = value;
      app.setParam('rankBand', value);
      load();
    }),
    select('Character', [['', 'All characters'], ...characterOptions(CHARACTERS)], character, (value) => {
      character = value;
      app.setParam('character', value);
      load();
    }),
    sortBy,
  );
  app.filters.append(
    gameFilters(app, (values) => {
      query = values;
      load();
    }, { regionContainer: app.filters, onRegionChange: (value) => {
      if (value) query.region = value; else delete query.region;
      app.setParam('region', value);
      load();
    } }),
  );
  load();
}

// Keep the exact record with the win rate. A draw is a game but not a decision.
function gameRecord(row) {
  return number(row.wins) + 'W ' + number(row.losses) + 'L' + (row.draws ? ' ' + number(row.draws) + 'D' : '');
}

function rates(title, rows, label, sort) {
  const list = el('table', 'rate-list');
  list.setAttribute('aria-label', title);
  const head = list.createTHead().insertRow();
  for (const [id, text] of [['name', sort ? 'Character' : 'Date'], ['games', 'Games'], ['pickRate', 'Pick'], ['winRate', 'Win']]) {
    const th = el('th', '', text);
    th.scope = 'col';
    if (id === sort) th.setAttribute('aria-sort', id === 'name' ? 'ascending' : 'descending');
    head.append(th);
  }
  const body = list.createTBody();
  const key = sort === 'winRate' ? 'winRate' : 'pickRate';
  const max = Math.max(...rows.map((row) => row[key] ?? 0));
  for (const row of rows) {
    const line = body.insertRow();
    const name = el('th');
    name.scope = 'row';
    name.append(label(row), el('small', '', gameRecord(row)));
    if (max && row[key] && !(key === 'winRate' && row.games < FEW_GAMES)) {
      const bar = el('i');
      bar.style.width = (100 * row[key] / max) + '%';
      bar.setAttribute('aria-hidden', 'true');
      const track = el('span', 'rate-track');
      track.append(bar);
      name.append(track);
    }
    const win = el('td', '', percent(row.winRate));
    if (row.games && row.games < FEW_GAMES) win.append(el('small', 'few-note', 'Few games'));
    line.append(name, el('td', '', number(row.games)), el('td', '', percent(row.pickRate)), win);
  }
  return list;
}
