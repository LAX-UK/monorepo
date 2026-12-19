/**
 * A send that cannot succeed however often it is retried (a message that fails a safety check
 * before it reaches the provider). The worker marks the outbox row failed at once instead of
 * spending its retries on it.
 */
export class PermanentSendError extends Error {
  readonly permanent = true as const;

  constructor(code: string) {
    super(code);
    this.name = "PermanentSendError";
  }
}

export function isPermanentSendError(err: unknown): err is PermanentSendError {
  return err instanceof PermanentSendError;
}
