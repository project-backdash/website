// <!-- check-allow: ranked -->
import { CHARACTERS } from '/assets/js/ranked-data.mjs?v=8db1fad070';
import { REGIONS } from '/assets/js/ranked-filters.mjs?v=bfe18dce39';
import { el, select, characterOptions, table, number, count, percent, note } from '/assets/js/ranked-ui.mjs?v=b4c7b0e02a';
import { summaryFacts, metricBars } from '/assets/js/ranked-metrics.mjs?v=43685097eb';
import { plate, tiered } from '/assets/js/ranked-kit.mjs?v=2ec4faab75';

export function populationView(app) {
  let character = app.params.get('character') || '',
    region = app.params.get('region') || '',
    population = app.params.get('population') === 'characters' ? 'characters' : 'highest';
  const load = () =>
    app.load('rank-distribution', { character, region, population }, (data) => {
      if (!data.total) return app.content.append(note('No players for these filters.'));
      const largest = data.rows.reduce((a, b) => (a.players >= b.players ? a : b));
      app.content.append(
        summaryFacts([
          [data.unit === 'players' ? 'Players' : 'Characters', number(data.total)],
          [
            'Most common rank',
            tiered(el('span', '', largest.rank ?? 'Unranked'), largest.rankId),
            percent(largest.share),
          ],
        ]),
      );
      app.content.append(
        metricBars(
          'Rank distribution',
          data.rows
            .filter((row) => row.players > 0)
            .map((row) => ({
              name: row.rank ?? 'Unranked',
              rankId: row.rankId,
              image: plate(row.rankId),
              value: row.players,
              label: percent(row.share),
              detail: count(row.players, 'player'),
            })),
        ),
      );
      const allRanks = el('details', 'ranked-rating-decisions');
      allRanks.append(el('summary', 'plus-toggle', 'All ranks'));
      allRanks.append(
        table(
          'Current rank distribution',
          ['Rank', 'Count', 'Share'],
          data.rows.map((row) => [row.rank ?? 'Unranked', number(row.players), percent(row.share)]),
          { numeric: [1, 2], given: [0] },
        ),
      );
      app.content.append(allRanks);
      const quantiles = data.rows.filter((row) => row.mmr);
      const ranges = el('details', 'ranked-rating-decisions');
      ranges.append(el('summary', 'plus-toggle', 'MMR by rank'));
      ranges.append(
        table(
          'MMR by rank',
          ['Rank', 'Min', '10%', '25%', 'Median', '75%', '90%', 'Max'],
          quantiles.map((row) => [
            row.rank ?? 'Unranked',
            ...['min', 'p10', 'p25', 'p50', 'p75', 'p90', 'max'].map((key) => number(row.mmr[key])),
          ]),
          { numeric: [1, 2, 3, 4, 5, 6, 7], wide: true, given: [0] },
        ),
      );
      app.content.append(ranges);
    });
  app.filters.append(
    select('Character', [['', 'All characters'], ...characterOptions(CHARACTERS)], character, (value) => {
      character = value;
      app.setParam('character', value);
      load();
    }),
    select('Region', REGIONS, region, (value) => {
      region = value;
      app.setParam('region', value);
      load();
    }),
    select(
      'Count',
      [
        ['highest', 'Best character per player'],
        ['characters', 'All characters'],
      ],
      population,
      (value) => {
        population = value;
        app.setParam('population', value);
        load();
      },
    ),
  );
  load();
}
