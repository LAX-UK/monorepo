/**
 * Switches to each state and measures it, collecting what went wrong instead of stopping, so one
 * state that cannot be reached never hides the others. `switchTo(state)` makes the page show the
 * state and `measure(state, profile)` returns whether it is inside the budget. Failures read
 * "<state>: did not reach state (<why>)" or "<state>/<profile>: over the speed budget".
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
      if (!measure(state, profile)) failures.push(`${state}/${profile}: over the speed budget`);
    }
  }
  return failures;
}
