/* eslint-env es2020 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {
  inAddonOrder,
  streams,
  streamSignature,
  type Addon,
  type Stream,
} from '../src/api/stremio';
import {TitleDetails} from '../src/screens/TitleDetails';
jest.mock('@amazon-devices/react-native-kepler', () => ({
  TVFocusGuideView: require('react-native').View,
}));
const addon = (name: string) =>
  ({
    transportUrl: 'https://' + name + '.example/manifest.json',
    manifest: {
      id: name,
      name,
      version: '1.0.0',
      types: ['movie'],
      resources: ['stream'],
      catalogs: [],
    },
  } as unknown as Addon);
const addons = ['slow', 'fast', 'broken', 'empty'].map(addon);
const delay: Record<string, number> = {
  slow: 600,
  fast: 20,
  broken: 5,
  empty: 5,
};
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function mockFetch() {
  globalThis.fetch = jest.fn(async (url: string) => {
    const name = /\/\/(\w+)\./.exec(url)![1];
    await new Promise<void>((r) => setTimeout(() => r(), delay[name]));
    if (name === 'broken') throw new Error('offline');
    const list =
      name === 'empty'
        ? []
        : [1, 2].map((n) => ({
            name: name + ' ' + n,
            url: 'https://example.org/' + name + n + '.mkv',
          }));
    return {ok: true, json: async () => ({streams: list})};
  }) as unknown as typeof fetch;
}
const names = (list: Stream[]) => list.map((s) => s.name);

it('hands over each add-on as it answers and returns add-on order', async () => {
  mockFetch();
  const start = Date.now();
  const seen: {names: (string | undefined)[]; at: number}[] = [];
  const all = await streams(addons, 'movie', 'tt1', (found) =>
    seen.push({names: names(found), at: Date.now() - start}),
  );
  expect(seen.map((s) => s.names)).toEqual([
    ['fast 1', 'fast 2'],
    ['slow 1', 'slow 2'],
  ]);
  expect(seen[0].at).toBeLessThan(300);
  expect(seen[1].at).toBeGreaterThanOrEqual(590);
  expect(names(all)).toEqual(['slow 1', 'slow 2', 'fast 1', 'fast 2']);
  const arrived = [...all.slice(2), ...all.slice(0, 2)];
  expect(names(inAddonOrder(arrived, addons))).toEqual(names(all));
});

it('still reports an error when no add-on can be reached', async () => {
  mockFetch();
  const seen = jest.fn();
  await expect(
    streams([addon('broken')], 'movie', 'tt1', seen),
  ).rejects.toThrow('could not be reached');
  expect(seen).not.toHaveBeenCalled();
});

const source = (name: string): Stream => ({
  name: name + ' source',
  provider: name,
  providerUrl: addon(name).transportUrl,
  url: 'https://example.org/' + name + '.mkv',
});
function page(list: Stream[], loading: boolean, lastStream?: string) {
  return (
    <TitleDetails
      meta={{id: 'tt1', type: 'movie', name: 'Film'}}
      episode="tt1"
      streams={list}
      ranked={inAddonOrder(list, addons)}
      loading={loading}
      busy={loading}
      notice=""
      progress={
        lastStream
          ? ({
              id: 'tt1',
              type: 'movie',
              name: 'Film',
              videoId: 'tt1',
              offset: 60000,
              duration: 600000,
              lastStream,
            } as never)
          : undefined
      }
      trailer={async () => {}}
      searchPerson={() => {}}
      browseGenre={() => {}}
      back={() => {}}
      open={opened}
      choose={() => {}}
    />
  );
}
const opened = jest.fn();
beforeEach(() => opened.mockClear());

it('lists early sources without moving them, then offers Watch', () => {
  const [fast, slow] = [source('fast'), source('slow')];
  const screen = render(page([], true));
  expect(screen.getByText('Loading…')).toBeTruthy();
  screen.rerender(page([fast], true));
  expect(screen.getByText('fast source')).toBeTruthy();
  expect(screen.getByText('Checking more add-ons…')).toBeTruthy();
  expect(screen.queryByText(/Watch/)).toBeNull();
  fireEvent.press(screen.getByText('fast source'));
  expect(opened).toHaveBeenLastCalledWith(fast);
  screen.rerender(page([fast, slow], false));
  const json = JSON.stringify(screen.toJSON());
  expect(json.indexOf('fast source')).toBeLessThan(json.indexOf('slow source'));
  expect(screen.queryByText('Checking more add-ons…')).toBeNull();
  // Watch still plays the first source of the first add-on.
  act(() => fireEvent.press(screen.getByText(/Watch/)));
  expect(opened).toHaveBeenLastCalledWith(slow, false);
});

it('resumes only the saved source while add-ons are still answering', () => {
  const [fast, slow] = [source('fast'), source('slow')];
  const saved = streamSignature(slow);
  const screen = render(page([fast], true, saved));
  expect(screen.queryByText(/Resume/)).toBeNull();
  screen.rerender(page([fast, slow], true, saved));
  fireEvent.press(screen.getByText(/Resume/));
  expect(opened).toHaveBeenLastCalledWith(slow, true);
});
