/**
 * Cookie names for CI probes and browser checks that run against a deployed environment.
 *
 * The same rule as `cookieName` in `@auction/identity-contracts/cookie-names` (a `__Secure-` or
 * `__Host-` marker stays first, then `COOKIE_NAME_PREFIX`, then the name), written out here because
 * these scripts run as plain Node without building the workspace. `cookie-name-prefix.test.mjs`
 * pins the two to the same examples. Unset or empty means no prefix.
 */

/** Same pattern as `COOKIE_NAME_PREFIX_PATTERN`: letters, digits and hyphens, ending in a hyphen. */
const PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*-$/;

/** The prefix exactly as typed. Throws when it is set and invalid, like the services do. */
export function cookieNamePrefix(env = process.env) {
  const value = env.COOKIE_NAME_PREFIX ?? "";
  if (value !== "" && !PREFIX_PATTERN.test(value)) {
    throw new Error(
      `Invalid COOKIE_NAME_PREFIX "${value}": use letters, digits and hyphens, ending with a hyphen (for example "lax-test-").`,
    );
  }
  return value;
}

/** `name` under the environment's prefix, marker first: `__Host-lax_x` becomes `__Host-lax-test-lax_x`. */
export function cookieName(name, env = process.env) {
  const prefix = cookieNamePrefix(env);
  return prefix ? name.replace(/^(__(?:Secure|Host)-)?/, `$1${prefix}`) : name;
}

/** Matches `name` as the environment names it, with or without a `__Host-` marker. */
export function hostCookieNamePattern(name, env = process.env) {
  const escaped = cookieName(name, env).replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
  return new RegExp(`^(?:__Host-)?${escaped}$`);
}
