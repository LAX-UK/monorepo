export function cookieNamePrefix(env?: Record<string, string | undefined>): string;
export function cookieName(name: string, env?: Record<string, string | undefined>): string;
export function hostCookieNamePattern(
  name: string,
  env?: Record<string, string | undefined>,
): RegExp;
