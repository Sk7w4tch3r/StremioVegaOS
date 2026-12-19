import {nextEpisodeStream} from '../src/api/stremio';

it('keeps the same release for the next episode, then the same name', () => {
  const source = (name: string, bingeGroup?: string, providerUrl = 'one') => ({
    providerUrl,
    url: 'https://x.example/' + name + bingeGroup,
    name,
    behaviorHints: {bingeGroup},
  });
  const previous = source('HD', 'one|1080p|GROUP');
  const other = source('HD', 'one|1080p|OTHER');
  const same = source('Renamed', 'one|1080p|GROUP');
  const elsewhere = source('HD', 'one|1080p|GROUP', 'two');
  expect(nextEpisodeStream(previous, [elsewhere, other, same])).toBe(same);
  expect(nextEpisodeStream(previous, [source('4K', 'x'), other])).toBe(other);
  expect(nextEpisodeStream(source('HD'), [source('4K'), other])).toBe(other);
});
