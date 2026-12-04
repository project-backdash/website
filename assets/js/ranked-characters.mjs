// <!-- check-allow: ranked -->
import { characterName, RANK_BANDS, CHARACTERS, fetchRanked } from '/assets/js/ranked-data.mjs?v=dde3981e98';
import { el, table, number, count, percent, note, select, characterOptions, section, utcDay } from '/assets/js/ranked-ui.mjs?v=9fe45fa252';
import { plate, face } from '/assets/js/ranked-kit.mjs?v=248fe6764e';
import { artOn } from '/assets/js/ranked-art.mjs?v=29325dc678';
import { gameFilters, gameQuery } from '/assets/js/ranked-filters.mjs?v=7142526d5c';
import { summaryFacts, metricBars, metricColumns, viewChoices } from '/assets/js/ranked-metrics.mjs?v=d35bdb901b';
import { characterPopulation } from '/assets/js/ranked-character-population.mjs?v=6043520c02';

export function charactersView(app) {
  let band = app.band(),
    character = app.params.get('character') || '',
    query = gameQuery(app.params),
    sort = app.params.get('sort') || 'games',
    data,
    activeView = Math.max(0, ['popularity', 'win-rate', 'table', 'characters'].indexOf(app.params.get('view')));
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
    const popular = rows.reduce((a, b) => (a.games >= b.games ? a : b));
    const rated = rows.filter((row) => row.winRate != null);
    const strongest = rated.length ? rated.reduce((a, b) => (a.winRate >= b.winRate ? a : b)) : null;
    const decided = (data.matchups || []).filter((row) => row.winRate != null).sort((a, b) => b.winRate - a.winRate);
    app.content.append(
      summaryFacts(
        character
          ? [
              ['Games', number(data.games)],
              ['Players', number(data.players)],
              ['Win rate', percent(data.winRate), `${number(data.wins)}W ${number(data.losses)}L`],
              ['Pick rate', percent(data.pickRate)],
              ['Mains', percent(data.mainShare), count(data.mains, 'player')],
              ['Median rank', data.medianRank],
            ]
          : [
              ['Picks', number(data.totalPicks)],
              ['Characters played', number(rows.length)],
              ['Most picked', characterLink(popular.character), percent(popular.pickRate)],
              ['Highest win rate', strongest ? characterLink(strongest.character) : '—', strongest ? `${percent(strongest.winRate)} · ${count(strongest.games, 'game')}` : 'No decided games'],
            ],
      ),
    );
    const statsTable = table(
      character ? characterName(character) : 'Character stats',
      ['Character', 'Games', 'Pick rate', 'Win rate'],
      rows.map((row) => {
        const link = el('a', '', characterName(row.character));
        const search = new URLSearchParams({ ...query, character: row.character });
        if (band !== 'all') search.set('rankBand', band);
        link.href = '/stats/characters/?' + search.toString();
        return [link, number(row.games), percent(row.pickRate), percent(row.winRate)];
      }),
      { numeric: [1, 2, 3] },
    );
    if (!character) {
      const chart = (field) => {
        const title = field === 'pickRate' ? 'Character popularity' : 'Character win rates';
        const chartRows = [...rows]
            .map((row) => ({
              name: characterName(row.character),
              url: characterLink(row.character).href,
              value: row[field],
              label: percent(row[field]),
              detail: count(row.games, 'game'),
            }));
        const panel = el('div', 'analytics-chart-content');
        const mobile = metricBars(title, chartRows);
        mobile.classList.add('analytics-mobile-bars');
        panel.append(metricColumns(title, chartRows), mobile);
        return panel;
      };
      const cards = el('ul', 'analytics-characters');
      for (const row of rows) {
        const item = el('li');
        const link = characterLink(row.character);
        link.className = 'analytics-character';
        const symbol = el('span', 'analytics-character-symbol', characterName(row.character).charAt(0));
        symbol.setAttribute('aria-hidden', 'true');
        const info = el('span', 'analytics-character-info');
        info.append(el('strong', '', characterName(row.character)), el('small', '', count(row.games, 'game')));
        link.replaceChildren(symbol, info, el('span', 'analytics-character-rate', percent(row.winRate)));
        item.append(link);
        cards.append(item);
      }
      const { node: statsBox, body: panel } = section('Character statistics');
      panel.classList.add('analytics-panel');
      panel.append(note('Pick rate is each character’s share of all picks. Win rate excludes draws. Bars are scaled to the largest value.'));
      panel.append(viewChoices([
          ['Popularity', chart('pickRate')],
          ['Win rate', chart('winRate')],
          ['Table', statsTable],
          ['Characters', cards],
        ], { initial: activeView, onChange: (index) => {
          activeView = index;
          app.setParam('view', ['popularity', 'win-rate', 'table', 'characters'][index]);
        } }));
      app.content.append(statsBox);
      const { node: distribution, body: distributionBody } = section('Rank distribution');
      distributionBody.classList.add('analytics-panel', 'analytics-distribution');
      distributionBody.append(note('Current ratings by region. Rank band, build and date filters apply to games above.'));
      const output = el('div', 'analytics-distribution-output', 'Loading…');
      distributionBody.append(output);
      app.content.append(distribution);
      fetchRanked(app.base, 'rank-distribution', 'rank-distribution', { region: query.region, population: 'highest' })
        .then((rankData) => {
          if (!distribution.isConnected) return;
          output.replaceChildren();
          if (!rankData.total) return output.append(note('No rank data for this region yet.'));
          output.append(note(`${count(rankData.total, 'player')} · highest rating per player · bars scaled to the largest rank`), metricBars('Rank distribution', rankData.rows.filter((row) => row.players > 0).map((row) => ({ name: row.rank ?? 'Unranked', rankId: row.rankId, image: plate(row.rankId), value: row.players, label: percent(row.share), detail: count(row.players, 'player') }))));
          const link = el('a', '', 'Explore all ranks');
          link.href = '/stats/ranks/' + (query.region ? '?' + new URLSearchParams({ region: query.region }) : '');
          output.append(link);
        })
        .catch(() => { if (distribution.isConnected) output.textContent = 'Rank data is unavailable right now.'; });
    }
    app.content.append(note('Each side counts as one pick. Win rates exclude draws.'));
    if (character) {
      app.title.textContent = characterName(character);
      // With the art off the page carries the character's chip beside its name, and the matchups each opponent's.
      if (!artOn()) app.title.prepend(face(character, 56, { className: 'char-chip' }));
      const opponent = (id) => {
        if (artOn()) return characterName(id);
        const who = el('span', 'cm-who');
        who.append(face(id, 24), characterName(id));
        return who;
      };
      const back = el('a', '', 'All characters');
      back.href = '/stats/characters/';
      app.content.prepend(back);
      if (data.daily.length)
        app.content.append(
          table(
            'Daily rates (UTC)',
            ['Date', 'Games', 'Pick rate', 'Win rate'],
            data.daily.map((row) => [utcDay(row.date), number(row.games), percent(row.pickRate), percent(row.winRate)]),
            { numeric: [1, 2, 3] },
          ),
        );
      if (data.matchups.length) {
        // The Matchups page, filtered to this character, is a click away from the section's head.
        const head = el('div', 'sec sec-head');
        const all = el('a', 'more-link', 'All matchups');
        const search = new URLSearchParams({ character, ...query });
        if (band !== 'all') search.set('rankBand', band);
        all.href = `/stats/matchups/?${search}`;
        head.append(el('h2', 'label-tab sec-tab', 'Matchups'), all);
        app.content.append(
          head,
          summaryFacts(
            decided.length
              ? [
                  ['Best matchup', characterLink(decided[0].opponentCharacter), percent(decided[0].winRate)],
                  [
                    'Toughest matchup',
                    characterLink(decided.at(-1).opponentCharacter),
                    percent(decided.at(-1).winRate),
                  ],
                ]
              : [],
          ),
          table(
            'Character matchups',
            ['Opponent', 'Games', 'Win rate'],
            data.matchups.map((row) => [opponent(row.opponentCharacter), number(row.games), percent(row.winRate)]),
            { numeric: [1, 2] },
          ),
        );
      }
      app.content.append(
        note('Mains use the most-played character in this selection. Median rank uses current character badges.'),
      );
      app.content.append(note('Player rankings and rank distribution use current ratings.'));
      characterPopulation(app, character, query.region);
    }
  };
  const load = () => {
    data = null;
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
    select(
      'Sort by',
      [
        ['games', 'Most played'],
        ['pickRate', 'Pick rate'],
        ['winRate', 'Win rate'],
        ['name', 'Name'],
      ],
      sort,
      (value) => {
        sort = value;
        app.setParam('sort', value);
        render();
      },
    ),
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
