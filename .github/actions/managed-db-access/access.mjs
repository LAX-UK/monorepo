import { isRetryable } from "./firewall-client.mjs";
import { addressRules, planAdd, planRemoval, toWriteRule } from "./rules.mjs";

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Margin over the settle wait so slow API calls do not push a step past the floor.
export const FLOOR_EXTRA_MS = 4000;

export const floorMs = (settleMs) => settleMs + FLOOR_EXTRA_MS;

/**
 * Run a step and finish no earlier than `floor` ms after it started, on every
 * path (success or failure), so step duration does not depend on what was done.
 */
export async function withFloor(task, { floor, now = Date.now, sleep = realSleep }) {
  const startedAt = now();
  try {
    return await task();
  } finally {
    const remaining = floor - (now() - startedAt);
    if (remaining > 0) await sleep(remaining);
  }
}

/**
 * One shape for every path: read, write or read again, wait, re-read, confirm. Every
 * attempt makes the same three requests, so a slow API cannot tell the writing path apart.
 * `plan(rules)` returns { next, confirm(verified), fail }. Transient API
 * failures (429, 5xx, network) retry inside the attempt budget.
 */
async function converge({ client, clusterId, plan, attempts, settleMs, sleep, random }) {
  const pause = () => sleep(settleMs + Math.floor(random() * 1000));
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const step = plan(await client.getRules(clusterId));
      if (step.next) await client.putRules(clusterId, step.next.map(toWriteRule));
      else await client.getRules(clusterId);
      await pause();
      const verified = await client.getRules(clusterId);
      if (step.fail) throw new Error("unavailable");
      if (step.confirm(verified)) return;
    } catch (error) {
      if (!isRetryable(error) || attempt === attempts) throw error;
      await pause();
    }
  }
  throw new Error("unavailable");
}

const done = { next: null, confirm: () => true };
const refused = { next: null, fail: true };

/**
 * Add this run's address rule when appropriate; verify; retry on a lost update. A missing
 * cluster, like an empty rule set, has nothing to open and is a no-op success.
 */
export function openAccess({
  client,
  clusterId,
  address,
  attempts = 3,
  settleMs = 3000,
  sleep = realSleep,
  random = Math.random,
}) {
  const plan = (rules) => {
    if (rules === null) return done;
    const decision = planAdd(rules, address);
    if (decision.action === "refuse") return refused;
    if (decision.action !== "write") return done;
    return {
      next: decision.next,
      confirm: (verified) => verified === null || addressRules(verified, address).length > 0,
    };
  };
  return converge({ client, clusterId, plan, attempts, settleMs, sleep, random });
}

/**
 * Remove the address rules for this run, read fresh. A missing cluster or
 * nothing to remove is success. Never writes an empty list.
 */
export function closeAccess({
  client,
  clusterId,
  addresses,
  attempts = 3,
  settleMs = 3000,
  sleep = realSleep,
  random = Math.random,
}) {
  const plan = (rules) => {
    if (rules === null) return done;
    const decision = planRemoval(rules, { addresses });
    if (decision.action === "refuse") return refused;
    if (decision.action !== "write") return done;
    return {
      next: decision.next,
      confirm: (verified) =>
        verified === null || planRemoval(verified, { addresses }).action === "none",
    };
  };
  return converge({ client, clusterId, plan, attempts, settleMs, sleep, random });
}
