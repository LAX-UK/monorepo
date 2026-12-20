/**
 * The Books callback reports its outcome to Finance › Accounting as a fixed value in the URL. The
 * page shows the matching sentence, so neither the API's error text nor anything typed into a
 * crafted link reaches the screen.
 */
export const BOOKS_CALLBACK_MESSAGES = {
  missing_code:
    "The Zoho sign-in did not return to this page properly. Start the connection again.",
  step_up_required: "Your sign-in is too old. Connect again and sign in when asked.",
  not_authorised: "Your account is not allowed to connect Books.",
  invalid_state: "The connection request expired or was already used. Start the connection again.",
  protected_organization:
    "That Books organisation cannot be connected here. It is reserved for live sales.",
  authorisation_refused:
    "Zoho did not grant access. Start again and approve every permission it asks for.",
  organisation_not_available:
    "The organisation id was not among the organisations that sign-in can reach. Check the id and the Zoho account.",
  disconnect_first:
    "That company already has a Books organisation. Disconnect it first, then connect the other one.",
  rejected: "Books could not be connected. Start the connection again.",
  unavailable: "Books could not be connected right now. Try again in a few minutes.",
} as const;

export type BooksCallbackErrorCode = keyof typeof BOOKS_CALLBACK_MESSAGES;

export const BOOKS_CONNECTED = "connected";
export const BOOKS_DISCONNECTED = "disconnected";
const ERROR_PREFIX = "error_";

/** The value the callback puts in `?books=`. */
export function booksCallbackErrorParam(code: BooksCallbackErrorCode): string {
  return `${ERROR_PREFIX}${code}`;
}

/**
 * Maps the API's refusal to a code. Only a code from the API's fixed list is used, never its
 * text; anything else falls back to the response status.
 */
export function booksCallbackErrorCode(input: {
  status: number;
  apiCode: string | null;
  stepUpRequired: boolean;
}): BooksCallbackErrorCode {
  if (input.stepUpRequired) return "step_up_required";
  if (input.status === 401 || input.status === 403) return "not_authorised";
  const { apiCode } = input;
  if (
    apiCode === "invalid_state" ||
    apiCode === "protected_organization" ||
    apiCode === "authorisation_refused" ||
    apiCode === "organisation_not_available"
  ) {
    return apiCode;
  }
  if (
    input.status === 400 ||
    input.status === 404 ||
    input.status === 409 ||
    input.status === 422
  ) {
    return "rejected";
  }
  return "unavailable";
}

/** What the page shows for `?books=`: a success or an error sentence, or nothing. */
export function booksCallbackNotice(
  value: string | undefined,
): { tone: "success" | "danger"; text: string } | null {
  if (!value) return null;
  if (value === BOOKS_CONNECTED) {
    return { tone: "success", text: "Books is connected." };
  }
  if (value === BOOKS_DISCONNECTED) {
    return { tone: "success", text: "Books is disconnected. Its saved sign-in was removed." };
  }
  if (!value.startsWith(ERROR_PREFIX)) return null;
  const code = value.slice(ERROR_PREFIX.length);
  return {
    tone: "danger",
    text: Object.hasOwn(BOOKS_CALLBACK_MESSAGES, code)
      ? BOOKS_CALLBACK_MESSAGES[code as BooksCallbackErrorCode]
      : "Books could not be connected.",
  };
}
