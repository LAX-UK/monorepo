import { setTimeout as sleep } from "node:timers/promises";

/** The state the sections wrapper names (`data-home-state`), or "none" when it names none. */
export function homeStateIn(html) {
  return /data-home-state="([A-Za-z]+)"/.exec(html)?.[1] ?? "none";
}

/**
 * Polls the home page until it names `state` on the sections wrapper (`data-home-state`).
 * That wrapper renders nothing when no section has content, so a state with nothing to show
 * never carries the attribute and times out here.
 */
export async function waitForState(
  state,
  { baseUrl, timeoutMs = 30_000, pollMs = 1_000, fetchImpl = fetch, wait = sleep },
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetchImpl(`${baseUrl}/`).catch(() => null);
    const html = res?.ok ? await res.text() : "";
    if (html.includes(`data-home-state="${state}"`)) return html;
    await wait(pollMs);
  }
  throw new Error(`the home page did not show the ${state} state within ${timeoutMs / 1000}s`);
}

/**
 * Reads the page's state every `pollMs` until `stop()` is called, so a measurement can prove the
 * state held for its whole length. `stop()` resolves to every reading, in order, with its time.
 */
export function watchState({ baseUrl, pollMs = 2_000, fetchImpl = fetch, wait = sleep }) {
  const readings = [];
  let stopped = false;
  const loop = (async () => {
    while (!stopped) {
      const res = await fetchImpl(`${baseUrl}/`).catch(() => null);
      const state = res?.ok ? homeStateIn(await res.text()) : `HTTP ${res?.status ?? "error"}`;
      readings.push({ at: new Date().toISOString(), state });
      if (!stopped) await wait(pollMs);
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      return readings;
    },
  };
}

/** The readings that are not `state`; empty when the state held throughout. */
export function driftFrom(state, readings) {
  return readings.filter((reading) => reading.state !== state);
}
