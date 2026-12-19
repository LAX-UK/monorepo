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

/**
 * Any single private IPv4 host (10/8, 172.16/12, 192.168/16; optional /32), taken to be the app's
 * VPC egress address, which admits the app in place of the `app` rule on the private network. Any
 * private host counts, so this is a check against a misconfigured firewall, not proof of access.
 */
export function isPrivateHostRule(rule) {
  if (!isAddressRule(rule)) return false;
  const value = normalizeAddress(rule.value);
  if (!isIPv4(value)) return false;
  const [a, b] = value.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** The set looks like it admits the app: an `app` rule or a private host taken as its egress address. */
const admitsApp = (rules) => rules.some((rule) => rule.type === "app" || isPrivateHostRule(rule));

export function addressRules(rules, address) {
  return rules.filter((rule) => isAddressRule(rule) && sameAddress(rule.value, address));
}

/**
 * Decide what the main step does with the current rule set.
 * - empty: nothing restricts the cluster, so a lone address rule would only
 *   restrict it. No write.
 * - a non-empty set that admits no app (no `app` rule and no private egress address): refuse.
 * - already present: no write.
 * - otherwise: the current set plus this run's address.
 */
export function planAdd(rules, address) {
  if (rules.length === 0) return { action: "skip" };
  if (!admitsApp(rules)) return { action: "refuse" };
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
