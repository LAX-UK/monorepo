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
 * different values is an error (`assertCookieNamePrefix`, called at start-up).
 *
 * One exception to calling `cookieName`: a cookie name that browser code reads is declared in the
 * module that uses it as a conditional on the build-time variable, for example
 * `process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ? process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX + "<name>" : "<name>"`.
 * That is this same rule, written so the bundler drops the prefixed branch and leaves exactly the
 * code that was there before the prefix existed when none is set. An import of this module, a call
 * to it, and a `(prefix ?? "") + x` whose `x` is not a string literal (an imported constant, a
 * template) are not folded that way: they leave an empty-string concatenation or a function in the
 * bundle, and a module that holds one can stop the bundler inlining constants that pass through
 * it. Each app's `next.config` defines the
 * variable, and each app's name test asserts the exact names, with and without a prefix. Every
 * other cookie name goes through `cookieName`.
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
 *
 * A Next.js app passes `browser: true`: its browser code is built with the build-time twin only
 * (browser bundles cannot see runtime variables, and fold the name at build), so the two must be
 * the same value, and setting only the runtime variable is an error.
 *
 * `source` is the environment to check (default `process.env`); values are checked exactly as
 * typed, so a stray space is an error rather than part of a cookie name. A Next.js app must pass
 * both values as literal `process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX` / `process.env.COOKIE_NAME_PREFIX`
 * reads (see each app's `instrumentation.ts`): only the literal is inlined with the build value, so
 * relying on the default would compare the runtime environment with itself and fail on test.
 */
export function assertCookieNamePrefix(
  options: { browser?: boolean } = {},
  source: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const build = parseCookieNamePrefix(source.NEXT_PUBLIC_COOKIE_NAME_PREFIX);
  const runtime = parseCookieNamePrefix(source.COOKIE_NAME_PREFIX);
  if (options.browser ? build !== runtime : build !== "" && runtime !== "" && build !== runtime) {
    throw new Error(
      options.browser
        ? "NEXT_PUBLIC_COOKIE_NAME_PREFIX (image build) and COOKIE_NAME_PREFIX (runtime) must be set to the same value."
        : "NEXT_PUBLIC_COOKIE_NAME_PREFIX and COOKIE_NAME_PREFIX are both set and differ; use one value.",
    );
  }
  return build || runtime;
}

/**
 * `name` under the environment's prefix. A `__Secure-` or `__Host-` marker stays first, because
 * browsers only honour it at the very start of the name: `__Host-lax_device` becomes
 * `__Host-lax-test-lax_device`.
 *
 * Written so a Next.js build with no prefix reduces every call to its plain name: the prefix is
 * read inside the function, with no default argument, so the bundler can fold it away and browser
 * bundles carry nothing extra (`NEXT_PUBLIC_COOKIE_NAME_PREFIX` is always defined at build, see each
 * app's `next.config`).
 */
export function cookieName(name: string): string {
  const prefix = cookieNamePrefix();
  return prefix ? cookieNameWith(name, prefix) : name;
}

/** {@link cookieName} for an explicit prefix. */
export function cookieNameWith(name: string, prefix: string): string {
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
