import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {Player} from '../src/screens/Player';
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  multiGet: async () => [],
}));
let mockRemote: (key: {eventType: string; eventKeyAction: number}) => void;
let mockVideoEvents: {
  mediaControlFocus: {id: string};
  onTimeUpdate: () => void;
  onEnded: () => void;
  onPlaying: () => void;
  onPause: () => void;
};
const mockVideo = {
  currentTime: 25,
  duration: 120,
  readyState: 4,
  paused: true,
  volume: 1,
};
jest.mock('@amazon-devices/react-native-kepler', () => ({
  useComponentInstance: () => ({id: 'test-player'}),
  TVFocusGuideView: require('react-native').View,
  useTVEventHandler: (handler: typeof mockRemote) => {
    mockRemote = handler;
  },
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  Video: require('react').forwardRef(
    (props: typeof mockVideoEvents, ref: React.Ref<unknown>) => {
      mockVideoEvents = props;
      require('react').useImperativeHandle(ref, () => mockVideo);
      return null;
    },
  ),
}));
jest.mock('@amazon-devices/torrentengine', () => ({TorrentEngine: {}}));
it('scrubs directly on the timeline, commits once after repeated taps, and stays paused', () => {
  jest.useFakeTimers();
  const screen = render(
    <Player stream={{url: 'https://example.org/sample.mp4'}} back={() => {}} />,
  );
  try {
    fireEvent(screen.getByLabelText('Playback position'), 'focus');
    act(() => {
      mockRemote({eventType: 'right', eventKeyAction: 0});
      mockRemote({eventType: 'right', eventKeyAction: 1});
    });
    expect(mockVideo.currentTime).toBe(25);
    act(() => {
      jest.advanceTimersByTime(450);
    });
    expect(mockVideo.currentTime).toBe(35);
    act(() => {
      mockRemote({eventType: 'left', eventKeyAction: 0});
      mockRemote({eventType: 'left', eventKeyAction: 1});
      jest.advanceTimersByTime(500);
    });
    expect(mockVideo.currentTime).toBe(25);
    expect(mockVideo.paused).toBe(true);
  } finally {
    screen.unmount();
    jest.useRealTimers();
  }
});

it.each([true, false])(
  'advances once unless the viewer cancels the countdown (cancel = %s)',
  (cancel) => {
    const next = jest.fn(),
      back = jest.fn(),
      record = jest.fn();
    const screen = render(
      <Player
        stream={{url: 'https://example.org/sample.mp4'}}
        back={back}
        onPosition={record}
        episodes={[
          {id: 'one', title: 'One', season: 1, episode: 1},
          {id: 'two', title: 'Two', season: 1, episode: 2},
        ]}
        episodeId="one"
        onEpisode={next}
      />,
    );
    try {
      mockVideo.currentTime = 116;
      mockVideo.paused = false;
      act(() => mockVideoEvents.onTimeUpdate());
      const button = screen.getByText('Cancel autoplay');
      if (cancel) fireEvent.press(button);
      act(() => {
        mockVideoEvents.onEnded();
        mockVideoEvents.onEnded();
      });
      expect(next).toHaveBeenCalledTimes(cancel ? 0 : 1);
      expect(back).toHaveBeenCalledTimes(cancel ? 1 : 0);
      if (!cancel) expect(next).toHaveBeenCalledWith('two', true);
      expect(record.mock.calls.filter((call) => call[2] === true)).toEqual([
        [0, 120, true],
      ]);
    } finally {
      screen.unmount();
      mockVideo.currentTime = 25;
      mockVideo.paused = true;
    }
  },
);

