"use client";

import {
  ENQUIRY_EMAIL_MAX_LENGTH,
  ENQUIRY_NAME_MAX_LENGTH,
  ENQUIRY_PHONE_MAX_LENGTH,
  type EnquiryFieldErrors,
  type EnquiryFormField,
  validateEnquiryContact,
  validateEnquiryEmail,
} from "@/lib/enquiry/enquiry-form.validator";
import { MarketingFormErrorSummary, MarketingFormField } from "@auction/marketing-ui";
import { Input } from "@auction/ui/components/input";
import { Textarea } from "@auction/ui/components/textarea";
import { Button } from "@auction/ui/lax/button";
import { SenderIdentity } from "@auction/ui/lax/sender-identity";
import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";

export type ArtEnquiryFormContact = {
  name: string;
  email: string;
  phone: string;
  /**
   * Where a signed-in visitor signs out (a POST). Present with an email, it makes the form send
   * as that account: a "Sending as" row replaces the email (and name) fields.
   */
  signOutHref?: string;
};

/** Signs out by posting to the account's sign-out address, as the header's control does. */
function postSignOut(href: string) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = href;
  document.body.appendChild(form);
  form.submit();
}

type Props = {
  /** `useActionState` dispatcher; the form posts to it once the client checks pass. */
  action: (formData: FormData) => void;
  pending: boolean;
  /** Prefill for signed-in visitors; a signed-in visitor sends as their account. */
  contact: ArtEnquiryFormContact;
  /** Field errors returned by the server action. */
  serverErrors: EnquiryFieldErrors;
  messageRequired: boolean;
  messageMaxLength: number;
  /** Rendered above the contact fields (the general enquiry's Topic select). */
  leading?: ReactNode;
  /** Form-level notice (send failures); rendered above the button. */
  notice?: ReactNode;
};

const FIELD_ORDER: readonly EnquiryFormField[] = ["name", "email", "contactPhone", "message"];

function withField(
  errors: EnquiryFieldErrors,
  field: EnquiryFormField,
  message: string | undefined,
): EnquiryFieldErrors {
  const { [field]: _removed, ...rest } = errors;
  return message ? { ...rest, [field]: message } : rest;
}

/**
 * Contact fields and message shared by the artwork and general enquiry sheets (Figma 531:8496,
 * 614:12257). Email is checked on blur and on submit, the error summary takes focus (its links lead to each
 * field), and the form posts to the server action only when the client checks pass; the server repeats them.
 */
export function ArtEnquiryForm({
  action,
  pending,
  contact,
  serverErrors,
  messageRequired,
  messageMaxLength,
  leading,
  notice,
}: Props) {
  const formId = useId();
  const [name, setName] = useState(contact.name);
  const [email, setEmail] = useState(contact.email);
  const [phone, setPhone] = useState(contact.phone);
  const [message, setMessage] = useState("");
  const [clientErrors, setClientErrors] = useState<EnquiryFieldErrors>({});
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  // Signed in: the account's email (and name, when it has one) are shown, not asked for. The
  // server sends under the account whatever is posted; they are posted so the checks pass.
  const accountEmail = contact.email.trim();
  const signedIn =
    contact.signOutHref && accountEmail
      ? { email: accountEmail, name: contact.name.trim(), signOutHref: contact.signOutHref }
      : null;
  const sentName = signedIn?.name || name;
  const sentEmail = signedIn ? signedIn.email : email;
  const errors = { ...serverErrors, ...clientErrors };

  const fieldId = (field: EnquiryFormField) => `${formId}-${field}`;

  const summary = FIELD_ORDER.flatMap((field) => {
    const message = errors[field];
    return message ? [{ fieldId: fieldId(field), message }] : [];
  });

  // A rejected server response lands after the client checks passed: the summary takes focus again.
  useEffect(() => {
    if (Object.keys(serverErrors).length > 0) setFailedSubmits((count) => count + 1);
  }, [serverErrors]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = validateEnquiryContact({ name: sentName, email: sentEmail });
    if (messageRequired && !message.trim()) found.message = "Enter a message.";
    setClientErrors(found);
    if (Object.keys(found).length > 0) {
      event.preventDefault();
      setFailedSubmits((count) => count + 1);
    }
  };

  const clear = (field: EnquiryFormField) => {
    setClientErrors((current) => withField(current, field, undefined));
  };

  return (
    <form action={action} onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <MarketingFormErrorSummary errors={summary} focusKey={failedSubmits} />
      {leading}
      {signedIn ? (
        <>
          <SenderIdentity
            name={signedIn.name}
            email={signedIn.email}
            signingOut={signingOut}
            onSignOut={() => {
              setSigningOut(true);
              postSignOut(signedIn.signOutHref);
            }}
          />
          <Input type="hidden" name="email" value={signedIn.email} readOnly />
          {signedIn.name ? (
            <Input type="hidden" name="name" value={signedIn.name} readOnly />
          ) : null}
        </>
      ) : null}
      {signedIn?.name ? null : (
        <MarketingFormField id={fieldId("name")} label="Name" error={errors.name ?? null}>
          {(control) => (
            <Input
              {...control}
              variant="underline"
              className="min-h-11"
              name="name"
              autoComplete="name"
              maxLength={ENQUIRY_NAME_MAX_LENGTH}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clear("name");
              }}
            />
          )}
        </MarketingFormField>
      )}
      {signedIn ? null : (
        <MarketingFormField id={fieldId("email")} label="Email" error={errors.email ?? null}>
          {(control) => (
            <Input
              {...control}
              variant="underline"
              className="min-h-11"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={ENQUIRY_EMAIL_MAX_LENGTH}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clear("email");
              }}
              onBlur={() => {
                const invalid = validateEnquiryEmail(email);
                setClientErrors((current) => withField(current, "email", invalid ?? undefined));
              }}
            />
          )}
        </MarketingFormField>
      )}
      <MarketingFormField
        id={fieldId("contactPhone")}
        label="Phone number"
        optional
        error={errors.contactPhone ?? null}
      >
        {(control) => (
          <Input
            {...control}
            variant="underline"
            className="min-h-11"
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={ENQUIRY_PHONE_MAX_LENGTH}
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              clear("contactPhone");
            }}
          />
        )}
      </MarketingFormField>
      <MarketingFormField
        id={fieldId("message")}
        label="Message"
        optional={!messageRequired}
        error={errors.message ?? null}
      >
        {(control) => (
          <Textarea
            {...control}
            variant="underline"
            name="message"
            rows={4}
            maxLength={messageMaxLength}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              clear("message");
            }}
          />
        )}
      </MarketingFormField>
      <div className="sr-only" aria-hidden="true">
        {/* Honeypot: people never reach this field, bots fill it. */}
        <label htmlFor={`${formId}-website`}>Website</label>
        <Input id={`${formId}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {notice}
      <Button variant="primary" size="lg" className="w-full" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send enquiry"}
      </Button>
      <p className="text-sm leading-5 text-on-surface-variant">
        We will never pass your personal information to anyone outside LAX for their own marketing
        purposes without your consent. See our{" "}
        <Link
          href="/legal/privacy"
          className="art-focus-ring rounded-sm font-medium text-on-surface underline underline-offset-2"
        >
          privacy policy
        </Link>
        .
      </p>
    </form>
  );
}
