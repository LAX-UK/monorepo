"use client";

import {
  type AuthorisationDraft,
  type AuthorisationDraftErrors,
  EMPTY_AUTHORISATION_DRAFT,
  draftFromAuthorisation,
  londonToday,
  validateAuthorisationDraft,
} from "@/lib/buyer-agents/authorisation-draft";
import { formatDay, formatLondonDay } from "@/lib/buyer-agents/authorisation-presenter";
import { authoriseBuyerAgentAction } from "@/lib/legal-entity/buyer-agent-authorisation.actions";
import { notify } from "@/lib/ui/notify";
import type {
  AuthorisableBuyerAgent,
  AuthorisableSale,
  BuyerAgentAuthorisationView,
} from "@auction/types";
import { DatePicker } from "@auction/ui/components/date-picker";
import { RadioCardGroup } from "@auction/ui/components/radio-card-group";
import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@auction/ui/lax/error-summary";
import { Field, useField } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  legalEntityId: string;
  entityName: string;
  agent: AuthorisableBuyerAgent;
  sales: AuthorisableSale[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Changing an authorisation: the form starts from it, and saving replaces it. */
  current?: BuyerAgentAuthorisationView;
};

/** The date picker, reading its id, state and description from the surrounding `Field`. */
function FieldDatePicker(props: React.ComponentProps<typeof DatePicker>) {
  const field = useField();
  return (
    <DatePicker
      {...props}
      {...(field?.controlId ? { id: field.controlId } : {})}
      {...(field?.invalid ? { "aria-invalid": true } : {})}
      {...(field?.describedBy ? { "aria-describedby": field.describedBy } : {})}
    />
  );
}

/** Empties an optional date again; the picker itself has no way to. */
function ClearDate({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="self-start"
      onClick={onClear}
      aria-label={`Clear ${label.toLowerCase()} date`}
    >
      Clear
    </Button>
  );
}

const NO_SALE = { value: "", label: "Choose a sale" };

