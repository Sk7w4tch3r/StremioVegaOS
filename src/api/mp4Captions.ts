/* global AbortSignal */
type Sample = {
  start: number;
  end: number;
  offset: number;
  size: number;
  text?: string;
};
export type MovieTextTrack = {id: number; language: string; samples: Sample[]};

// Stop at headers if the server ignores Range. A subtitle lookup must never
// download a whole movie into the TV's JavaScript heap.
export function byteRange(
  url: string,
  start: number,
  size: number,
  signal: AbortSignal,
) {
  return new Promise<{data: ArrayBuffer; total: number}>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let total = NaN;
    const abort = () => request.abort();
    const fail = () => reject(new Error('Subtitle byte range unavailable.'));
    if (signal.aborted) {
      fail();
      return;
    }
    request.open('GET', url);
    request.responseType = 'arraybuffer';
    request.timeout = 10000;
    request.setRequestHeader(
      'Range',
      'bytes=' + start + '-' + (start + size - 1),
    );
    request.onreadystatechange = () => {
      if (request.readyState !== 2) return;
      const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(
        request.getResponseHeader('content-range') || '',
      );
      if (
        request.status !== 206 ||
        !range ||
        +range[1] !== start ||
        +range[2] >= start + size
      ) {
        fail();
        abort();
      } else total = Number(range[3]);
    };
    request.onload = () => {
      const data = request.response as ArrayBuffer;
      if (
        request.status === 206 &&
        data?.byteLength > 0 &&
        data.byteLength <= size
      )
        resolve({data, total});
      else fail();
    };
    request.onabort = request.onerror = request.ontimeout = fail;
    request.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort);
    request.send();
  });
}

const bytes = (...range: Parameters<typeof byteRange>) =>
  byteRange(...range).then((answer) => answer.data);

export async function movieTextTracks(
  url: string,
  signal: AbortSignal,
): Promise<MovieTextTrack[]> {
  const chunk = 128 * 1024;
  const first = await bytes(url, 0, chunk, signal);
  const type = String.fromCharCode(...new Uint8Array(first).slice(4, 8));
  if (type !== 'ftyp') return [];
  // Load the MP4 parser only for an ISO media file with no native text tracks.
  require('fast-text-encoding');
  const {createFile} = require('mp4box') as typeof import('mp4box');
  const file = createFile(false);
  let tracks: MovieTextTrack[] | undefined;
  file.onReady = (info) => {
    tracks = [];
    for (const track of info.tracks) {
      if (track.codec !== 'tx3g' || !track.timescale) continue;
      // A leading empty edit delays the track. The media edit specifies the
      // sample timestamp that corresponds to the beginning of that edit.
      let shift = 0;
      for (const edit of track.edits || []) {
        if (edit.media_time === -1)
          shift += edit.segment_duration / info.timescale;
        else {
          shift -= edit.media_time / track.timescale;
          break;
        }
      }
      const samples = file
        .getTrackSamplesInfo(track.id)
        .filter((s) => s.duration > 0 && s.size > 2 && s.size <= 65536 + 2)
        .map((s) => ({
          start: shift + s.cts / track.timescale,
          end: shift + (s.cts + s.duration) / track.timescale,
          offset: s.offset,
          size: s.size,
        }))
        .sort((a, b) => a.start - b.start);
      if (samples.length)
        tracks.push({id: track.id, language: track.language || 'und', samples});
    }
  };
  let offset = 0;
  for (let count = 0; count < 64; count++) {
    const data = offset === 0 ? first : await bytes(url, offset, chunk, signal);
    const buffer = Object.assign(data, {fileStart: offset});
    const next = file.appendBuffer(buffer);
    if (tracks) return tracks;
    if (
      !Number.isSafeInteger(next) ||
      next <= offset ||
      data.byteLength < chunk
    )
      break;
    offset = next;
  }
  return [];
}

export function sampleAt(track: MovieTextTrack | undefined, time: number) {
  if (!track) return;
  const samples = track.samples;
  let low = 0,
    high = samples.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (samples[mid].start <= time) low = mid + 1;
    else high = mid;
  }
  const sample = samples[low - 1];
  return sample && time < sample.end ? sample : undefined;
}

export async function sampleText(
  url: string,
  sample: Sample,
  signal: AbortSignal,
) {
  if (sample.text !== undefined) return sample.text;
  const data = new Uint8Array(
    await bytes(url, sample.offset, sample.size, signal),
  );
  const length = data[0] * 256 + data[1];
  if (length + 2 > data.length)
    throw new Error('Incomplete timed text sample.');
  const content = data.subarray(2, length + 2);
  let text = '';
  if (
    (content[0] === 0xfe && content[1] === 0xff) ||
    (content[0] === 0xff && content[1] === 0xfe)
  ) {
    const little = content[0] === 0xff;
    const view = new DataView(
      content.buffer,
      content.byteOffset,
      content.byteLength,
    );
    for (let index = 2; index + 1 < content.length; index += 2)
      text += String.fromCharCode(view.getUint16(index, little));
  } else {
    text = decodeURIComponent(
      Array.from(content, (b) => '%' + b.toString(16).padStart(2, '0')).join(
        '',
      ),
    );
  }
  sample.text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return sample.text;
}
