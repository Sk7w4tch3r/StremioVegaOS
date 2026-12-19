import {languageLabel, streamLanguages} from '../src/api/streamLanguages';
import {flagImages} from '../src/components/LanguageFlags';

const title = (text: string) => streamLanguages({title: text});

it('reads flag emoji sent by an add-on', () => {
  expect(
    streamLanguages({
      name: 'Torrentio\n4k HDR',
      title:
        'Movie Name 2026 2160p WEB-DL\n👤 89 💾 21.3 GB ⚙️ Site\nMulti Audio / 🇬🇧 / 🇮🇹 / 🇲🇽',
    }),
  ).toEqual(['gb', 'it', 'mx']);
  expect(streamLanguages({name: '🇮🇹 Provider', title: 'Film'})).toEqual(['it']);
  // The emoji already say which English it is.
  expect(title('Movie.2026.ENG.1080p\n🇺🇸')).toEqual(['us']);
});

it('reads languages from release names', () => {
  expect(title('Movie.Name.2026.iTA.ENG.1080p.BluRay.x264')).toEqual([
    'it',
    'gb',
  ]);
  expect(title('Movie.2026.TRUEFRENCH.1080p.WEB')).toEqual(['fr']);
  expect(title('Movie 2026 1080p Castellano Latino')).toEqual(['es', 'mx']);
  expect(title('Movie 2026 1080p Español Latino')).toEqual(['mx']);
  expect(title('Show.S01E02.GERMAN.DL.1080p.WEB')).toEqual(['de']);
  expect(
    streamLanguages({behaviorHints: {filename: 'Movie.2026.HINDI.1080p.mkv'}}),
  ).toEqual(['in']);
  expect(title('Movie (2026) [1080p] [Tamil + Telugu + Hindi]')).toEqual([
    'tam',
    'tel',
    'in',
  ]);
});

it('reads a separate language line', () => {
  expect(title('Movie.2026.1080p.mkv\nAudio: English, Spanish')).toEqual([
    'gb',
    'es',
  ]);
  expect(title('🎧 DDP 5.1 Atmos | 🗣️ English / Japanese')).toEqual([
    'gb',
    'jp',
  ]);
});

it('marks releases that only say they have several languages', () => {
  expect(title('Movie.2026.MULTi.1080p.WEB')).toEqual(['multi']);
  expect(title('Movie.2026.1080p.Dual.Audio')).toEqual(['multi']);
  expect(title('Movie.2026.MULTi.FRENCH.1080p')).toEqual(['fr', 'multi']);
  expect(title('Movie.2026.ITA.ENG.MULTI.1080p')).toEqual(['it', 'gb']);
});

it('does not mistake titles for languages', () => {
  for (const name of [
    'The.Italian.Job.2003.1080p.BluRay.x264',
    'The French Dispatch (2021) 2160p WEB-DL',
    'The.English.Patient.1996.720p',
    'The Spanish Prisoner',
    'Show.S02E05.The.French.Connection.1080p.WEB',
    'Show.2019.S02E05.The.German.Teacher.720p',
    'Show S02E05 The Greek Interpreter',
    '1917.2019.1080p.BluRay',
    'The.Italian.Job.1080p.BluRay',
    '👤 89 💾 2.3 GB ⚙️ ThePirateBay',
    'Torrentio\n1080p',
    '',
  ])
    expect([name, title(name)]).toEqual([name, []]);
  expect(streamLanguages({})).toEqual([]);
});

it('leaves out subtitle languages', () => {
  expect(title('Movie.2026.ITA.ENG.1080p.AC3.Sub.Ita.Eng.Spa')).toEqual([
    'it',
    'gb',
  ]);
  expect(title('Movie.2026.JAPANESE.1080p.English.Subs')).toEqual(['jp']);
  expect(title('Movie.2026.KOREAN.1080p.Multi.Subs')).toEqual(['kr']);
  expect(title('Movie.2026.1080p\nSubs: English, Spanish')).toEqual([]);
  expect(title('🇯🇵 📝 🇬🇧 🇪🇸')).toEqual(['jp']);
});

it('names every flag that has a picture', () => {
  for (const code of Object.keys(flagImages))
    expect(languageLabel(code)).not.toBe(code.toUpperCase());
  expect(languageLabel('zz')).toBe('ZZ');
});
