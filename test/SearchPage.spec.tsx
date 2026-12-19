import React from 'react';
import {TextInput} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {App} from '../src/App';
import * as api from '../src/api/stremio';
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async (keys: string[]) => keys.map((k) => [k, null]),
  getItem: async () => null,
  setItem: async () => {},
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
jest.mock('../src/api/stremio', () => ({
  ...jest.requireActual('../src/api/stremio'),
  official: [],
  addons: jest.fn().mockResolvedValue([]),
  searchCatalogs: jest.fn(),
}));
const group = (name: string): api.SearchGroup => ({
  name,
  url: 'https://example.org/' + name,
  cards: [{id: name, type: 'movie', name: 'Film from ' + name}],
});

it('shows results as they arrive and ignores an abandoned search', async () => {
  const searches: {
    query: string;
    found: (more: api.SearchGroup[]) => void;
    finish: (all: api.SearchGroup[]) => void;
  }[] = [];
  (api.searchCatalogs as jest.Mock).mockImplementation(
    (_list, query, found) =>
      new Promise((finish) => searches.push({query, found, finish})),
  );
  const screen = render(<App />);
  fireEvent.press(await screen.findByLabelText('Search'));
  const ask = async (text: string) => {
    const input = screen.UNSAFE_getByType(TextInput);
    fireEvent.changeText(input, text);
    fireEvent(input, 'submitEditing');
    await waitFor(() =>
      expect(searches[searches.length - 1]?.query).toBe(text),
    );
    return searches[searches.length - 1];
  };
  const first = await ask('night');
  expect(screen.getByText('Searching…')).toBeTruthy();
  act(() => first.found([group('fast')]));
  expect(screen.getByLabelText('Film from fast')).toBeTruthy();
  expect(screen.getByText('Searching…')).toBeTruthy();
  await act(async () => {
    first.found([group('slow')]);
    first.finish([group('fast'), group('slow')]);
  });
  const json = JSON.stringify(screen.toJSON());
  expect(json.indexOf('from fast')).toBeLessThan(json.indexOf('from slow'));
  expect(screen.queryByText('Searching…')).toBeNull();

  const second = await ask('day');
  expect(screen.queryByLabelText('Film from fast')).toBeNull();
  act(() => first.found([group('stale')]));
  expect(screen.queryByLabelText('Film from stale')).toBeNull();
  await act(async () => second.finish([]));
  expect(screen.getByText(/No results for/)).toBeTruthy();
  screen.unmount();
});
