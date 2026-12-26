export function isCaptchaRequiredPayload(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const code = "code" in data ? data.code : undefined;
  return code === "captcha_required" || code === "captcha_invalid";
}

export function shouldRenderTurnstile(input: {
  captchaRequired: boolean;
  siteKey: string | null | undefined;
}): boolean {
  return Boolean(input.captchaRequired && input.siteKey);
}

export function submitEnabled(input: { captchaRequired: boolean; token: string }): boolean {
  if (!input.captchaRequired) return true;
  return input.token.length > 0;
}

/** How long a page waits for the check to hand over a token before it sends the request anyway. */
export const TOKEN_WAIT_MS = 20_000;

/**
 * Resolves with the token as soon as there is one, or with "" once `timeoutMs` has passed. The
 * caller then sends the request without it and the issuer's answer says what is still missing.
 */
export function waitForToken(input: {
  current: () => string;
  subscribe: (listener: (token: string) => void) => () => void;
  timeoutMs: number;
}): Promise<string> {
  const now = input.current();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    let unsubscribe: () => void = () => {};
    const timer = setTimeout(() => {
      unsubscribe();
      resolve("");
    }, input.timeoutMs);
    unsubscribe = input.subscribe((token) => {
      if (!token) return;
      clearTimeout(timer);
      unsubscribe();
      resolve(token);
    });
  });
}
