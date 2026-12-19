/* global AbortSignal */
import {byteRange} from './mp4Captions';
import type {Stream, VideoFile} from './stremio';

const EDGE = 64 * 1024;
const WORD = 2 ** 32;

/** The OpenSubtitles hash: the file size plus its first and last 64 KB. */
export function openSubtitlesHash(
  size: number,
  first: ArrayBuffer,
  last: ArrayBuffer,
) {
  let low = size % WORD,
    high = Math.floor(size / WORD);
  for (const part of [first, last]) {
    const view = new DataView(part);
    for (let i = 0; i + 8 <= part.byteLength; i += 8) {
      low += view.getUint32(i, true);
      high += view.getUint32(i + 4, true);
      if (low >= WORD) {
        low -= WORD;
        high++;
      }
    }
  }
  const hex = (n: number) => n.toString(16).padStart(8, '0');
  return hex(high % WORD) + hex(low);
}

function nameFrom(url?: string) {
  const last = (url || '').split(/[?#]/)[0].split('/').pop() || '';
  if (!/\.(?:mp4|m4v|mkv|avi|webm|mov|ts)$/i.test(last)) return undefined;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * Describes the file being played for subtitle add-ons. The add-on that gave the
 * source may say it all; otherwise two small reads of the file are enough.
 */
export async function videoFile(
  stream: Stream,
  url: string,
  signal: AbortSignal,
): Promise<VideoFile> {
  const {videoHash, videoSize, filename} = stream.behaviorHints || {};
  const file: VideoFile = {
    hash: videoHash || undefined,
    size: Number(videoSize) > 0 ? Number(videoSize) : undefined,
    filename: filename || nameFrom(stream.url),
  };
  if ((file.hash && file.size) || !/^https?:/i.test(url)) return file;
  try {
    const first = await byteRange(url, 0, EDGE, signal);
    if (!(first.total >= 2 * EDGE)) return file;
    const last = await byteRange(url, first.total - EDGE, EDGE, signal);
    if (first.data.byteLength + last.data.byteLength !== 2 * EDGE) return file;
    return {
      ...file,
      hash: file.hash || openSubtitlesHash(first.total, first.data, last.data),
      size: file.size || first.total,
    };
  } catch {
    // The source may not allow partial reads. Ask with what is known.
    return file;
  }
}
