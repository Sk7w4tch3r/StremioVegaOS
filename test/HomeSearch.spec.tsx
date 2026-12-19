/* eslint-env es2020 */
import React from 'react';
import {FlatList} from 'react-native';
import {act, render} from '@testing-library/react-native';
import * as api from '../src/api/stremio';
import {Board} from '../src/screens/Board';
// The first run on a busy computer can take a while.
jest.setTimeout(30000);
jest.mock('@amazon-devices/react-native-kepler', () => ({
  useTVEventHandler: () => {},
  TVFocusGuideView: require('react-native').View,
}));
const addon = (name: string, count: number) =>
  ({
    transportUrl: 'https://' + name + '.example/manifest.json',
    manifest: {
      id: name,
      name,
      version: '1.0.0',
      types: ['movie'],
      resources: ['catalog'],
      catalogs: Array.from({length: count}, (_, i) => ({
        id: name + i,
        name: name + i,
        type: 'movie',
        extra: [{name: 'search'}],
      })),
    },
  } as unknown as api.Addon);
const delay: Record<string, number> = {alpha: 300, dead: 1e9, gamma: 500};
const realFetch = globalThis.fetch;
let asked: string[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  api.forgetCatalogs();
  asked = [];
  globalThis.fetch = jest.fn(
    (url: string, init: {signal: {addEventListener: Function}}) => {
      asked.push(url);
      const name = /\/\/(\w+)\./.exec(url)![1];
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () =>
            resolve({
              ok: true,
              json: async () => ({
                metas: [{id: url, type: 'movie', name: 'Film ' + url}],
              }),
            }),
          delay[name],
        );
        init.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('timeout'));
        });
      });
    },
  ) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const list = [addon('alpha', 2), addon('dead', 2), addon('gamma', 2)];
const home = (records?: api.LibraryRecord[], addons = list) => (
  <Board
    list={addons}
    records={records}
    open={() => {}}
    trailer={async () => {}}
    search={() => {}}
    spotlightId="off"
  />
);
function rows(screen: ReturnType<typeof render>) {
  const vertical = screen
    .UNSAFE_getAllByType(FlatList)
    .find((l) => !l.props.horizontal)!;
  return (vertical.props.data as {name: string}[]).map(
    (r) => /– (\w+)/.exec(r.name)![1],
  );
}

it('does not let a dead add-on hold up the other Home rows', async () => {
  const screen = render(home());
  await wait(400);
  expect(rows(screen)).toEqual(['alpha0', 'alpha1']);
  await wait(2500);
  expect(rows(screen)).toEqual(['alpha0', 'alpha1', 'gamma0', 'gamma1']);
  screen.unmount();
});

it('keeps Home rows when the library refreshes and on return', async () => {
  const screen = render(home([]));
  await wait(16000);
  const before = rows(screen);
  expect(before).toHaveLength(4);
  const requests = asked.length;
  screen.rerender(home([{_id: 'x'} as api.LibraryRecord]));
  expect(rows(screen)).toEqual(before);
  await wait(1000);
  expect(asked).toHaveLength(requests);
  screen.unmount();

  // Back from a title: everything is there at once; only failures are retried.
  const again = render(home([]));
  expect(rows(again)).toEqual(before);
  await wait(100);
  const retried = asked.slice(requests);
  expect(retried).toHaveLength(2);
  expect(retried.every((url) => url.includes('dead'))).toBe(true);
  again.unmount();
});

it('asks once for a catalog that two add-on lists share', async () => {
  const screen = render(home([], [list[0]]));
  await wait(100);
  screen.rerender(home([], [list[2], list[0]]));
  await wait(1000);
  expect(rows(screen)).toEqual(['gamma0', 'gamma1', 'alpha0', 'alpha1']);
  expect(new Set(asked).size).toBe(asked.length);
  screen.unmount();
});

it('loads catalogs again after half an hour or after signing out', async () => {
  const c = {url: 'https://alpha.example/catalog/movie/a.json'};
  const first = api.sharedCatalog(c);
  await wait(400);
  await first;
  expect(api.rememberedCatalog(c)).toHaveLength(1);
  await wait(31 * 60 * 1000);
  expect(api.rememberedCatalog(c)).toBeUndefined();
  const second = api.sharedCatalog(c);
  api.forgetCatalogs();
  await wait(400);
  await second;
  expect(api.rememberedCatalog(c)).toBeUndefined();
});

it('shows search results without waiting for a dead add-on', async () => {
  const found: string[] = [];
  const all = api.searchCatalogs(list, 'night', (more) =>
    found.push(...more.map((g) => g.name.split(' ')[0])),
  );
  await wait(350);
  expect(found).toEqual(['alpha0', 'alpha1']);
  await wait(800);
  expect(found).toEqual(['alpha0', 'alpha1', 'gamma0', 'gamma1']);
  await wait(15000);
  expect(await all).toHaveLength(4);
  // The same search again answers from memory straight away.
  const again: string[] = [];
  api.searchCatalogs(list, 'night', (more) =>
    again.push(...more.map((g) => g.name)),
  );
  expect(again).toHaveLength(4);
  await wait(16000);
});

it('reports a search only when every add-on failed', async () => {
  const failed = api.searchCatalogs([list[1]], 'night').catch(String);
  await wait(16000);
  expect(await failed).toContain('could not be reached');
  expect(await api.searchCatalogs([], 'night')).toEqual([]);
});
