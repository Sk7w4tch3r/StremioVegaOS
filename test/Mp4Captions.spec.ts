/* global globalThis */
import {movieTextTracks, sampleAt, sampleText} from '../src/api/mp4Captions';
declare const __dirname: string;
const fixture: Uint8Array = require('fs').readFileSync(
  require('path').join(__dirname, 'fixtures', 'timed-text.mp4'),
);

it('finds English timed text in an MP4 and reads only the selected cue range', async () => {
  const original = globalThis.XMLHttpRequest;
  const requests: string[] = [];
  class RangeRequest {
    readyState = 0;
    status = 206;
    range = '';
    start = 0;
    end = 0;
    response?: ArrayBuffer;
    onreadystatechange = () => {};
    onload = () => {};
    onloadend = () => {};
    open() {}
    setRequestHeader(_name: string, value: string) {
      this.range = value;
    }
    getResponseHeader() {
      return 'bytes ' + this.start + '-' + this.end + '/' + fixture.length;
    }
    send() {
      const match = /^bytes=(\d+)-(\d+)$/.exec(this.range)!;
      this.start = +match[1];
      this.end = Math.min(+match[2], fixture.length - 1);
      requests.push(this.range);
      this.readyState = 2;
      this.onreadystatechange();
      this.response = Uint8Array.from(
        fixture.subarray(this.start, this.end + 1),
      ).buffer;
      this.onload();
      this.onloadend();
    }
  }
  globalThis.XMLHttpRequest = RangeRequest as unknown as typeof XMLHttpRequest;
  try {
    const url = 'https://example.org/movie.mp4',
      signal = new AbortController().signal;
    const [track] = await movieTextTracks(url, signal);
    expect(track.language).toBe('eng');
    expect(track.samples).toHaveLength(2);
    const second = sampleAt(track, 80)!;
    expect(await sampleText(url, second, signal)).toBe(
      'Second embedded caption',
    );
    expect(await sampleText(url, second, signal)).toBe(
      'Second embedded caption',
    );
    expect(requests).toHaveLength(2);
    expect(await sampleText(url, sampleAt(track, 79.9)!, signal)).toBe(
      'First embedded caption',
    );
    expect(sampleAt(track, 300)).toBeUndefined();
  } finally {
    globalThis.XMLHttpRequest = original;
  }
});
