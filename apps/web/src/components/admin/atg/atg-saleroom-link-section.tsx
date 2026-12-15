"use client";

import { adminAtgSaleroomLinkAction } from "@/lib/actions/admin-atg";
import { notify } from "@/lib/ui/notify";
import {
  Field,
  FormActions,
  FormErrorSummary,
  Notice,
  Section,
  StaffButton,
  TextInput,
  UnsavedChangesGuard,
} from "@auction/staff-ui";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { THE_SALEROOM_HOST, theSaleroomLinkInputSchema } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  saleId: string;
  /** The saved address; null when none. */
  saleroomUrl: string | null;
  canManage: boolean;
};

const DESCRIPTION =
  "The sale's page on the-saleroom. Visitors see it as “Also on the-saleroom” under the lax auctions button on the sale and its lots. ATG does not send it, so add it here. It can change at any time.";

/** The address as typed, or why it is not one; a blank box means no link. */
function checkAddress(text: string): { ok: true } | { ok: false; error: string } {
  const result = theSaleroomLinkInputSchema.safeParse(text);
  return result.success
    ? { ok: true }
    : { ok: false, error: result.error.issues[0]?.message ?? "Enter a the-saleroom link" };
}

/** Where staff add the sale's the-saleroom page. One field, so a wrong address is flagged inline. */
export function AtgSaleroomLinkSection({ saleId, saleroomUrl, canManage }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(saleroomUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const linkId = useId();
  // One field, so a wrong address shows under it and the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  const dirty = value.trim() !== (saleroomUrl ?? "");

  function save() {
    setFailure(null);
    const checked = checkAddress(value);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await adminAtgSaleroomLinkAction(saleId, value);
      if (!result.ok) {
        setFailure(result.error);
        return;
      }
      const saved = result.data?.saleroomUrl ?? null;
      setValue(saved ?? "");
      notify.success(saved ? "Link to the-saleroom saved" : "Link to the-saleroom removed");
      router.refresh();
    });
  }

  return (
    <Section title="Also on the-saleroom" description={DESCRIPTION}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <FormErrorSummary errors={summaryOf(error ? [{ fieldId: linkId, message: error }] : [])} />
        {failure ? (
          <Notice tone="danger" alert title="The link was not saved">
            {failure}
          </Notice>
        ) : null}
        <Field
          id={linkId}
          label="the-saleroom link"
          optional
          disabled={pending}
          {...(error ? { error } : { description: `Starts with https://${THE_SALEROOM_HOST}/` })}
        >
          <TextInput
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={`https://${THE_SALEROOM_HOST}/…`}
            value={value}
            readOnly={!canManage}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
          />
        </Field>
        {dirty && canManage ? (
          <FormActions
            start={<span className="text-staff-sm text-staff-muted">Unsaved changes</span>}
          >
            <StaffButton type="submit" variant="primary" loading={pending}>
              {value.trim() === "" ? "Remove link" : "Save link"}
            </StaffButton>
          </FormActions>
        ) : null}
      </form>
      <UnsavedChangesGuard
        dirty={dirty && canManage}
        label="the-saleroom link"
        navigate={router.push}
        interceptBack={false}
      />
    </Section>
  );
}
