import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {Player} from '../src/screens/Player';
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async () => [],
}));
type Key = {eventType: string; eventKeyAction: number};
let mockRemote: (key: Key) => void;
type Handler = Record<string, (...args: unknown[]) => Promise<void>> & {
  mediaPlayer?: typeof mockVideo;
};
let mockHandler: Handler | undefined;
// A player that needs `lag` ms to land, like a stream that has to buffer.
const mockState = {
  time: 100,
  lag: 0,
  ignore: false,
  short: 0,
  seeks: [] as number[],
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
};
const mockVideo = {
  duration: 6000,
  readyState: 4,
  paused: false,
  volume: 1,
  playbackRate: 1,
  seeking: false,
  get currentTime() {
    return mockState.time;
  },
  set currentTime(target: number) {
    mockState.seeks.push(target);
    if (mockState.ignore) return;
    mockVideo.seeking = true;
    if (mockState.timer) clearTimeout(mockState.timer);
    mockState.timer = setTimeout(() => {
      mockVideo.seeking = false;
      mockState.time = target - mockState.short;
    }, mockState.lag);
  },
};
jest.mock('@amazon-devices/react-native-kepler', () => ({
  useComponentInstance: () => ({id: 'test-player'}),
  TVFocusGuideView: require('react-native').View,
  useTVEventHandler: (handler: typeof mockRemote) => {
    mockRemote = handler;
  },
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => {
  // The same defaults as MediaControlHandler in react-native-w3cmedia 2.3.5.
  class KeplerMediaControlHandler {
    mediaPlayer?: typeof mockVideo;
    async handleFastForward() {
      this.mediaPlayer!.currentTime += 10;
    }
    async handleRewind() {
      this.mediaPlayer!.currentTime -= 10;
    }
    async handleSkipForward(delta: {seconds: number}) {
      this.mediaPlayer!.currentTime += delta.seconds;
    }
    async handleSkipBackward(delta: {seconds: number}) {
      this.mediaPlayer!.currentTime -= delta.seconds;
    }
    async handleSeek(position: {seconds: number}) {
      this.mediaPlayer!.currentTime = position.seconds;
    }
  }
  return {
    KeplerMediaControlHandler,
    Video: require('react').forwardRef(
      (
        props: {overrideMediaControlHandler?: Handler},
        ref: React.Ref<unknown>,
      ) => {
        const {useImperativeHandle, useEffect} = require('react');
        useImperativeHandle(ref, () => mockVideo);
        useEffect(() => {
          mockHandler = (props.overrideMediaControlHandler ||
            new KeplerMediaControlHandler()) as Handler;
          mockHandler.mediaPlayer = mockVideo;
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);
        return null;
      },
    ),
  };
});
jest.mock('@amazon-devices/torrentengine', () => ({TorrentEngine: {}}));
let screen: ReturnType<typeof render>;
let focuses = true;
let focused = false;
// The TV moves focus to the timeline shortly after the controls appear.
function focusTimeline() {
  const timeline = screen.queryByLabelText('Playback position');
  if (!timeline) focused = false;
  else if (focuses && !focused) {
    focused = true;
    fireEvent(timeline, 'focus');
  }
}
// In small steps, so each render can start its own timers as on the TV.
function wait(ms: number) {
  for (let passed = 0; passed < ms; passed += 50) {
    act(() => jest.advanceTimersByTime(50));
    focusTimeline();
  }
}
const key = (eventType: string, eventKeyAction: number) =>
  act(() => mockRemote({eventType, eventKeyAction}));
const tap = (name: string) => {
  key(name, 0);
  key(name, 1);
};
function open(initialTime = 0, settle = true) {
  screen = render(
    <Player
      stream={{url: 'https://example.org/film.mkv'}}
      initialTime={initialTime}
      back={() => {}}
    />,
  );
  if (!settle) return;
  wait(9000);
  // The controls have hidden themselves, as while watching.
  expect(screen.queryByLabelText('Back')).toBeNull();
}
beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(mockState, {time: 100, lag: 0, ignore: false, short: 0});
  mockState.seeks = [];
  mockVideo.seeking = false;
  focuses = true;
  focused = false;
});
afterEach(() => {
  screen.unmount();
  jest.useRealTimers();
});

it.each([
  ['forward', 'handleFastForward', 110, true],
  ['forward', 'handleFastForward', 110, false],
  ['rewind', 'handleRewind', 90, true],
  ['rewind', 'handleRewind', 90, false],
])(
  'skips once for one press of %s (%s, to %d, player first = %s)',
  (name, command, expected, playerFirst) => {
    open();
    // Fire TV gives one press to both the media session and the app.
    if (playerFirst) act(() => void mockHandler![command]());
    tap(name);
    if (!playerFirst) act(() => void mockHandler![command]());
    wait(3000);
    expect(mockState.time).toBe(expected);
    expect(mockState.seeks).toEqual([expected]);
  },
);

it('still follows voice commands, which have no key press', () => {
  open();
  act(() => void mockHandler!.handleFastForward());
  wait(3000);
  expect(mockState.time).toBe(110);
  act(() => void mockHandler!.handleSkipForward({seconds: 30, nanoseconds: 0}));
  wait(3000);
  expect(mockState.time).toBe(140);
  act(() => void mockHandler!.handleSeek({seconds: 600, nanoseconds: 0}));
  wait(3000);
  expect(mockState.time).toBe(600);
});

it('adds up presses made while the stream is still loading', () => {
  mockState.lag = 3000;
  open();
  for (let i = 0; i < 3; i++) {
    tap('right');
    wait(700);
  }
  wait(5000);
  expect(mockState.time).toBe(130);
});

it('counts a second press made before the timeline has focus', () => {
  focuses = false;
  open();
  tap('right');
  wait(200);
  tap('right');
  wait(3000);
  // Quick taps speed up slightly, so a little over 20 seconds.
  expect(mockState.time).toBeGreaterThanOrEqual(120);
  expect(mockState.time).toBeLessThan(121);
  expect(mockState.seeks).toHaveLength(1);
});

it('moves once, on release, when the button is held', () => {
  mockState.lag = 1500;
  open();
  key('right', 0);
  wait(500);
  for (let i = 0; i < 20; i++) {
    key('right', 0);
    wait(80);
  }
  expect(mockState.seeks).toEqual([]);
  key('right', 1);
  wait(4000);
  expect(mockState.seeks).toHaveLength(1);
  // 21 steps of at least 10 seconds, growing while held.
  expect(mockState.time).toBeGreaterThan(310);
});

it('moves even if the release is never reported', () => {
  open();
  key('right', 0);
  wait(3000);
  expect(mockState.time).toBe(110);
});

it('keeps showing the chosen time until the stream gets there', () => {
  mockState.lag = 4000;
  open();
  tap('right');
  wait(2500);
  expect(screen.getByText('00:01:50')).toBeTruthy();
  expect(screen.getByText(/Skipping to 00:01:50/)).toBeTruthy();
  wait(4000);
  expect(screen.queryByText(/Skipping to/)).toBeNull();
});

it('retries a long skip that had no effect, then says so', () => {
  mockState.ignore = true;
  open();
  act(() => void mockHandler!.handleSeek({seconds: 3000, nanoseconds: 0}));
  wait(8000);
  expect(mockState.seeks.length).toBeGreaterThan(1);
  wait(9000);
  expect(mockState.seeks).toEqual([3000, 3000, 3000]);
  expect(screen.getByText(/did not skip/)).toBeTruthy();
  wait(20000);
  expect(mockState.seeks).toHaveLength(3);
  expect(screen.queryByText(/did not skip/)).toBeNull();
});

it('accepts a stream that lands a little early without skipping again', () => {
  mockState.short = 8;
  open();
  tap('right');
  wait(15000);
  expect(mockState.seeks).toEqual([110]);
  expect(screen.queryByText(/did not skip|Skipping to/)).toBeNull();
});

it('skips from the saved position while it is still being restored', () => {
  mockState.time = 1;
  mockState.ignore = true;
  open(3000, false);
  wait(2000);
  mockState.ignore = false;
  tap('forward');
  wait(3000);
  expect(mockState.time).toBe(3010);
});
