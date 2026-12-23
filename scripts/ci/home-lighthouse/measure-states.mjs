/**
 * Switches to each state and measures it, collecting what went wrong instead of stopping, so one
 * state that cannot be reached never hides the others. `switchTo(state)` makes the page show the
 * state and `measure(state, profile)` resolves to the problems it found (empty when the pair is
 * clean). Failures read "<state>: did not reach state (<why>)" or "<state>/<profile>: <problem>",
 * for example "over the speed budget" or "state changed during measurement (...)".
 */
export async function measureStates({ states, profiles, switchTo, measure, log = console.log }) {
  const failures = [];
  for (const state of states) {
    try {
      await switchTo(state);
    } catch (err) {
      failures.push(`${state}: did not reach state (${err.message})`);
      log(`Skipping ${state}: ${err.message}`);
      continue;
    }
    for (const profile of profiles) {
      for (const problem of await measure(state, profile)) {
        failures.push(`${state}/${profile}: ${problem}`);
      }
    }
  }
  return failures;
}
