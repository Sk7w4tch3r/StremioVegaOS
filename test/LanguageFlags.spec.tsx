import 'react-native';
import * as React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
import {LanguageFlags} from '../src/components/LanguageFlags';
import {MenuItem} from '../src/components/PlayerControl';

it('shows flags between the source name and its details', () => {
  const press = jest.fn();
  const screen = render(
    <MenuItem
      label="Torrentio 1080p"
      detail="Movie.2026.1080p"
      languages={['gb', 'es', 'multi']}
      onPress={press}
    />,
  );
  for (const code of ['gb', 'es', 'multi'])
    expect(screen.getByTestId('flag-' + code)).toBeTruthy();
  const json = JSON.stringify(screen.toJSON());
  expect(json.indexOf('Torrentio')).toBeLessThan(json.indexOf('flag-gb'));
  expect(json.indexOf('flag-gb')).toBeLessThan(json.indexOf('Movie.2026'));
  expect(
    screen.getByLabelText('Languages: English, Spanish, Multiple languages'),
  ).toBeTruthy();
  fireEvent.press(screen.getByRole('button'));
  expect(press).toHaveBeenCalledTimes(1);
});

it('leaves other menu items and unlabelled sources as they were', () => {
  const plain = render(<MenuItem label="Close" onPress={() => {}} />);
  const empty = render(
    <MenuItem label="Close" languages={[]} onPress={() => {}} />,
  );
  expect(JSON.stringify(empty.toJSON())).toBe(JSON.stringify(plain.toJSON()));
});

it('falls back to letters and limits long lists', () => {
  const screen = render(
    <LanguageFlags
      languages={['tam', 'zz', 'gb', 'fr', 'de', 'it', 'es', 'pt']}
    />,
  );
  expect(screen.getByText('TAM')).toBeTruthy();
  expect(screen.getByText('ZZ')).toBeTruthy();
  expect(screen.getByText('+2')).toBeTruthy();
  expect(screen.queryByTestId('flag-pt')).toBeNull();
});