it('keeps the original bookmark across short initial durations, ignored seeks and buffering', () => {
  jest.useFakeTimers();
  let clock = 0;
  let accept = false;
  const seek = jest.fn((target: number) => {
    if (accept) clock = target;
  });
  const record = jest.fn();
  const descriptor = Object.getOwnPropertyDescriptor(mockVideo, 'currentTime')!;
  Object.defineProperty(mockVideo, 'currentTime', {
    configurable: true,
    get: () => clock,
    set: seek,
  });
  mockVideo.duration = 45;
  mockVideo.readyState = 1;
  const screen = render(
    <Player
      stream={{url: 'https://example.org/episode.mkv'}}
      initialTime={3054}
      back={() => {}}
      onPosition={record}
    />,
  );
  try {
    act(() => mockVideoEvents.onTimeUpdate());
    expect(seek).not.toHaveBeenCalled();
    mockVideo.duration = 3616;
    mockVideo.readyState = 3;
    act(() => mockVideoEvents.onTimeUpdate());
    expect(seek).toHaveBeenCalledWith(3054);
    clock = 2;
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(seek).toHaveBeenCalledTimes(1);
    expect(record).not.toHaveBeenCalled();
    // A transient optimistic reading is insufficient to release the bookmark.
    clock = 3054;
    act(() => mockVideoEvents.onTimeUpdate());
    clock = 3;
    act(() => mockVideoEvents.onTimeUpdate());
    accept = true;
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(seek).toHaveBeenCalledTimes(2);
    clock = 3057;
    act(() => mockVideoEvents.onTimeUpdate());
    expect(record.mock.calls.every(([position]) => position >= 3051)).toBe(
      true,
    );
    expect(screen.queryByText(/Resuming at/)).toBeNull();
    screen.unmount();
    expect(record).toHaveBeenCalledWith(3057, 3616);
  } finally {
    Object.defineProperty(mockVideo, 'currentTime', descriptor);
    mockVideo.duration = 120;
    mockVideo.readyState = 4;
    jest.useRealTimers();
  }
});

it('preserves a bookmark on Back or end-of-stream when a source never reaches it', () => {
  jest.useFakeTimers();
  const record = jest.fn(),
    back = jest.fn(),
    switchSource = jest.fn();
  const stream = {url: 'https://example.org/short-preview.mp4'};
  const mp4 = {url: 'https://example.org/alternate.mp4', name: 'Other encode'};
  mockVideo.duration = 42;
  const screen = render(
    <Player
      stream={stream}
      streams={[stream, mp4]}
      initialTime={900}
      onStream={switchSource}
      onPosition={record}
      back={back}
    />,
  );
  try {
    act(() => {
      mockVideoEvents.onTimeUpdate();
      jest.advanceTimersByTime(16000);
      mockVideoEvents.onEnded();
    });
    expect(back).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Try another source at 00:15:00'));
    fireEvent.press(screen.getByText('MP4 · Other encode'));
    expect(switchSource).toHaveBeenCalledWith(mp4, 900);
    fireEvent.press(screen.getByText('Play from the beginning'));
    expect(switchSource).toHaveBeenCalledWith(stream, 0);
    screen.unmount();
    expect(record).not.toHaveBeenCalled();
  } finally {
    mockVideo.duration = 120;
    jest.useRealTimers();
  }
});

it.each([true, false])(
  'only automatically switches a Resume request to a same-provider MP4 once (automatic = %s)',
  (automatic) => {
    jest.useFakeTimers();
    const descriptor = Object.getOwnPropertyDescriptor(
      mockVideo,
      'currentTime',
    )!;
    Object.defineProperty(mockVideo, 'currentTime', {
      configurable: true,
      get: () => 1,
      set: () => {},
    });
    const current = {url: 'https://example.org/s.mkv', providerUrl: 'one'};
    const other = {url: 'https://example.org/s.mp4', providerUrl: 'two'};
    const replacement = {
      url: 'https://example.org/alternative.mp4',
      providerUrl: 'one',
    };
    const switchSource = jest.fn(),
      write = jest.fn();
    const screen = render(
      <Player
        stream={current}
        streams={[current, other, replacement]}
        autoResumeSource={automatic}
        initialTime={81}
        onStream={switchSource}
        onPosition={write}
        back={() => {}}
      />,
    );
    try {
      act(() => jest.advanceTimersByTime(30000));
      expect(switchSource).toHaveBeenCalledTimes(automatic ? 1 : 0);
      if (automatic) expect(switchSource).toHaveBeenCalledWith(replacement, 81);
      screen.unmount();
      expect(write).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(mockVideo, 'currentTime', descriptor);
      jest.useRealTimers();
    }
  },
);

it('delegates the transport key to the focused native player and reflects its pause and play events', () => {
  const screen = render(
    <Player
      stream={{url: 'https://example.org/episode.mp4'}}
      back={() => {}}
    />,
  );
  try {
    expect(mockVideoEvents.mediaControlFocus).toEqual({id: 'test-player'});
    act(() => {
      mockVideoEvents.onPlaying();
      mockRemote({eventType: 'playpause', eventKeyAction: 0});
      mockRemote({eventType: 'playpause', eventKeyAction: 1});
      mockVideoEvents.onPause();
    });
    expect(screen.getByLabelText('Play')).toBeTruthy();
    act(() => mockVideoEvents.onPlaying());
    expect(screen.getByLabelText('Pause')).toBeTruthy();
  } finally {
    screen.unmount();
  }
});
