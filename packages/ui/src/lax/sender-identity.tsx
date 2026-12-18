import { cn } from "../lib/utils.js";
import { textLinkInlineClass } from "./styles.js";

export type SenderIdentityProps = {
  /** The account's name; left out for an account that has none. */
  name?: string | null | undefined;
  /** The account's email, shown in full: it is the sender's own. */
  email: string;
  /** Signs the person out. The app supplies what that means. */
  onSignOut: () => void;
  /** Disables the action while signing out. */
  signingOut?: boolean;
  /** The group's visible label. */
  label?: string;
  className?: string;
};

/**
 * Who a form is sent as, for a signed-in person: a quiet row with the account's name and email
 * and a "Not you? Sign out" action. It replaces the name and email fields, so it is shown only
 * when the account is known. A labelled group (a fieldset named `Sending as`); the action is a button, since it
 * changes the session rather than going to a page, and its spoken name carries the email.
 */
export function SenderIdentity({
  name,
  email,
  onSignOut,
  signingOut = false,
  label = "Sending as",
  className,
}: SenderIdentityProps) {
  const person = name?.trim() ?? "";
  return (
    <fieldset
      className={cn(
        "m-0 min-w-0 rounded-lax-card border border-lax-line bg-lax-surface px-4 py-3 font-lax text-lax-ui",
        className,
      )}
    >
      <legend className="float-left mb-1 w-full p-0 text-lax-12 leading-4 font-medium tracking-[0.02em] text-lax-muted">
        {label}
      </legend>
      <p className="clear-both min-w-0 leading-5 text-lax-fg [overflow-wrap:anywhere]">
        {person ? <span className="font-medium">{person}</span> : null}
        {person ? <span className="text-lax-muted"> · </span> : null}
        <span className={person ? "text-lax-muted" : "font-medium"}>{email}</span>
      </p>
      <p className="mt-1 text-lax-13 leading-4 text-lax-muted">
        Not you?{" "}
        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className={cn(
            textLinkInlineClass,
            "text-lax-fg disabled:cursor-not-allowed disabled:opacity-60",
          )}
        >
          {signingOut ? "Signing out…" : "Sign out"}
          <span className="sr-only"> of {email}</span>
        </button>
      </p>
    </fieldset>
  );
}
