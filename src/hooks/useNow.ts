import { useSyncExternalStore } from 'react';

/**
 * Shared 1 Hz clock: a single interval drives every live duration badge,
 * instead of one timer per node/row.
 */
const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  listeners.add(cb);
  timer ??= setInterval(() => {
    now = Date.now();
    listeners.forEach((l) => l());
  }, 1_000);
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

export function useNow(enabled = true): number {
  return useSyncExternalStore(
    enabled ? subscribe : noopSubscribe,
    () => (enabled ? now : 0),
    () => 0,
  );
}

const noopSubscribe = () => () => {};
