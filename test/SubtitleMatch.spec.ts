/* eslint-env es2020 */
import {subtitles, type Addon} from '../src/api/stremio';
import {openSubtitlesHash, videoFile} from '../src/api/videoFile';

const size = 400000;
const movie = Uint8Array.from({length: size}, (_, i) => (i * 31 + i / 7) % 256);
// The published definition, written with 64-bit numbers as a check.
function reference(file: Uint8Array) {
  const view = new DataView(file.buffer);
  let sum = BigInt(file.length);
  for (const from of [0, file.length - 65536])
    for (let i = 0; i < 65536; i += 8) sum += view.getBigUint64(from + i, true);
  return BigInt.asUintN(64, sum).toString(16).padStart(16, '0');
}
let file = movie;
let ranges: string[] = [];
let partial = true;
class RangeRequest {
  readyState = 0;
  status = 206;
  range = '';
  response?: ArrayBuffer;
  onreadystatechange = () => {};
  onload = () => {};
  onerror = () => {};
  onloadend = () => {};
  open() {}
  abort() {}
  setRequestHeader(_name: string, value: string) {
    this.range = value;
  }
  getResponseHeader() {
    return this.range.replace('=', ' ') + '/' + file.length;
  }
  send() {
    ranges.push(this.range);
    if (!partial) this.status = 200;
    this.readyState = 2;
    this.onreadystatechange();
    if (!partial) return;
    const [from, to] = this.range.slice(6).split('-').map(Number);
    this.response = file.slice(from, to + 1).buffer;
    this.onload();
    this.onloadend();
  }
}
const realRequest = globalThis.XMLHttpRequest;
const realFetch = globalThis.fetch;
let asked: string[] = [];
let answer: (url: string) => object;
beforeEach(() => {
  file = movie;
  ranges = [];
  asked = [];
  partial = true;
  answer = () => ({ok: true, json: async () => ({subtitles: []})});
  globalThis.XMLHttpRequest = RangeRequest as unknown as typeof XMLHttpRequest;
  globalThis.fetch = jest.fn(async (url: string) => {
    asked.push(url);
    return answer(url);
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.XMLHttpRequest = realRequest;
  globalThis.fetch = realFetch;
});
const signal = new AbortController().signal;
const url = 'https://cdn.example/a/My%20Film.mkv?token=secret';
const addon = {
  transportUrl: 'https://subs.example/manifest.json',
  manifest: {name: 'Subs', types: ['movie'], resources: ['subtitles']},
} as Addon;
const plain = 'https://subs.example/subtitles/movie/tt1.json';

it('describes the file with two small reads, as the OpenSubtitles hash asks', async () => {
  expect(await videoFile({url}, url, signal)).toEqual({
    hash: reference(movie),
    size,
    filename: 'My Film.mkv',
  });
  expect(ranges).toEqual(['bytes=0-65535', 'bytes=334464-399999']);
  // All bytes set makes every addition carry over.
  const full = new Uint8Array(size).fill(255);
  expect(
    openSubtitlesHash(
      size,
      full.slice(0, 65536).buffer,
      full.slice(-65536).buffer,
    ),
  ).toBe(reference(full));
});

it('uses what the add-on says about the file, without reading it', async () => {
  const behaviorHints = {videoHash: 'abc', videoSize: 5, filename: 'B.mkv'};
  expect(await videoFile({url, behaviorHints}, url, signal)).toEqual({
    hash: 'abc',
    size: 5,
    filename: 'B.mkv',
  });
  expect(ranges).toEqual([]);
});

it('goes on without a hash when the source cannot be read in parts', async () => {
  partial = false;
  expect(await videoFile({url}, url, signal)).toEqual({
    filename: 'My Film.mkv',
  });
  partial = true;
  file = movie.slice(0, 100000);
  expect(
    (await videoFile({infoHash: 'x'}, 'http://127.0.0.1:1/t', signal)).hash,
  ).toBeUndefined();
});

it('tells subtitle add-ons which file is playing', async () => {
  const describe = async () => ({hash: 'ab', size: 9, filename: 'A & B.mkv'});
  await subtitles([addon], 'movie', 'tt1', describe);
  expect(asked).toEqual([
    'https://subs.example/subtitles/movie/tt1/videoHash=ab&videoSize=9&filename=A%20%26%20B.mkv.json',
  ]);
});

it('asks the old way when an add-on does not know the new address', async () => {
  const found = {id: '1', url: 'https://subs.example/1.srt', lang: 'eng'};
  answer = (to) =>
    to === plain
      ? {ok: true, json: async () => ({subtitles: [found]})}
      : {ok: false, status: 404};
  const describe = async () => ({hash: 'ab'});
  expect(await subtitles([addon], 'movie', 'tt1', describe)).toEqual([
    {...found, provider: 'Subs'},
  ]);
  expect(asked).toHaveLength(2);
  // An add-on that is down is not asked twice.
  asked = [];
  answer = () => {
    throw new Error('Network request failed');
  };
  await expect(subtitles([addon], 'movie', 'tt1', describe)).rejects.toThrow();
  expect(asked).toHaveLength(1);
});

it('still asks when the file cannot be described, and reads nothing without subtitle add-ons', async () => {
  const describe = jest.fn().mockRejectedValue(new Error('gone'));
  await subtitles([addon], 'movie', 'tt1', describe);
  expect(asked).toEqual([plain]);
  await subtitles([], 'movie', 'tt1', describe);
  expect(describe).toHaveBeenCalledTimes(1);
});
