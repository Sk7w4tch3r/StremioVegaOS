import type {ITimeValue} from '@amazon-devices/kepler-media-controls';
import {KeplerMediaControlHandler} from '@amazon-devices/react-native-w3cmedia';

export type SkipCommands = {
  /** Without `seconds`, the length chosen in Settings applies. */
  skip: (direction: 1 | -1, seconds?: number) => void;
  seekTo: (seconds: number) => void;
};

const seconds = (value: ITimeValue) =>
  (value.seconds || 0) + (value.nanoseconds || 0) / 1e9;

/**
 * Sends the TV's own skip commands (remote buttons and voice) to our player.
 * Left alone, the media library skips by itself, next to the skip the app makes
 * for the same button. Play, pause and everything else stay with the library.
 */
export function skipControls(commands: () => SkipCommands) {
  // The library comes from the TV, so an older one may not offer this class.
  if (typeof KeplerMediaControlHandler !== 'function') return undefined;
  class SkipControls extends KeplerMediaControlHandler {
    async handleFastForward() {
      commands().skip(1);
    }
    async handleRewind() {
      commands().skip(-1);
    }
    async handleSkipForward(delta: ITimeValue) {
      commands().skip(1, seconds(delta) || undefined);
    }
    async handleSkipBackward(delta: ITimeValue) {
      commands().skip(-1, seconds(delta) || undefined);
    }
    async handleSeek(position: ITimeValue) {
      commands().seekTo(seconds(position));
    }
  }
  return new SkipControls();
}
