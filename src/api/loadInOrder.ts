/**
 * Loads many lists a few at a time and shows them in their given order.
 * An entry that takes longer than `patience` stops holding up the others and is
 * shown at the end when it arrives, so nothing already on screen moves.
 * Returns a function that stops it.
 */
export function loadInOrder<T, R>(
  entries: T[],
  {
    known,
    doubtful,
    load,
    show,
    done,
    parallel,
    patience,
  }: {
    /** An answer that is already available, or undefined. */
    known?: (entry: T) => R | null | undefined;
    /** True when an entry should not hold up the others, even briefly. */
    doubtful?: (entry: T) => boolean;
    /** Resolves to null when there is nothing to show. */
    load: (entry: T) => Promise<R | null>;
    show: (ready: R[]) => void;
    done: () => void;
    parallel: number;
    patience: number;
  },
) {
  const answers = new Map<number, R | null>();
  const late = new Set<number>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let next = 0;
  let started = 0;
  let active = 0;
  let waiting = entries.length;
  let finished = false;
  let stopped = false;

  function request(i: number) {
    let holdsSlot = true;
    active++;
    const release = () => {
      if (holdsSlot) active--;
      holdsSlot = false;
    };
    const giveWay = () => {
      late.add(i);
      release();
    };
    const timer = setTimeout(() => {
      timers.delete(timer);
      giveWay();
      advance();
    }, patience);
    timers.add(timer);
    if (doubtful?.(entries[i])) giveWay();
    load(entries[i])
      .catch(() => null)
      .then((answer) => {
        if (stopped) return;
        clearTimeout(timer);
        timers.delete(timer);
        release();
        waiting--;
        if (i >= next) answers.set(i, answer);
        else if (answer !== null) show([answer]);
        advance();
      });
  }
  function advance() {
    while (active < parallel && started < entries.length) {
      const i = started++;
      const answer = known?.(entries[i]);
      if (answer === undefined) request(i);
      else {
        answers.set(i, answer);
        waiting--;
      }
    }
    const ready: R[] = [];
    while (next < started && (answers.has(next) || late.has(next))) {
      const answer = answers.get(next);
      if (answer !== undefined && answer !== null) ready.push(answer);
      answers.delete(next++);
    }
    if (ready.length) show(ready);
    if (!waiting && !finished) {
      finished = true;
      done();
    }
  }
  advance();
  return () => {
    stopped = true;
    timers.forEach(clearTimeout);
    timers.clear();
  };
}
