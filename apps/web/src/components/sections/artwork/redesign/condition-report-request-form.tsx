"use client";

import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { TextArea } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import {
  CONDITION_REPORT_REQUEST_NOTE_MAX,
  type ConditionReportRequestFormValues,
  conditionReportRequestFormSchema,
} from "@auction/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect } from "react";
import { type Resolver, useForm } from "react-hook-form";
import type { z } from "zod";

type Props = {
  onSubmitRequest: (values: ConditionReportRequestFormValues) => Promise<boolean>;
  submitting: boolean;
  apiErrorMessage: string | null;
};

export function ConditionReportRequestForm({
  onSubmitRequest,
  submitting,
  apiErrorMessage,
}: Props) {
  const form = useForm<
    z.input<typeof conditionReportRequestFormSchema>,
    unknown,
    ConditionReportRequestFormValues
  >({
    resolver: zodResolver(conditionReportRequestFormSchema) as Resolver<
      z.input<typeof conditionReportRequestFormSchema>,
      unknown,
      ConditionReportRequestFormValues
    >,
    defaultValues: { requestNote: "" },
  });

  useEffect(() => {
    if (apiErrorMessage) {
      form.setError("root", { message: apiErrorMessage });
    } else {
      form.clearErrors("root");
    }
  }, [apiErrorMessage, form]);

  const noteLen = form.watch("requestNote")?.length ?? 0;
  const busy = submitting || form.formState.isSubmitting;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={form.handleSubmit(async (values) => {
        form.clearErrors("root");
        await onSubmitRequest(values);
      })}
      noValidate
    >
      <fieldset className="flex flex-col gap-3 border-0 p-0">
        <legend className="sr-only">Request condition report</legend>
        <p className="text-lax-muted">
          Specialists review the work and publish a report on this lot page. You will be notified
          when it is ready.
        </p>
        <Field
          label="Note for specialists"
          optional
          error={form.formState.errors.requestNote?.message}
          disabled={busy}
        >
          <TextArea
            {...form.register("requestNote")}
            maxLength={CONDITION_REPORT_REQUEST_NOTE_MAX}
            placeholder="e.g. focus on frame, signature, or restoration"
          />
          <p className="text-lax-12 text-lax-muted tabular-nums">
            {noteLen}/{CONDITION_REPORT_REQUEST_NOTE_MAX}
          </p>
        </Field>
        {form.formState.errors.root?.message ? (
          <Notice tone="danger" alert title="The request could not be sent">
            {form.formState.errors.root.message}
          </Notice>
        ) : null}
        <Button variant="primary" type="submit" className="w-full" disabled={busy} aria-busy={busy}>
          {busy ? "Sending…" : "Request condition report"}
        </Button>
        <p className="text-center text-lax-12 text-lax-muted">
          Track progress anytime in{" "}
          <Link
            href="/bids#condition-reports"
            className="font-semibold text-lax-fg underline underline-offset-2 hover:decoration-2"
          >
            My condition reports
          </Link>
          .
        </p>
      </fieldset>
    </form>
  );
}
