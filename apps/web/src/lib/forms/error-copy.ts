import { formatExactCount } from "@auction/ui/lax/count";
import type { ZodErrorMap } from "zod";

/**
 * No runtime import of Zod here: the copy is used by public pages whose validation loads on
 * demand, so the issue codes below are Zod's own string values (`z.ZodIssueCode`).
 *
 * The words public forms use for validation errors, in one place. A schema states its own message
 * where the field has something specific to say (`errorCopy.required("your email address")`); the
 * `publicFormErrorMap` supplies a human default for everything else, so raw validator text never
 * reaches a person.
 */

const formatLimit = (limit: number) => formatExactCount(limit);

export const errorCopy = {
  /** An empty required field: "Enter your first name". */
  required: (what: string) => `Enter ${what}`,
  /** An empty required choice: "Choose a topic". */
  requiredChoice: (what: string) => `Choose ${what}`,
  email: "Enter an email address like name@example.com",
  phone: "Enter a phone number, like 07700 900123 or +44 20 7946 0000",
  /** A minimum length: "Tell us a little more: at least 10 characters". */
  minLength: (limit: number, prompt = "Add a little more") =>
    `${prompt}: at least ${formatLimit(limit)} characters`,
  /** A maximum length: "Keep your message under 5,000 characters". */
  maxLength: (limit: number, what = "your answer") =>
    `Keep ${what} under ${formatLimit(limit)} characters`,
  /** A choice outside the list. */
  invalidChoice: "Choose one of the options",
  /** The fallback when nothing more specific applies. */
  invalid: "Check this answer and try again",
} as const;

/**
 * A search or filter box whose check could not be fetched (offline, or a release replaced the
 * page's scripts). These forms have no server step, so this is their only failure message.
 */
export const searchFailureCopy = "Search didn't load. Check your connection and try again.";

/** The enquiry API could not confirm the signed-in sender's account, so it took nothing. */
export const accountNotConfirmedCopy =
  "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.";

/** Server failure for a submitted form: the notice title and its detail. */
export const submitFailureCopy = {
  title: "We couldn't send your message",
  detail: (email: string) => `Your text is still here. Try again, or email ${email}.`,
} as const;

/**
 * Zod's own wording replaced with the copy above. An explicit message on a schema always wins; this
 * only answers for the checks that did not state one. Pass it as the resolver's `errorMap`.
 */
export const publicFormErrorMap: ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case "invalid_string":
      if (issue.validation === "email") return { message: errorCopy.email };
      return { message: errorCopy.invalid };
    case "too_small":
      if (issue.type === "string" && Number(issue.minimum) <= 1) {
        return { message: errorCopy.required("a value") };
      }
      if (issue.type === "string") return { message: errorCopy.minLength(Number(issue.minimum)) };
      return { message: errorCopy.invalid };
    case "too_big":
      if (issue.type === "string") return { message: errorCopy.maxLength(Number(issue.maximum)) };
      return { message: errorCopy.invalid };
    case "invalid_enum_value":
      return { message: errorCopy.invalidChoice };
    case "invalid_type":
      return {
        message: issue.received === "undefined" ? errorCopy.required("a value") : errorCopy.invalid,
      };
    default:
      return { message: ctx.defaultError };
  }
};
