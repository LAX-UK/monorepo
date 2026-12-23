const KEY_PREFIX = "bid:for-you:will-show:";

const keyFor = (userId: string) => `${KEY_PREFIX}${userId}`;

/** Whether this buyer's last answer, in this browser, was a row. */
export function readWillShow(userId: string): boolean {
  try {
    return window.localStorage.getItem(keyFor(userId)) === "1";
  } catch {
    return false;
  }
}

export function rememberWillShow(userId: string, show: boolean): void {
  try {
    window.localStorage.setItem(keyFor(userId), show ? "1" : "0");
  } catch {
    // Storage may be blocked; the row then simply appears when it loads.
  }
}

/** Forgets every buyer's hint here: saved interests may have changed whether a row shows. */
export function forgetWillShowHints(): void {
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, i) =>
      window.localStorage.key(i),
    );
    for (const key of keys) if (key?.startsWith(KEY_PREFIX)) window.localStorage.removeItem(key);
  } catch {
    // Storage may be blocked; there is then no hint to forget.
  }
}
