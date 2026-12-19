import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {App} from '../src/App';
import * as api from '../src/api/stremio';
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async (keys: string[]) =>
    keys.map((k) => [
      k,
      k === 'account'
        ? 'test-account'
        : k === 'historyScope'
        ? 'test-scope'
        : null,
    ]),
  getItem: async () => null,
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
jest.mock('../src/screens/Player', () => ({
  episodeLabel: () => '',
  Player: ({
    stream,
    streams,
    onEpisode,
  }: {
    stream: {name: string};
    streams: {name: string}[];
    onEpisode?: (id: string, automatic: boolean) => void;
  }) => {
    const {Text} = require('react-native');
    return (
      <>
        <Text>{'Playing ' + stream.name}</Text>
        <Text>{'Known ' + (streams || []).map((s) => s.name).join(',')}</Text>
        <Text onPress={() => onEpisode?.('test:series:1:5', true)}>
          Autoplay
        </Text>
      </>
    );
  },
}));
jest.mock('../src/api/stremio', () => ({
  ...jest.requireActual('../src/api/stremio'),
  official: [],
  addons: jest.fn().mockResolvedValue([]),
  libraryRecords: jest.fn(),
  getLibraryItem: jest.fn().mockResolvedValue(undefined),
  notificationVideos: jest.fn().mockResolvedValue([]),
  details: jest.fn(),
  streams: jest.fn(),
}));
const meta = {
  id: 'test:series',
  type: 'series',
  name: 'Test Show',
  videos: [4, 5].map((n) => ({
    id: 'test:series:1:' + n,
    title: 'Episode ' + n,
    season: 1,
    episode: n,
  })),
};
const from = (provider: string, episode: number) => ({
  name: provider + ' e' + episode,
  provider,
  providerUrl: 'https://' + provider + '.example/manifest.json',
  url: 'https://example.org/' + provider + episode + '.mkv',
});
type Request = {
  id: string;
  loaded: (found: api.Stream[]) => void;
  finish: (all: api.Stream[]) => void;
};

it('plays from an early source and autoplays before slow add-ons answer', async () => {
  const requests: Request[] = [];
  (api.libraryRecords as jest.Mock).mockResolvedValue([
    {
      ...meta,
      _id: meta.id,
      state: {video_id: meta.videos[0].id, timeOffset: 60000, duration: 300000},
    },
  ]);
  (api.details as jest.Mock).mockResolvedValue(meta);
  (api.streams as jest.Mock).mockImplementation(
    (_list, _type, id, loaded) =>
      new Promise((finish) => requests.push({id, loaded, finish})),
  );
  const last = () => requests[requests.length - 1];
  const screen = render(<App />);
  await screen.findByText('Continue Watching');
  fireEvent.press(await screen.findByLabelText(meta.name));
  await waitFor(() => expect(last()?.id).toBe('test:series:1:4'));

  // One add-on has answered; the other has not.
  const first = last();
  act(() => first.loaded([from('fast', 4)]));
  fireEvent.press(await screen.findByText('fast e4'));
  expect(await screen.findByText('Playing fast e4')).toBeTruthy();
  await act(async () => {
    first.loaded([from('slow', 4)]);
    first.finish([from('slow', 4), from('fast', 4)]);
  });
  expect(screen.getByText('Playing fast e4')).toBeTruthy();
  expect(screen.getByText('Known fast e4,slow e4')).toBeTruthy();

  // The next episode waits for the same add-on, and for no other.
  fireEvent.press(screen.getByText('Autoplay'));
  await waitFor(() => expect(last().id).toBe('test:series:1:5'));
  const second = last();
  act(() => second.loaded([from('slow', 5)]));
  expect(screen.queryByText(/Playing .* e5/)).toBeNull();
  act(() => second.loaded([from('fast', 5)]));
  expect(await screen.findByText('Playing fast e5')).toBeTruthy();

  // Late answers for an episode already left behind are ignored.
  act(() => first.loaded([from('late', 4)]));
  expect(screen.queryByText(/late/)).toBeNull();
  screen.unmount();
});
