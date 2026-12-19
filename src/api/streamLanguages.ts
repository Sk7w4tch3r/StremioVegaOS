import type {Stream} from './stremio';

// Add-ons have no standard language field, so the audio languages are read from
// the text they send: flag emoji first, then words in release names.
// Codes with a picture are drawn as flags; the others are drawn as short text.
const table: [code: string, name: string, words: string][] = [
  ['gb', 'English', 'english eng ingles inglés'],
  ['es', 'Spanish', 'spanish español espanol castellano esp spa'],
  ['mx', 'Latin American Spanish', 'latino latin latam lat'],
  [
    'fr',
    'French',
    'french français francais truefrench vf vff vfq vfi vf2 fre fra',
  ],
  ['de', 'German', 'german deutsch ger deu'],
  ['it', 'Italian', 'italian italiano ita'],
  ['pt', 'Portuguese', 'portuguese português portugues por'],
  ['br', 'Brazilian Portuguese', 'dublado brazilian ptbr'],
  ['ru', 'Russian', 'russian rus'],
  ['ua', 'Ukrainian', 'ukrainian ukr'],
  ['pl', 'Polish', 'polish pol pldub lektor'],
  ['cz', 'Czech', 'czech cze ces'],
  ['sk', 'Slovak', 'slovak slovakian'],
  ['si', 'Slovenian', 'slovenian'],
  ['hu', 'Hungarian', 'hungarian hun'],
  ['ro', 'Romanian', 'romanian'],
  ['bg', 'Bulgarian', 'bulgarian bul'],
  ['rs', 'Serbian', 'serbian srp'],
  ['hr', 'Croatian', 'croatian hrv'],
  ['gr', 'Greek', 'greek'],
  ['tr', 'Turkish', 'turkish türkçe turkce tur'],
  ['nl', 'Dutch', 'dutch flemish'],
  ['dk', 'Danish', 'danish'],
  ['se', 'Swedish', 'swedish swe'],
  ['no', 'Norwegian', 'norwegian'],
  ['fi', 'Finnish', 'finnish'],
  ['is', 'Icelandic', 'icelandic'],
  ['lt', 'Lithuanian', 'lithuanian'],
  ['lv', 'Latvian', 'latvian'],
  ['ee', 'Estonian', 'estonian'],
  ['sa', 'Arabic', 'arabic ara'],
  ['ir', 'Persian', 'persian farsi'],
  ['il', 'Hebrew', 'hebrew heb'],
  ['in', 'Hindi', 'hindi hin'],
  ['tam', 'Tamil', 'tamil'],
  ['tel', 'Telugu', 'telugu'],
  ['mal', 'Malayalam', 'malayalam'],
  ['kan', 'Kannada', 'kannada'],
  ['ben', 'Bengali', 'bengali'],
  ['pan', 'Punjabi', 'punjabi'],
  ['jp', 'Japanese', 'japanese jpn jap'],
  ['kr', 'Korean', 'korean kor'],
  ['cn', 'Chinese', 'chinese mandarin chi chs cht'],
  ['hk', 'Cantonese', 'cantonese'],
  ['tw', 'Taiwanese', 'taiwanese'],
  ['th', 'Thai', 'thai'],
  ['vn', 'Vietnamese', 'vietnamese vie'],
  ['id', 'Indonesian', 'indonesian'],
  ['my', 'Malay', 'malay'],
  ['es-ct', 'Catalan', 'catalan català catala'],
  // These arrive only as emoji, so they need no words.
  ['us', 'English (United States)', ''],
  ['au', 'English (Australia)', ''],
  ['ca', 'Canada', ''],
  ['ie', 'Ireland', ''],
  ['ar', 'Spanish (Argentina)', ''],
  ['co', 'Spanish (Colombia)', ''],
  ['cl', 'Spanish (Chile)', ''],
  ['at', 'German (Austria)', ''],
  ['ch', 'Switzerland', ''],
  ['be', 'Belgium', ''],
  ['ae', 'Arabic (UAE)', ''],
  ['eg', 'Arabic (Egypt)', ''],
  ['ph', 'Filipino', ''],
  ['pk', 'Urdu', ''],
];
export const MULTI = 'multi';
const names = new Map(table.map(([code, name]) => [code, name]));
const words = new Map(
  table.flatMap(([code, , list]) =>
    list
      .split(' ')
      .filter(Boolean)
      .map((word): [string, string] => [word, code]),
  ),
);
const multiWords = new Set(['multi', 'dual', 'dubs']);
// Words that can sit next to a language without being part of a title.
const filler = new Set(
  (
    'audio audios language languages lang dub dubbed dl original org and ' +
    'sub subs subbed subtitle subtitles esub esubs msubs multisub multisubs ' +
    'repack proper internal extended uncut ac3 eac3 aac dd ddp dts hd ma ' +
    'truehd atmos opus flac mp3 stereo 5 1 2 0 7'
  ).split(' '),
);
const subtitleWord = /^(?:sub|subs|subbed|subtitle|subtitles|legendado)$/;
const quality =
  /^(?:\d{3,4}[pi]|4k|8k|uhd|web|webdl|webrip|bluray|bdrip|brrip|bdremux|remux|hdrip|dvdrip|dvd|hdtv|hdcam|cam|x26[45]|h26[45]|hevc|xvid|av1)$/i;
