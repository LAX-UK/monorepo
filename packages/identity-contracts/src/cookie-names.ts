/**
 * The one place that decides what a first-party cookie is called.
 *
 * An environment (the test site) can share a registrable domain with live, so a browser that uses
 * both sends each side the other's cookies. Setting `COOKIE_NAME_PREFIX` (for example `lax-test-`)
 * puts every cookie the platform sets or reads under that prefix, so the two never share a name.
 * Left unset, every name is exactly what it always was.
 *
 * Next.js apps with browser code that reads cookies also set `NEXT_PUBLIC_COOKIE_NAME_PREFIX` to
 * the same value at build time; the browser bundle cannot see runtime variables. Setting both to
 * different values is an error (`assertCookieNamePrefix`, called at start-up). No app builds a cookie name on its own: it calls `cookieName`.
 *
 * Safe for browsers, the edge runtime and Node: it only reads `process.env`.
 */

/** Present in browsers only; the test below is a build-time constant in Next.js. */
declare const window: unknown;

/** Letters, digits and hyphens, ending in the hyphen that separates the prefix from the name. */
export const COOKIE_NAME_PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*-$/;

/** Better Auth's default `advanced.cookiePrefix`; names built from it are what live uses today. */
export const BETTER_AUTH_COOKIE_PREFIX = "better-auth";

/** The value as typed, checked. Empty or absent means no prefix (""); invalid throws. */
export function parseCookieNamePrefix(raw: string | null | undefined): string {
  const value = raw ?? "";
  if (value === "") return "";
  if (!COOKIE_NAME_PREFIX_PATTERN.test(value)) {
    throw new Error(
      `Invalid COOKIE_NAME_PREFIX "${value}": use letters, digits and hyphens, ending with a hyphen (for example "lax-test-").`,
    );
  }
  return value;
}

/**
 * The environment's cookie name prefix ("" when none is configured). Kept as small as it can be
 * because browser bundles carry it: the browser sees only the build-time twin (the
 * `typeof window` test is a build-time constant in Next.js, so the runtime variable and its
 * lookup are dropped from browser code), and nothing is validated here. `assertCookieNamePrefix`
 * does that once at start-up.
 */
export function cookieNamePrefix(): string {
  return (
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ||
    (typeof window === "undefined" ? process.env.COOKIE_NAME_PREFIX : "") ||
    ""
  );
}

/**
 * Start-up check for every service: throws when the configured value is invalid or when the
 * runtime and build-time values both exist and differ. Returns the prefix.
 */
export function assertCookieNamePrefix(): string {
  const build = parseCookieNamePrefix(process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX);
  const runtime = parseCookieNamePrefix(process.env.COOKIE_NAME_PREFIX);
  if (build !== "" && runtime !== "" && build !== runtime) {
    throw new Error(
      "NEXT_PUBLIC_COOKIE_NAME_PREFIX and COOKIE_NAME_PREFIX are both set and differ; use one value.",
    );
  }
  return build || runtime;
}

/**
 * `name` under the environment's prefix. A `__Secure-` or `__Host-` marker stays first, because
 * browsers only honour it at the very start of the name: `__Host-lax_device` becomes
 * `__Host-lax-test-lax_device`.
 */
export function cookieName(name: string, prefix: string = cookieNamePrefix()): string {
  return prefix ? name.replace(/^(__(?:Secure|Host)-)?/, `$1${prefix}`) : name;
}

/**
 * The canonical name of a cookie that carries the environment's prefix (`lax-test-lax_tz` becomes
 * `lax_tz`, `__Host-lax-test-x` becomes `__Host-x`); any other name comes back as it is. For
 * handing cookies to an internal service that never sees the prefix.
 */
export function stripCookieNamePrefix(name: string, prefix: string = cookieNamePrefix()): string {
  const marker = /^(__(?:Secure|Host)-)?/.exec(name)?.[0] ?? "";
  return prefix && name.startsWith(prefix, marker.length)
    ? marker + name.slice(marker.length + prefix.length)
    : name;
}

/** Better Auth's `advanced.cookiePrefix`: `better-auth` unless an environment prefix is set. */
export function betterAuthCookiePrefix(prefix: string = cookieNamePrefix()): string {
  return `${prefix}${BETTER_AUTH_COOKIE_PREFIX}`;
}

/** Escapes text for use inside a `RegExp` source. */
export function escapeRegExpSource(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
}

/**
 * A `RegExp` source matching Better Auth's cookie `<prefix>.<suffix>` with or without its
 * `__Secure-` marker. `suffix` is already a regex source, for example `session_token`.
 */
export function betterAuthCookieSource(
  suffix: string,
  prefix: string = cookieNamePrefix(),
): string {
  return `(?:__Secure-)?${escapeRegExpSource(betterAuthCookiePrefix(prefix))}\\.${suffix}`;
}
