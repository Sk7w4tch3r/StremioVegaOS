/* eslint-env es2020 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import Storage from '@amazon-devices/react-native-async-storage__async-storage';
import {App} from '../src/App';
import * as api from '../src/api/stremio';
import {Board} from '../src/screens/Board';
// The first run on a busy computer can take a while.
jest.setTimeout(30000);
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async (keys: string[]) =>
    keys.map((k) => [
      k,
      k === 'account' ? 'test-account' : k === 'historyScope' ? 'scope' : null,
    ]),
  getItem: async () => null,
  setItem: jest.fn(async () => {}),
}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
  usePreventHideSplashScreen: () => {},
  useHideSplashScreenCallback: () => () => {},
  useTVEventHandler: () => {},
  useComponentInstance: () => ({id: 'test-player'}),
  TVFocusGuideView: require('react-native').View,
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({Video: () => null}));
jest.mock('@amazon-devices/torrentengine', () => ({TorrentEngine: {}}));
jest.mock('../src/data/json/officialAddons.json', () => []);
let mockPlaying: React.ComponentProps<
  typeof import('../src/screens/Player').Player
>;
jest.mock('../src/screens/Player', () => ({
  ...jest.requireActual('../src/screens/Player'),
  Player: (props: typeof mockPlaying) => {
    mockPlaying = props;
    return null;
  },
}));

const years = {name: 'genre', isRequired: true, options: ['2026', '2025']};
const addon = (name: string, catalogs: object[]) =>
  ({
    transportUrl: 'https://' + name + '.example/manifest.json',
    manifest: {
      id: name,
      name,
      types: ['movie', 'series', 'tv', 'channel'],
      resources: ['catalog', 'meta', 'stream'],
      catalogs,
    },
  } as unknown as api.Addon);
const list = [
  addon('live', [
    {id: 'all', name: 'All', type: 'tv'},
    {id: 'country', name: 'Country', type: 'tv', extra: [years]},
  ]),
  addon('clips', [{id: 'mine', name: 'Mine', type: 'channel'}]),
  addon('films', [
    {id: 'top', name: 'Popular', type: 'movie', extra: [{name: 'genre'}]},
    {id: 'top', name: 'Popular', type: 'series'},
    // Cinemeta names a required genre in both ways.
    {
      id: 'new',
      name: 'New',
      type: 'movie',
      extra: [years, {name: 'skip'}],
      extraRequired: ['genre'],
    },
    {id: 'find', type: 'movie', extra: [{name: 'search', isRequired: true}]},
    {id: 'last', type: 'series', extra: [{name: 'ids', isRequired: true}]},
    {id: 'old', type: 'series', extraRequired: ['genre']},
  ]),
];
const titles: Record<string, api.Meta> = {
  news: {id: 'news', type: 'tv', name: 'News One', posterShape: 'square'},
  maker: {
    id: 'maker',
    type: 'channel',
    name: 'Maker',
    videos: [
      {id: 'maker:a', title: 'First clip'},
      {id: 'maker:b', title: 'Second clip'},
    ],
  },
  single: {id: 'single', type: 'channel', name: 'Single'},
};
const inCatalog: Record<string, api.Meta[]> = {
  tv: [titles.news],
  channel: [
    {id: 'maker', type: 'channel', name: 'Maker'},
    titles.single,
    {id: 'lost', type: 'channel', name: 'Lost'},
  ],
};
const realFetch = globalThis.fetch;
let asked: string[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  (Storage.setItem as jest.Mock).mockClear();
  asked = [];
  globalThis.fetch = jest.fn(async (url: string) => {
    asked.push(url);
    const answer = (value: object) => ({ok: true, json: async () => value});
    if (/addonCollectionGet/.test(url)) return answer({result: {addons: list}});
    if (/datastoreGet/.test(url)) return answer({result: []});
    const [, resource, type, id] =
      /example\/(\w+)\/(\w+)\/(\w+)/.exec(url) || [];
    if (resource === 'catalog')
      return answer({
        metas: inCatalog[type] || [{id: url, type, name: 'Title ' + url}],
      });
    if (resource === 'meta' && titles[id]) return answer({meta: titles[id]});
    if (resource === 'stream')
      return answer({
        streams: [{url: 'https://x.example/v', name: 'Go ' + id}],
      });
    return {ok: false, status: 404};
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});
const wait = (ms = 500) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function openFromHome(name: string) {
  const screen = render(<App />);
  await wait(3000);
  fireEvent.press(screen.getAllByLabelText(name)[0]);
  await wait();
  return screen;
}

it('lists every catalog that can be opened, and the by-genre ones in Discover', () => {
  expect(api.catalogs(list).map((c) => c.name)).toEqual([
    'live – All TV channels',
    'clips – Mine channels',
    'films – Popular movies',
    'films – Popular series',
  ]);
  const discover = api.catalogs(list, true);
  expect(discover.map((c) => c.name)).toEqual([
    'live – All TV channels',
    'live – Country TV channels',
    'clips – Mine channels',
    'films – Popular movies',
    'films – Popular series',
    'films – New movies',
  ]);
  expect(discover[5].url).toBe(
    'https://films.example/catalog/movie/new/genre=2026.json',
  );
});

it('steps through the types there are, and keeps a required genre chosen', async () => {
  const props = {trailer: async () => {}, search: () => {}, open: () => {}};
  const screen = render(<Board discover list={list} {...props} />);
  await wait(3000);
  for (const label of ['All types', 'Movies', 'Series', 'TV channels'])
    fireEvent.press(screen.getByText(label));
  fireEvent.press(screen.getByText('Channels'));
  fireEvent.press(screen.getByText('All types'));
  // The second movie catalog needs a year, so there is no "All genres".
  fireEvent.press(screen.getByText('films – Popular movies  ›'));
  fireEvent.press(screen.getByText('2026'));
  expect(screen.queryByText('All genres')).toBeNull();
  fireEvent.press(screen.getByText('2025'));
  await wait();
  expect(asked[asked.length - 1]).toBe(
    'https://films.example/catalog/movie/new/genre=2025.json',
  );
  fireEvent.press(screen.getByText('See all  ›'));
  fireEvent.press(screen.getByText('Load more titles'));
  await wait();
  expect(asked[asked.length - 1]).toBe(
    'https://films.example/catalog/movie/new/genre=2025&skip=1.json',
  );
  screen.unmount();
});

it('plays a live channel from the start without saving a position', async () => {
  const screen = await openFromHome('News One');
  expect(asked).toContain('https://live.example/stream/tv/news.json');
  fireEvent.press(screen.getAllByText('Go news')[0]);
  await wait();
  expect(mockPlaying.stream.name).toBe('Go news');
  expect(mockPlaying.initialTime).toBe(0);
  act(() => mockPlaying.onPosition!(600, 7200));
  await wait();
  expect(Storage.setItem).not.toHaveBeenCalledWith(
    expect.stringContaining('playback.history'),
    expect.anything(),
  );
  screen.unmount();
});

it('shows the videos of a channel, and Back returns to them', async () => {
  const screen = await openFromHome('Maker');
  expect(screen.getByText('All videos   ▾')).toBeTruthy();
  fireEvent.press(screen.getByText(/Second clip/));
  await wait();
  expect(asked).toContain(
    'https://clips.example/stream/channel/maker%3Ab.json',
  );
  expect(screen.getAllByText('Second clip').length).toBeGreaterThan(0);
  fireEvent.press(screen.getAllByText('Go maker')[0]);
  await wait();
  act(() => mockPlaying.onPosition!(60, 600));
  await wait();
  expect(Storage.setItem).toHaveBeenCalledWith(
    'playback.history.scope',
    expect.stringContaining('maker:b'),
  );
  act(() => mockPlaying.back());
  await wait();
  fireEvent.press(screen.getByLabelText('Back'));
  await wait();
  expect(screen.getByText(/First clip/)).toBeTruthy();
  screen.unmount();
});

it.each(['Single', 'Lost'])(
  'goes straight to the sources when there is nothing to choose (%s)',
  async (name) => {
    const screen = await openFromHome(name);
    expect(
      screen.getAllByText('Go ' + name.toLowerCase()).length,
    ).toBeGreaterThan(0);
    fireEvent.press(screen.getByLabelText('Back'));
    await wait();
    expect(screen.queryByText('Go ' + name.toLowerCase())).toBeNull();
    expect(screen.getAllByLabelText(name).length).toBeGreaterThan(0);
    screen.unmount();
  },
);
