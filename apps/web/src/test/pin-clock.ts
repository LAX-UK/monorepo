import { afterEach, beforeEach, vi } from "vitest";

/**
 * Holds `Date` at a fixed instant for every test in the file (or `describe`) that calls it.
 * Dates drop their year when it is the current one, so a test with dated fixtures has to say
 * what "now" is. Only `Date` is faked; timers keep running for `waitFor` and user events.
 */
export function pinClock(now: string): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}