const episode = /^s\d{1,2}(?:e\d{1,3})*$|^\d{1,2}x\d{1,3}$/i;
const year = /^(?:19|20)\d{2}$/;

export function languageLabel(code: string) {
  return code === MULTI
    ? 'Multiple languages'
    : names.get(code) || code.toUpperCase();
}

function emojiFlags(text: string) {
  return (text.match(/\uD83C[\uDDE6-\uDDFF]\uD83C[\uDDE6-\uDDFF]/g) || []).map(
    (flag) =>
      [flag.charCodeAt(1), flag.charCodeAt(3)]
        .map((low) => String.fromCharCode(low - 0xdde6 + 97))
        .join(''),
  );
}
const known = (token: string) => {
  const word = token.toLowerCase();
  return words.has(word) || multiWords.has(word) || filler.has(word);
};

// Keep only the part of a line that describes the release. Titles such as
// "The Italian Job" must not be mistaken for a language.
function releaseTokens(line: string): string[] {
  const tokens = line.split(/[^A-Za-z0-9\u00C0-\u024F]+/).filter(Boolean);
  const firstQuality = tokens.findIndex((t) => quality.test(t));
  const firstEpisode = tokens.findIndex((t) => episode.test(t));
  if (firstEpisode >= 0) {
    // An episode title may follow the number, so step back from the quality.
    if (firstQuality < firstEpisode) {
      const rest = tokens.slice(firstEpisode + 1);
      return rest.every(known) ? rest : [];
    }
    let start = firstQuality;
    while (start - 1 > firstEpisode && known(tokens[start - 1])) start--;
    return tokens.slice(start);
  }
  // A title can itself be a year, so use the last one before the quality.
  const limit = firstQuality < 0 ? tokens.length : firstQuality;
  for (let i = limit - 1; i >= 0; i--)
    if (year.test(tokens[i])) return tokens.slice(i + 1);
  if (firstQuality >= 0) {
    let start = firstQuality;
    while (start > 0 && known(tokens[start - 1])) start--;
    return tokens.slice(start);
  }
  return tokens.every(known) ? tokens : [];
}

function spokenLanguages(tokens: string[]) {
  const found: string[] = [];
  const list = tokens.map((t) => t.toLowerCase());
  const skip = new Set<number>();
  // Leave out subtitle languages: "Sub Ita Eng", "English Subs", "Multi Subs".
  list.forEach((word, i) => {
    if (!subtitleWord.test(word)) return;
    let next = i + 1;
    while (words.has(list[next]) || multiWords.has(list[next]))
      skip.add(next++);
    if (next === i + 1) skip.add(i - 1);
  });
  list.forEach((word, i) => {
    if (skip.has(i)) return;
    if (multiWords.has(word)) return void found.push(MULTI);
    const code = words.get(word);
    if (!code) return;
    // "Spanish Latino" names one dub; "Castellano Latino" names two.
    if (
      code === 'es' &&
      word !== 'castellano' &&
      words.get(list[i + 1]) === 'mx'
    )
      return;
    found.push(code);
  });
  return found;
}

/** Audio languages an add-on advertises for a stream, in the order given. */
export function streamLanguages(stream: Stream): string[] {
  const lines = [
    stream.name,
    stream.title,
    stream.description,
    stream.behaviorHints?.filename,
  ]
    .flatMap((text) => (text || '').split(/\r?\n|\s\|\s|[·•]/))
    // Some add-ons list subtitles after a label or a memo or speech emoji.
    .map((line) =>
      line
        .split(/\uD83D\uDCDD|\uD83D\uDCAC|\b(?:subs?|subtitles?)\s*:/i)[0]
        .trim(),
    )
    .filter(Boolean);
  const flags = lines.flatMap(emojiFlags);
  const spoken = lines.flatMap((line) => spokenLanguages(releaseTokens(line)));
  const codes = new Set(
    flags.length ? flags : spoken.filter((code) => code !== MULTI),
  );
  const result = Array.from(codes);
  return result.length < 2 && spoken.includes(MULTI)
    ? [...result, MULTI]
    : result;
}
