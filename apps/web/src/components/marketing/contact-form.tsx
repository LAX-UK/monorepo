"use client";

import { submitContactFormResult } from "@/app/(marketing)/contact/actions";
import { ContactAboutLot } from "@/components/marketing/contact-about-lot";
import { AuthSessionContext } from "@/lib/auth/auth-session-provider";
import { useLogout } from "@/lib/auth/use-logout";
import { SITE_CONTACT_EMAIL } from "@/lib/brand";
import type { AboutLot } from "@/lib/contact/contact-dispatcher";
import type { ContactFormValues } from "@/lib/contact/contact-input";
import { submitFailureCopy } from "@/lib/forms/error-copy";
import { lazyResolver } from "@/lib/forms/lazy-resolver";
import { useActionForm } from "@/lib/forms/use-action-form";
import { useFormErrorSummary } from "@/lib/forms/use-form-error-summary";
import { contactIntentFromSearchParams } from "@/lib/marketing/contact-intent-copy";
import { sellIntakeHref } from "@/lib/marketing/sell-intake";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextArea, TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import { SenderIdentity } from "@auction/ui/lax/sender-identity";
import Link from "next/link";
import { useContext, useMemo, useRef, useState } from "react";
import { Controller } from "react-hook-form";

const contactFormResolver = lazyResolver<ContactFormValues>(
  () => import("./contact-form.validation").then((m) => m.contactFormResolver),
  { failureMessage: submitFailureCopy.title },
);

/** The signed-in person's account, as the enquiry is sent under it. */
type SenderAccount = { email: string; name: string };

/**
 * The form's values as a signed-in person sends them: their account's email and, when the account
 * has a name, its name. The server does the same and ignores what the client sends, so this only
 * keeps the form's own check and the request honest.
 */
function asAccount(values: ContactFormValues, account: SenderAccount | null): ContactFormValues {
  if (!account) return values;
  return {
    ...values,
    email: account.email,
    ...(account.name ? { name: account.name, firstName: "", lastName: "" } : {}),
  };
}

/** The "Sending as" row; signing out returns to this form, with its lot when it has one. */
function SignedInSender({ account, lotId }: { account: SenderAccount; lotId: string | null }) {
  const { logout, pending } = useLogout({
    redirectTo: lotId ? `/contact?lot=${encodeURIComponent(lotId)}` : "/contact",
  });
  return (
    <SenderIdentity
      name={account.name}
      email={account.email}
      onSignOut={() => void logout()}
      signingOut={pending}
    />
  );
}

const topics = [
  { value: "buying", label: "Buying" },
  { value: "selling", label: "Selling" },
  { value: "shipping", label: "Shipping" },
  { value: "press", label: "Press" },
  { value: "other", label: "Other" },
] as const;

type ContactFormProps = {
  /** Render the historical single `Name` field instead of the mockup's
   * split first/last fields. Both submit through the same wire schema.
   */
  nameMode?: "split" | "single";
  intent?: string | null;
  sellType?: string | null;
  /** The sale an enquiry is about, by title. */
  sale?: string | null;
  /** The lot the link names, when the page offers Enquire for it; shown as the About card. */
  lot?: AboutLot | null;
};

/** What to write when the enquiry is about a lot. */
const ABOUT_LOT_MESSAGE_HINT = "Ask about condition, price or viewing.";

/** The control ids the error summary links to, in page order. */
const FIELD_IDS = {
  split: {
    firstName: "contact-first-name",
    lastName: "contact-last-name",
    email: "contact-email",
    topic: "contact-topic",
    message: "contact-message",
  },
  single: {
    firstName: "contact-name",
    email: "contact-email",
    topic: "contact-topic",
    message: "contact-message",
  },
} as const;

