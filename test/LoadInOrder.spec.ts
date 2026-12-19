import {loadInOrder} from '../src/api/loadInOrder';
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
type Item = {name: string; ms: number; result?: 'fail' | 'nothing' | 'known'};
function run(items: Item[], parallel = 4) {
  const shown: string[] = [];
  const asked: string[] = [];
  const done = jest.fn();
  const stop = loadInOrder<Item, string>(items, {
    parallel,
    patience: 2000,
    known: (i) => (i.result === 'known' ? i.name : undefined),
    load: (i) => {
      asked.push(i.name);
      return new Promise((resolve, reject) =>
        setTimeout(
          () =>
            i.result === 'fail'
              ? reject(new Error('offline'))
              : resolve(i.result === 'nothing' ? null : i.name),
          i.ms,
        ),
      );
    },
    show: (ready) => shown.push(...ready),
    done,
  });
  return {shown, asked, done, stop};
}
const at = (ms: number) => jest.advanceTimersByTimeAsync(ms);

it('keeps the given order when answers arrive out of order', async () => {
  const r = run([
    {name: 'a', ms: 900},
    {name: 'b', ms: 100},
    {name: 'c', ms: 500},
  ]);
  await at(600);
  expect(r.shown).toEqual([]);
  await at(400);
  expect(r.shown).toEqual(['a', 'b', 'c']);
  expect(r.done).toHaveBeenCalledTimes(1);
});

it('moves on from a slow entry and adds it at the end', async () => {
  const r = run([
    {name: 'slow', ms: 9000},
    {name: 'b', ms: 100},
    {name: 'c', ms: 100},
  ]);
  await at(1900);
  expect(r.shown).toEqual([]);
  await at(200);
  expect(r.shown).toEqual(['b', 'c']);
  expect(r.done).not.toHaveBeenCalled();
  await at(7000);
  expect(r.shown).toEqual(['b', 'c', 'slow']);
  expect(r.done).toHaveBeenCalledTimes(1);
});

it('gives the place of a slow entry to the next one', async () => {
  const r = run(
    [
      {name: 'x', ms: 15000, result: 'fail'},
      {name: 'y', ms: 15000, result: 'fail'},
      {name: 'a', ms: 100},
      {name: 'b', ms: 100},
    ],
    2,
  );
  await at(1000);
  expect(r.asked).toEqual(['x', 'y']);
  await at(1300);
  expect(r.shown).toEqual(['a', 'b']);
  await at(13000);
  expect(r.shown).toEqual(['a', 'b']);
  expect(r.done).toHaveBeenCalledTimes(1);
});

it('never asks for more than its share at once', async () => {
  const r = run(
    Array.from({length: 10}, (_, i) => ({name: String(i), ms: 100})),
    4,
  );
  expect(r.asked).toHaveLength(4);
  await at(150);
  expect(r.asked).toHaveLength(8);
  await at(200);
  expect(r.shown).toEqual([...'0123456789']);
});

it('shows known answers immediately and finishes once', async () => {
  const r = run([
    {name: 'a', ms: 0, result: 'known'},
    {name: 'b', ms: 0, result: 'known'},
  ]);
  expect(r.shown).toEqual(['a', 'b']);
  expect(r.asked).toEqual([]);
  expect(r.done).toHaveBeenCalledTimes(1);
  const none = run([]);
  expect(none.done).toHaveBeenCalledTimes(1);
  const empty = run([{name: 'a', ms: 10, result: 'nothing'}]);
  await at(20);
  expect(empty.shown).toEqual([]);
  expect(empty.done).toHaveBeenCalledTimes(1);
});

it('does nothing after it is stopped', async () => {
  const r = run(
    [
      {name: 'a', ms: 100},
      {name: 'b', ms: 5000},
    ],
    1,
  );
  r.stop();
  await at(20000);
  expect(r.shown).toEqual([]);
  expect(r.asked).toEqual(['a']);
  expect(r.done).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

it('does not wait at all for an entry that failed before', async () => {
  const shown: string[] = [];
  loadInOrder<string, string>(['bad', 'good'], {
    parallel: 1,
    patience: 2000,
    known: (name) => (name === 'good' ? name : undefined),
    doubtful: (name) => name === 'bad',
    load: (name) => new Promise((r) => setTimeout(() => r(name), 500)),
    show: (ready) => shown.push(...ready),
    done: () => shown.push('done'),
  });
  expect(shown).toEqual(['good']);
  await at(600);
  expect(shown).toEqual(['good', 'bad', 'done']);
});
