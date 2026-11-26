export type BearerUnavailableCause = "no_session" | "token_error" | "token_timeout";

/**
 * The signed-in session's API token could not be had (the issuer is down, or the token refresh
 * did not finish in time). A request that needs the person's own data is not sent without it:
 * the API would answer 401 and the outage would read as a lost sign-in.
 */
export class BearerUnavailableError extends Error {
  constructor(
    readonly why: BearerUnavailableCause,
    options?: { cause?: unknown },
  ) {
    super(`[bearer] the API token is unavailable (${why})`, options);
    this.name = "BearerUnavailableError";
  }
}

export function isBearerUnavailableError(error: unknown): error is BearerUnavailableError {
  return error instanceof BearerUnavailableError;
}