export function ContactForm({
  nameMode = "split",
  intent = null,
  sellType = null,
  sale = null,
  lot = null,
}: ContactFormProps = {}) {
  const intentConfig = contactIntentFromSearchParams({ intent, type: sellType, sale });
  const [done, setDone] = useState(false);
  const user = useContext(AuthSessionContext)?.user ?? null;
  const account: SenderAccount | null = user
    ? { email: user.email, name: user.name?.trim() ?? "" }
    : null;
  const accountRef = useRef(account);
  accountRef.current = account;
  // The form's check sees the account's email (and name), which the form does not ask for.
  const resolver = useMemo(() => {
    const check = ((values, context, options) =>
      contactFormResolver(
        asAccount(values, accountRef.current),
        context,
        options,
      )) as typeof contactFormResolver;
    check.preload = contactFormResolver.preload;
    return check;
  }, []);

  // "Not about this work?" drops the lot: the form is then the general contact form.
  const [aboutLot, setAboutLot] = useState<AboutLot | null>(lot);
  const { form, onSubmit, isSubmitting, rootError } = useActionForm({
    resolver,
    defaultValues: {
      name: "",
      firstName: "",
      lastName: "",
      email: "",
      topic: intentConfig.topic,
      message: "",
      website: "",
    },
    action: (submitted) => {
      const values = asAccount(submitted, accountRef.current);
      return submitContactFormResult(
        intentConfig.messageTag
          ? { ...values, message: `${intentConfig.messageTag}\n\n${values.message}` }
          : values,
        ...(aboutLot ? [aboutLot.lotId] : []),
      );
    },
    onSuccess: () => setDone(true),
    // The summary takes focus after a failed submit, and a failed send shows in the form's notice.
    formOptions: { reValidateMode: "onBlur", shouldFocusError: false },
    focusInvalidField: false,
    toastFailure: false,
  });
  const summary = useFormErrorSummary(form, FIELD_IDS[nameMode]);
  const errors = form.formState.errors;

  if (done) {
    const ctaLabel = intentConfig.successCtaLabel;
    const ctaHref = intentConfig.successCtaHref ?? (ctaLabel ? sellIntakeHref() : null);
    return (
      <Notice
        tone="success"
        title="Message sent"
        className="mt-6 max-w-[520px]"
        {...(ctaLabel && ctaHref
          ? {
              actions: (
                <ButtonLink Link={Link} href={ctaHref} variant="secondary">
                  {ctaLabel}
                </ButtonLink>
              ),
            }
          : {})}
      >
        {intentConfig.successMessage}
      </Notice>
    );
  }

  return (
    <form
      onFocus={contactFormResolver.preload}
      onSubmit={onSubmit}
      className="mt-6 flex max-w-[520px] flex-col gap-5"
      noValidate
    >
      {intentConfig.headline ? (
        <p className="text-lax-ui text-lax-muted">{intentConfig.headline}</p>
      ) : null}
      {aboutLot ? <ContactAboutLot lot={aboutLot} onRemove={() => setAboutLot(null)} /> : null}
      <ErrorSummary errors={summary.errors} focusKey={summary.focusKey} />
      {rootError ? (
        <Notice tone="danger" alert title={submitFailureCopy.title}>
          {submitFailureCopy.detail(SITE_CONTACT_EMAIL)}
        </Notice>
      ) : null}

      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="hidden"
        {...form.register("website")}
      />

      {account ? <SignedInSender account={account} lotId={lot?.lotId ?? null} /> : null}

      {account?.name ? null : nameMode === "split" ? (
        <FieldRow gap={5}>
          <Field
            label="First name"
            id={FIELD_IDS.split.firstName}
            error={errors.firstName?.message}
          >
            <TextInput maxLength={120} autoComplete="given-name" {...form.register("firstName")} />
          </Field>
          <Field label="Last name" id={FIELD_IDS.split.lastName} error={errors.lastName?.message}>
            <TextInput maxLength={120} autoComplete="family-name" {...form.register("lastName")} />
          </Field>
        </FieldRow>
      ) : (
        <Field
          label="Name"
          id={FIELD_IDS.single.firstName}
          error={errors.name?.message ?? errors.firstName?.message}
        >
          <TextInput maxLength={120} autoComplete="name" {...form.register("name")} />
        </Field>
      )}

      {account ? null : (
        <Field label="Email" id="contact-email" error={errors.email?.message}>
          <TextInput
            type="email"
            inputMode="email"
            autoComplete="email"
            {...form.register("email")}
          />
        </Field>
      )}

      <Field
        label={intentConfig.topicField?.label ?? "Topic"}
        id="contact-topic"
        error={errors.topic?.message}
      >
        <Controller
          control={form.control}
          name="topic"
          render={({ field }) => (
            <NativeSelect
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              options={intentConfig.topicField?.options ?? topics}
            />
          )}
        />
      </Field>

      <Field
        label={intentConfig.messageLabel}
        id="contact-message"
        error={errors.message?.message}
        {...(aboutLot ? { description: ABOUT_LOT_MESSAGE_HINT } : {})}
      >
        <TextArea rows={5} {...form.register("message")} />
      </Field>

      <div>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          {isSubmitting ? "Sending…" : intentConfig.submitLabel}
        </Button>
      </div>
    </form>
  );
}
