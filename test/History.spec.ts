import {continueWatching, resumeTarget, ResumeTitle} from '../src/api/history';
import type {LibraryRecord, Meta} from '../src/api/stremio';
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({}),
);
const record: LibraryRecord = {
  _id: 'series1',
  name: 'Show',
  type: 'series',
  _mtime: '2025-01-01',
  state: {timeOffset: 0, lastWatched: '2025-01-01'},
};
const episodes: Meta = {
  ...record,
  id: record._id,
  videos: [
    {id: 'e1', title: 'Seen', released: '2024-12-31'},
    {id: 'e2', title: 'New', released: '2025-01-02'},
    {id: 'e3', title: 'Later', released: '2099-01-01'},
  ],
};
it('includes unwatched releases once, even without a resume offset', () => {
  expect(continueWatching([record], [], [episodes, episodes])).toEqual([
    expect.objectContaining({videoId: 'e2', newEpisodes: 1, offset: 0}),
  ]);
});
it('prefers the latest local resume and clears finished titles', () => {
  const local: ResumeTitle = {
    id: record._id,
    name: record.name,
    type: record.type,
    videoId: 'e2',
    duration: 800,
    offset: 18,
    modified: Date.parse('2025-01-03'),
  };
  expect(continueWatching([record], [local], [episodes])).toEqual([local]);
  expect(
    continueWatching([record], [{...local, offset: 0}], [episodes]),
  ).toEqual([]);
});

it('orders progress by playback time even when a later metadata edit changes the cloud record', () => {
  const remote = {
    ...record,
    _mtime: '2025-01-04',
    state: {
      video_id: 'e1',
      timeOffset: 10000,
      duration: 36000,
      lastWatched: '2025-01-01',
    },
  };
  const local: ResumeTitle = {
    id: record._id,
    type: 'series',
    name: 'Show',
    videoId: 'e2',
    offset: 24,
    duration: 36,
    modified: Date.parse('2025-01-03'),
  };
  expect(continueWatching([remote], [local])[0]).toEqual(local);
  expect(
    continueWatching(
      [{...remote, state: {...remote.state, lastWatched: '2025-01-05'}}],
      [local],
    )[0],
  ).toMatchObject({videoId: 'e1', offset: 10});
});

it('accepts only valid local resume links with movie or series identifiers', () => {
  expect(
    resumeTarget('stremiovega://resume?id=custom%3A1&type=series'),
  ).toEqual({type: 'series', id: 'custom:1'});
  for (const uri of [
    'https://example.org/?id=one&type=movie',
    'stremiovega://resume?id=%zz&type=movie',
    'stremiovega://resume?id=one&id=two&type=movie',
    'stremiovega://resume?id=one&type=other',
  ])
    expect(resumeTarget(uri)).toBeUndefined();
});
