// Pure rule-set logic. No I/O, no logging.

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

export function isIPv4(value) {
  return typeof value === "string" && IPV4.test(value);
}

/** An address with any trailing /32 removed, so `x` and `x/32` compare equal. */
export function normalizeAddress(value) {
  return typeof value === "string" ? value.replace(/\/32$/, "") : value;
}

export function sameAddress(ruleValue, address) {
  return typeof ruleValue === "string" && normalizeAddress(ruleValue) === normalizeAddress(address);
}

export function isAddressRule(rule) {
  return rule?.type === "ip_addr";
}

export function addressRules(rules, address) {
  return rules.filter((rule) => isAddressRule(rule) && sameAddress(rule.value, address));
}

/**
 * Decide what the main step does with the current rule set.
 * - empty: nothing restricts the cluster, so a lone address rule would only
 *   restrict it. No write.
 * - no `app` rule in a non-empty set: refuse.
 * - already present: no write.
 * - otherwise: the current set plus this run's address.
 */
export function planAdd(rules, address) {
  if (rules.length === 0) return { action: "skip" };
  if (!rules.some((rule) => rule.type === "app")) return { action: "refuse" };
  if (addressRules(rules, address).length > 0) return { action: "present" };
  return {
    action: "write",
    next: [...rules, { type: "ip_addr", value: normalizeAddress(address) }],
  };
}

/**
 * Compute the removal of the address rules for this run's address(es), read
 * fresh. Never produces an empty list.
 */
export function planRemoval(rules, { addresses = [] }) {
  const isOwn = (rule) =>
    isAddressRule(rule) && addresses.some((address) => sameAddress(rule.value, address));
  if (!rules.some(isOwn)) return { action: "none" };
  const next = rules.filter((rule) => !isOwn(rule));
  if (next.length === 0) return { action: "refuse" };
  return { action: "write", next };
}

/** Shape a rule for the replace-all write. */
export function toWriteRule(rule) {
  return rule.uuid
    ? { uuid: rule.uuid, type: rule.type, value: rule.value }
    : { type: rule.type, value: rule.value };
}
