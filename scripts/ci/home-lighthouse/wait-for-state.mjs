import { setTimeout as sleep } from "node:timers/promises";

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
    if (html.includes(`data-home-state="${state}"`)) return;
    await wait(pollMs);
  }
  throw new Error(`the home page did not show the ${state} state within ${timeoutMs / 1000}s`);
}