/** An owner or admin lets one buyer agent bid for the organisation. */
export function AuthoriseBuyerAgentDialog({
  legalEntityId,
  entityName,
  agent,
  sales,
  open,
  onOpenChange,
  current,
}: Props) {
  const router = useRouter();
  const ids = useId();
  const fieldId = (name: string) => `${ids}-${name}`;
  const blank = (): AuthorisationDraft =>
    current
      ? draftFromAuthorisation(current)
      : { ...EMPTY_AUTHORISATION_DRAFT, memberUserId: agent.userId };
  const [draft, setDraft] = useState<AuthorisationDraft>(blank);
  const [errors, setErrors] = useState<AuthorisationDraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const today = londonToday();

  const update = (patch: Partial<AuthorisationDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (attempted) setErrors(validateAuthorisationDraft(next, today));
  };

  const reset = () => {
    setDraft(blank());
    setErrors({});
    setAttempted(false);
    setFailedSubmits(0);
    setFailure(null);
  };

  const summary: ErrorSummaryItem[] = (
    [
      ["saleId", "sale"],
      ["limit", "limit"],
      ["totalLimit", "totalLimit"],
      ["startDay", "start"],
      ["endDay", "end"],
    ] as const
  ).flatMap(([name, id]) => {
    const message = errors[name];
    return message ? [{ fieldId: fieldId(id), message }] : [];
  });

  const submit = () => {
    const found = validateAuthorisationDraft(draft, today);
    setErrors(found);
    setAttempted(true);
    if (Object.keys(found).length > 0) {
      setFailedSubmits((count) => count + 1);
      return;
    }
    setFailure(null);
    startTransition(async () => {
      const result = await authoriseBuyerAgentAction(legalEntityId, draft);
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setFailure(result.error);
        return;
      }
      notify.success(
        current
          ? `${agent.name}'s limits are updated`
          : `${agent.name} can now bid for ${entityName}`,
      );
      onOpenChange(false);
      reset();
      router.refresh();
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
        if (!next) reset();
      }}
      title={current ? `Change limits for ${agent.name}` : `Authorise ${agent.name}`}
      description={
        current
          ? `Saving replaces the limits ${agent.name} bids under now. Bids already placed stand.`
          : `Let ${agent.name} bid for ${entityName}. You can change or revoke this at any time.`
      }
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              onOpenChange(false);
              reset();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" form={fieldId("form")} variant="primary" loading={busy}>
            {busy ? (current ? "Saving…" : "Authorising…") : current ? "Save limits" : "Authorise"}
          </Button>
        </>
      }
    >
      <form
        id={fieldId("form")}
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <ErrorSummary errors={summary} focusKey={failedSubmits} />
        {failure ? <Notice tone="danger" alert title={failure} /> : null}
        <RadioCardGroup
          legend="Which sales"
          value={draft.scope}
          onValueChange={(scope) =>
            update({
              scope: scope as AuthorisationDraft["scope"],
              ...(scope === "all" ? { saleId: "" } : {}),
            })
          }
          options={[
            { value: "all", label: "All sales", description: "Any sale they can register for" },
            {
              value: "sale",
              label: "One sale",
              description: sales.length > 0 ? "Only the sale you choose" : "No sales are open now",
              disabled: sales.length === 0,
            },
          ]}
        />
        {draft.scope === "sale" ? (
          <Field label="Sale" id={fieldId("sale")} error={errors.saleId}>
            <NativeSelect
              value={draft.saleId}
              onValueChange={(saleId) => update({ saleId })}
              options={[
                NO_SALE,
                ...sales.map((sale) => ({
                  value: sale.id,
                  label: `${sale.title} · ${formatLondonDay(sale.startTime)}`,
                })),
              ]}
            />
          </Field>
        ) : null}
        <Field
          label="Bid limit"
          optional
          id={fieldId("limit")}
          description="The most they can bid on a lot, maximum bids included. Leave empty for no limit."
          error={errors.limit}
        >
          <TextInput
            inputMode="decimal"
            autoComplete="off"
            placeholder="10,000"
            className="tabular-nums"
            leading={
              <span aria-hidden className="text-lax-muted">
                £
              </span>
            }
            value={draft.limit}
            onChange={(event) => update({ limit: event.target.value })}
          />
        </Field>
        <Field
          label="Total limit"
          optional
          id={fieldId("totalLimit")}
          description="The most they can have committed at once, across these sales. Leave empty for no total."
          error={errors.totalLimit}
        >
          <TextInput
            inputMode="decimal"
            autoComplete="off"
            placeholder="25,000"
            className="tabular-nums"
            leading={
              <span aria-hidden className="text-lax-muted">
                £
              </span>
            }
            value={draft.totalLimit}
            onChange={(event) => update({ totalLimit: event.target.value })}
          />
        </Field>
        <FieldRow>
          <Field
            label="Starts"
            optional
            id={fieldId("start")}
            description="Today if left empty."
            error={errors.startDay}
          >
            <FieldDatePicker
              value={draft.startDay}
              onChange={(day) => update({ startDay: day })}
              min={today}
              formatValue={formatDay}
              placeholder="Choose a date"
            />
            {draft.startDay ? (
              <ClearDate label="Starts" onClear={() => update({ startDay: "" })} />
            ) : null}
          </Field>
          <Field
            label="Ends"
            optional
            id={fieldId("end")}
            description="Until you revoke it if left empty."
            error={errors.endDay}
          >
            <FieldDatePicker
              value={draft.endDay}
              onChange={(day) => update({ endDay: day })}
              min={draft.startDay || today}
              formatValue={formatDay}
              placeholder="Choose a date"
            />
            {draft.endDay ? (
              <ClearDate label="Ends" onClear={() => update({ endDay: "" })} />
            ) : null}
          </Field>
        </FieldRow>
      </form>
    </Dialog>
  );
}
