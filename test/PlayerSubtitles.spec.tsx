/* eslint-env es2020 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {Player} from '../src/screens/Player';
import type {Addon} from '../src/api/stremio';
// The first run on a busy computer can take a while.
jest.setTimeout(30000);
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async () => [],
}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
  useComponentInstance: () => ({id: 'test-player'}),
  TVFocusGuideView: require('react-native').View,
  useTVEventHandler: () => {},
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({Video: () => null}));
jest.mock('@amazon-devices/torrentengine', () => ({TorrentEngine: {}}));

// A source that never answers a partial read.
class SilentRequest {
  onabort = () => {};
  onloadend = () => {};
  open() {}
  send() {}
  setRequestHeader() {}
  abort() {
    this.onabort();
    this.onloadend();
  }
}
const realRequest = globalThis.XMLHttpRequest;
const realFetch = globalThis.fetch;
let asked: string[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  asked = [];
  globalThis.XMLHttpRequest = SilentRequest as unknown as typeof XMLHttpRequest;
  globalThis.fetch = jest.fn(async (url: string) => {
    asked.push(url);
    const found = {id: '1', url: 'https://subs.example/1.srt', lang: 'eng'};
    return {ok: true, json: async () => ({subtitles: [found]})};
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.XMLHttpRequest = realRequest;
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const addons = [
  {
    transportUrl: 'https://subs.example/manifest.json',
    manifest: {name: 'Subs', types: ['movie'], resources: ['subtitles']},
  } as Addon,
];
const base = 'https://subs.example/subtitles/movie/tt1/';

it('asks with the file details the add-on gave, at once', async () => {
  const stream = {
    url: 'https://cdn.example/1',
    behaviorHints: {videoHash: 'ab', videoSize: 7, filename: 'Film.mkv'},
  };
  const screen = render(
    <Player
      stream={stream}
      addons={addons}
      mediaType="movie"
      episodeId="tt1"
      back={() => {}}
    />,
  );
  await wait(100);
  fireEvent.press(screen.getByLabelText('Subtitles'));
  await wait(100);
  expect(asked).toEqual([
    base + 'videoHash=ab&videoSize=7&filename=Film.mkv.json',
  ]);
  screen.unmount();
});

it('does not let a silent source hold up the subtitle list', async () => {
  const screen = render(
    <Player
      stream={{url: 'https://cdn.example/Film.mkv?key=1'}}
      addons={addons}
      mediaType="movie"
      episodeId="tt1"
      back={() => {}}
    />,
  );
  await wait(100);
  fireEvent.press(screen.getByLabelText('Subtitles'));
  await wait(3000);
  expect(asked).toEqual([]);
  await wait(1500);
  expect(asked).toEqual([base + 'filename=Film.mkv.json']);
  expect(screen.queryByText('Looking for subtitles…')).toBeNull();
  screen.unmount();
});
