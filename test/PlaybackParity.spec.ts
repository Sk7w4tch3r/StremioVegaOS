/* global globalThis */
import {embeddedCaptionReader, parseCaptions} from '../src/api/captions';
import {watchedEpisodes} from '../src/api/watched';
import {
  nextEpisodeStream,
  streamSignature,
  preferredResumeSource,
  reportTrakt,
  trailerTarget,
  updateLibraryItem,
} from '../src/api/stremio';

it('reads SRT and WebVTT timestamps, multiline captions and cue settings', () => {
  expect(
    parseCaptions('1\r\n00:00:03,100 --> 00:00:05,000\r\n<i>Hi</i>\r\nthere'),
  ).toEqual([{start: 3.1, end: 5, text: 'Hi\nthere'}]);
  expect(
    parseCaptions(
      'WEBVTT\n\n00:12.000 --> 00:13.000 align:center\nHi &amp; bye',
    ),
  ).toEqual([{start: 12, end: 13, text: 'Hi & bye'}]);
});
it('reads a Stremio core watched bitmap and round-trips an edited episode', () => {
  const videos = Array.from({length: 8}, (_, i) => ({
    id: 'tt2934286:1:' + (i + 1),
    title: 'Episode ' + (i + 1),
    season: 1,
    episode: i + 1,
  }));
  const field = watchedEpisodes(videos, 'tt2934286:1:5:5:eJyTZwAAAEAAIA==');
  expect([...field.watched]).toEqual(videos.slice(0, 5).map((v) => v.id));
  field.watched.add(videos[7].id);
  expect(watchedEpisodes(videos, field.serialize()).watched).toEqual(
    field.watched,
  );
});
it('preserves unrelated library fields and only updates the requested record', async () => {
  const json = (result: unknown) =>
    Promise.resolve({ok: true, json: async () => ({result})});
  const original = globalThis.fetch;
  const fetcher = jest
    .fn()
    .mockReturnValueOnce(
      json([
        {
          _id: 'show',
          removed: false,
          state: {watched: 'existing', noNotif: true},
          unrelated: 42,
        },
      ]),
    )
    .mockReturnValueOnce(json({success: true}));
  globalThis.fetch = fetcher;
  try {
    await updateLibraryItem(
      'test',
      {id: 'show', name: 'Show', type: 'series'},
      (row) => {
        row.state = {...row.state, timeOffset: 12345};
        return true;
      },
    );
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
      ids: ['show'],
      all: false,
    });
    expect(JSON.parse(fetcher.mock.calls[1][1].body).changes).toEqual([
      expect.objectContaining({
        unrelated: 42,
        state: {watched: 'existing', noNotif: true, timeOffset: 12345},
      }),
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

it('renders overlapping embedded captions across gaps and backward seeks, with native fallback for bitmap tracks', () => {
  const read = embeddedCaptionReader();
  const cues = [
    {startTime: 1, endTime: 8, text: 'long'},
    {startTime: 2, endTime: 3, text: 'short'},
    {startTime: 4, endTime: 6, text: '<i>later</i>'},
  ];
  expect(read(cues, 5)).toBe('long\nlater');
  expect(read(cues, 8)).toBe('');
  expect(read(cues, 2)).toBe('long\nshort');
  expect(read([{startTime: 1, endTime: 8}], 2)).toBeUndefined();
});

it('selects a matching playable source for the next episode and falls back to manual selection', () => {
  const previous = {providerUrl: 'one', name: 'HD'};
  const sd = {providerUrl: 'one', name: 'SD', url: 'https://example.org/a'};
  const hd = {...sd, name: 'HD'};
  const other = {...hd, providerUrl: 'two'};
  expect(nextEpisodeStream(previous, [other, sd, hd])).toBe(hd);
  expect(nextEpisodeStream(previous, [other, previous, sd])).toBe(sd);
  expect(nextEpisodeStream(previous, [other])).toBeUndefined();
  expect(nextEpisodeStream({}, [sd])).toBeUndefined();
});
it('opens YouTube watch pages externally and plays direct trailer media on the TV', () => {
  const meta = {id: 'movie', name: 'Movie', type: 'movie'};
  const id = 'YE7VzlLtp-4';
  const url = 'https://www.youtube.com/watch?v=' + id;
  expect(trailerTarget({...meta, trailerStreams: [{ytId: id}]})).toEqual({
    url,
    external: true,
  });
  expect(trailerTarget({...meta, trailerStreams: [{url}]})).toEqual({
    url,
    external: true,
  });
  expect(
    trailerTarget({
      ...meta,
      trailerStreams: [{url: 'https://example.org/sample.mp4'}],
    }),
  ).toEqual({url: 'https://example.org/sample.mp4', external: false});
});
it('sends ordered Trakt playback events in milliseconds and continues after a failed request', async () => {
  const original = globalThis.fetch;
  const fetcher = jest
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({
      ok: true,
      json: async () => ({result: {success: true}}),
    });
  globalThis.fetch = fetcher;
  try {
    const meta = {id: 'show', name: 'Show', type: 'series'};
    const start = reportTrakt('test', meta, 'show:1:2', true, 2, 36);
    const pause = reportTrakt('test', meta, 'show:1:2', false, 24, 36);
    await expect(start).rejects.toThrow('offline');
    await pause;
    const messages = fetcher.mock.calls.map(
      ([, options]) => JSON.parse(options.body).events[0],
    );
    expect(messages.map((m) => m.eventName)).toEqual([
      'traktPlaying',
      'traktPaused',
    ]);
    expect(messages[1].player).toMatchObject({
      libItemVideoID: 'show:1:2',
      libItemTimeOffset: 24000,
      libItemTimeDuration: 36000,
    });
  } finally {
    globalThis.fetch = original;
  }
});

it('recognizes a saved source after peer counts and signed links change, and prefers MP4 when it is missing', () => {
  const previous = {
    name: 'HD',
    providerUrl: 'example',
    description: 'episode.mkv\n👤 12',
    url: 'https://example.org/episode?token=old',
  };
  const refreshed = {
    ...previous,
    description: 'episode.mkv\n👤 72',
    url: 'https://example.org/episode?token=new',
  };
  const mp4 = {
    url: 'https://example.org/stream',
    behaviorHints: {filename: 'episode.MP4'},
  };
  const misleading = {
    url: 'https://example.org/m.mkv?name=movie.mp4',
    description: 'original.mp4',
  };
  expect(
    preferredResumeSource([mp4, refreshed], streamSignature(previous)),
  ).toBe(refreshed);
  expect(preferredResumeSource([misleading, mp4], 'unavailable')).toBe(mp4);
  expect(preferredResumeSource([])).toBeUndefined();
});
