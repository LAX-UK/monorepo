"use client";

import { requestUnsoldChoiceAction } from "@/lib/actions/consignment-after-sale";
import {
  UNSOLD_CHOICE_INTRO,
  UNSOLD_CHOICE_OPTIONS,
  UNSOLD_CHOICE_ORDER,
  type UnsoldChoiceHistoryEntry,
  type UnsoldChoiceViewModel,
} from "@/lib/seller/unsold-choice-view";
import { notify } from "@/lib/ui/notify";
import type { UnsoldLotChoiceKind } from "@auction/types";
import { RadioCardGroup } from "@auction/ui/components/radio-card-group";
import { Surface } from "@auction/ui/components/surface";
import { Button } from "@auction/ui/lax/button";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { CheckCircle2, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  submissionId: string;
  view: UnsoldChoiceViewModel;
  /** The choice already asked for, to start the form from when changing it. */
  current?: { choice: UnsoldLotChoiceKind; reserve: string | null } | null;
};

const RADIO_OPTIONS = UNSOLD_CHOICE_ORDER.map((value) => ({
  value,
  label: UNSOLD_CHOICE_OPTIONS[value].label,
  description: UNSOLD_CHOICE_OPTIONS[value].description,
}));

function History({ entries }: { entries: readonly UnsoldChoiceHistoryEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <ol className="space-y-2 border-t border-lax-line pt-4" aria-label="History">
      {entries.map((entry) => (
        <li key={entry.label} className="font-body text-sm text-lax-muted">
          <span className="text-lax-fg">{entry.label}</span> · {entry.by}, {entry.on}
        </li>
      ))}
    </ol>
  );
}

function ChoiceForm({
  submissionId,
  reserveHint,
  initial,
  onCancel,
}: {
  submissionId: string;
  reserveHint: string;
  initial: { choice: UnsoldLotChoiceKind; reserve: string | null } | null;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const reserveId = useId();
  const choiceId = useId();
  const [choice, setChoice] = useState<UnsoldLotChoiceKind | "">(initial?.choice ?? "");
  const [reserve, setReserve] = useState(initial?.reserve ?? "");
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Two fields can fail (the choice and the reserve), so the errors are listed at the top as well
  // as under the field.
  const { summaryOf } = useFormErrors({ fieldCount: 2 });
  const summary = choiceError ? [{ fieldId: choiceId, message: choiceError }] : [];

  const send = () => {
    if (!choice) {
      setChoiceError("Choose what happens next.");
      setFailedSubmits((count) => count + 1);
      return;
    }
    setChoiceError(null);
    setFailure(null);
    startTransition(async () => {
      const result = await requestUnsoldChoiceAction(submissionId, {
        choice,
        reserve: choice === "relist" ? reserve : null,
      });
      if (result.ok) {
        notify.success("Sent to your specialist");
        onCancel?.();
        router.refresh();
        return;
      }
      setFailure(result.error);
    });
  };

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <ErrorSummary errors={summaryOf(summary)} focusKey={failedSubmits} />
      <RadioCardGroup
        legend="What would you like us to do?"
        value={choice}
        onValueChange={(value) => {
          setChoice(value as UnsoldLotChoiceKind);
          setChoiceError(null);
        }}
        options={RADIO_OPTIONS.map((option, index) =>
          index === 0 ? { ...option, id: choiceId } : option,
        )}
        {...(choiceError ? { error: choiceError } : {})}
      />
      {choice === "relist" ? (
        <Field
          label="Lower reserve"
          optional
          id={reserveId}
          description={reserveHint}
          disabled={pending}
          className="max-w-xs"
        >
          <TextInput
            inputMode="decimal"
            autoComplete="off"
            placeholder="For example 4500"
            value={reserve}
            onChange={(event) => setReserve(event.target.value)}
          />
        </Field>
      ) : null}
      {failure ? <Notice tone="danger" alert title={failure} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Sending…" : "Send to your specialist"}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
            Keep my choice
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/**
 * "Choose what happens next" for a consigned lot that did not sell: the seller asks for a relist
 * (perhaps with a lower reserve), a private sale or its return, and a specialist confirms it.
 * Members who cannot choose see who can, then the choice once made.
 */
export function UnsoldLotChoicePanel({
  submissionId,
  view,
  current = null,
  deadline = null,
}: Props & {
  /** The date the choice is due ("12 Nov"), while nothing has been chosen. */
  deadline?: string | null;
}) {
  const [changing, setChanging] = useState(false);
  const intro = UNSOLD_CHOICE_INTRO[changing ? "choose" : view.mode];

  return (
    <section aria-labelledby="unsold-choice-heading" id="unsold" className="scroll-mt-24">
      <Surface variant="section" className="space-y-5" data-testid="unsold-choice">
        <div className="space-y-1">
          <h2
            id="unsold-choice-heading"
            className="font-headline text-lg font-semibold tracking-tight text-lax-fg"
          >
            {intro.heading}
          </h2>
          <p className="font-body text-sm text-lax-muted">{intro.intro}</p>
          {deadline && (view.mode === "choose" || view.mode === "waiting_on_admin") ? (
            <p className="font-body text-sm font-medium text-lax-fg">
              Choose by {deadline}. If no choice is made by then, a specialist will contact you.
            </p>
          ) : null}
        </div>

        {view.mode === "choose" ? (
          <ChoiceForm submissionId={submissionId} reserveHint={view.reserveHint} initial={null} />
        ) : null}

        {view.mode === "waiting_on_admin" ? (
          <p className="font-body text-sm text-lax-fg">{view.message}</p>
        ) : null}

        {view.mode === "paused" ? (
          <div className="space-y-4">
            <p className="font-body text-sm text-lax-fg">{view.message}</p>
            <Button asChild variant="secondary">
              <a href={view.contact.href}>{view.contact.label}</a>
            </Button>
          </div>
        ) : null}

        {view.mode === "requested" ? (
          changing ? (
            <ChoiceForm
              submissionId={submissionId}
              reserveHint={view.reserveHint}
              initial={current}
              onCancel={() => setChanging(false)}
            />
          ) : (
            <div className="space-y-4">
              <p className="flex items-start gap-2 font-body text-sm text-lax-fg">
                <Clock className="mt-0.5 size-4 shrink-0 text-lax-muted" aria-hidden />
                <span>
                  <span className="font-semibold">{view.summary}.</span> Waiting for your specialist
                  to confirm.
                </span>
              </p>
              {view.canChange ? (
                <Button type="button" variant="secondary" onClick={() => setChanging(true)}>
                  Change my choice
                </Button>
              ) : null}
              <History entries={view.history} />
            </div>
          )
        ) : null}

        {view.mode === "confirmed" ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 font-body text-sm text-lax-fg">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <span className="font-semibold">{view.summary}.</span>
            </p>
            {view.note ? (
              <div className="rounded-lg border border-lax-line bg-lax-sunken p-4">
                <p className="font-body text-xs text-lax-muted">Note from your specialist</p>
                <p className="mt-1 font-body text-sm text-lax-fg">{view.note}</p>
              </div>
            ) : null}
            <History entries={view.history} />
          </div>
        ) : null}
      </Surface>
    </section>
  );
}
