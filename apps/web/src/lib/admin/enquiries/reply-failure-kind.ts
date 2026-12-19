/**
 * Every way a send (or Try again) can fail, as the screen tells them apart. Kept in a file of its
 * own so the words for each (`enquiry-reply-copy`) and the machine that decides which one it is
 * (`reply-send-machine`) can both name the kinds without importing each other.
 */
export type ReplyFailureKind =
  | "validation"
  | "forbidden"
  | "closed"
  | "erased"
  | "rate_limited"
  | "network"
  | "not_found"
  | "already_sent"
  | "retry_not_allowed"
  | "other";
