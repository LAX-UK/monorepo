"use client";

import { lazyResolver, lazyResolverFailure } from "@/lib/forms/lazy-resolver";
import { NEWSLETTER_SUBMIT_FAILED_MESSAGE } from "@/lib/newsletter/newsletter-failure";
import { defaultNewsletterSubmitter } from "@/lib/newsletter/services/newsletter.client";
import { useNewsletterSubmit } from "@/lib/newsletter/use-newsletter-submit";
import { useMarketingFormErrors } from "@auction/marketing-ui/use-marketing-form-errors";
import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import type { NewsletterSubscribeInput } from "@auction/validators";
import { useState } from "react";
import { useForm } from "react-hook-form";

const newsletterResolver = lazyResolver<NewsletterSubscribeInput>(
  () => import("./newsletter-signup-form.validation").then((m) => m.newsletterSignupResolver),
  { failureMessage: NEWSLETTER_SUBMIT_FAILED_MESSAGE },
);

const FIELD_ID = "newsletter-email";

/** Email sign-up for the newsletter, in the home page's closing band. */
export function NewsletterSignupForm() {
  const [status, setStatus] = useState<"subscribed" | "already_subscribed" | null>(null);
  const { run, loading, bannerError } = useNewsletterSubmit((email) =>
    defaultNewsletterSubmitter.submit(email),
  );

  const form = useForm<NewsletterSubscribeInput>({
    resolver: newsletterResolver,
    defaultValues: { email: "" },
    reValidateMode: "onBlur",
  });
  // One field: the message sits under it and focus goes to it. A field that already has focus when
  // the check fails announces the message itself, because focus does not move.
  const errors = useMarketingFormErrors({ email: FIELD_ID });

  const onSubmit = form.handleSubmit(
    async (values) => {
      errors.fail({});
      const result = await run({ email: values.email });
      if (result.ok) {
        form.reset();
        setStatus(
          result.newsletterDisposition === "already_subscribed"
            ? "already_subscribed"
            : "subscribed",
        );
      }
    },
    (invalid) => errors.fail(invalid.email?.message ? { email: invalid.email.message } : {}),
  );

  // The check could not be fetched: the same banner as a failed sign-up.
  const banner = bannerError ?? lazyResolverFailure(form.formState.errors);

  if (status) {
    return (
      <Notice
        tone="success"
        title={status === "already_subscribed" ? "You're already subscribed" : "You're on the list"}
        className="mx-auto w-full max-w-[420px] text-left"
      >
        {status === "already_subscribed" ? "See you in your inbox." : "We'll be in touch."}
      </Notice>
    );
  }

  return (
    <form
      onFocus={newsletterResolver.preload}
      onSubmit={onSubmit}
      className="mx-auto flex w-full max-w-[420px] flex-col gap-3 text-left"
      noValidate
    >
      {banner ? <Notice tone="danger" alert title={banner} /> : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Field
          label="Email address"
          labelHidden
          id={FIELD_ID}
          error={errors.messages.email}
          announce={errors.announce}
          className="flex-1"
        >
          <TextInput
            type="email"
            autoComplete="email"
            placeholder="your@email.com"
            disabled={loading}
            {...form.register("email", { onChange: () => errors.clear("email") })}
          />
        </Field>
        <Button type="submit" variant="primary" loading={loading} className="shrink-0">
          {loading ? "Subscribing…" : "Subscribe"}
        </Button>
      </div>
    </form>
  );
}
