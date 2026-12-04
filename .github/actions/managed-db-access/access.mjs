import { addressRules, planAdd, planRemoval, toWriteRule } from "./rules.mjs";

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function settle({ settleMs, sleep, random }) {
  return sleep(settleMs + Math.floor(random() * 1000));
}

/**
 * read -> write -> wait -> re-read -> retry on a lost update.
 * Returns the UUIDs of this run's rules (empty when nothing was written).
 */
export async function openAccess({
  client,
  clusterId,
  address,
  attempts = 3,
  settleMs = 3000,
  sleep = defaultSleep,
  random = Math.random,
}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const rules = await client.getRules(clusterId);
    if (rules === null) throw new Error("unavailable");
    const plan = planAdd(rules, address);
    if (plan.action === "skip") return [];
    if (plan.action === "refuse") throw new Error("unavailable");
    if (plan.action === "present") return [];
    await client.putRules(clusterId, plan.next.map(toWriteRule));
    await settle({ settleMs, sleep, random });
    const verified = await client.getRules(clusterId);
    const mine = verified ? addressRules(verified, address) : [];
    if (mine.length > 0) return mine.map((rule) => rule.uuid).filter(Boolean);
  }
  throw new Error("unavailable");
}

/**
 * Remove only this run's rules, with the same read-write-verify loop.
 * A missing cluster or nothing to remove is success. Never writes an empty list.
 */
export async function closeAccess({
  client,
  clusterId,
  uuids,
  addresses,
  attempts = 3,
  settleMs = 3000,
  sleep = defaultSleep,
  random = Math.random,
}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const rules = await client.getRules(clusterId);
    if (rules === null) return;
    const plan = planRemoval(rules, { uuids, addresses });
    if (plan.action === "none") return;
    if (plan.action === "refuse") throw new Error("incomplete");
    await client.putRules(clusterId, plan.next.map(toWriteRule));
    await settle({ settleMs, sleep, random });
    const verified = await client.getRules(clusterId);
    if (verified === null || planRemoval(verified, { uuids, addresses }).action === "none") return;
  }
  throw new Error("incomplete");
}
