"use client";

import {
  ChangePaddleDialog,
  type PaddleChangeTarget,
} from "@/components/admin/change-paddle-dialog";
import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { adminUndoCheckInResultAction } from "@/lib/actions/admin";
import { checkInBidder } from "@/lib/admin/saleroom/check-in.client";
import type { AdminExpectedGuestRow } from "@/lib/data/http/admin-expected-guests.server";
import {
  paddleTakenMessage,
  saleroomCheckInErrorMessage,
} from "@/lib/saleroom/check-in-error-messages";
import { notify } from "@/lib/ui/notify";
import {
  EnumSelect,
  Field,
  Notice,
  type OverflowAction,
  StaffButton,
  StaffDialog,
  TextInput,
} from "@auction/staff-ui";
import type { SaleDeliveryMode } from "@auction/types";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { PADDLE_NUMBER_RANGE_MESSAGE, paddleNumberSchema } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  accountBlockers,
  defaultGuestEntityId,
  guestDisplayName,
  hasNoBuyingEntity,
} from "./guest-helpers";

type Step = { guest: AdminExpectedGuestRow; assignPaddle: boolean };

function parseOptionalPaddle(text: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, value: null };
  const parsed = /^\d+$/.test(trimmed) ? paddleNumberSchema.safeParse(trimmed) : null;
  return parsed?.success ? { ok: true, value: parsed.data } : { ok: false };
}

const PADDLE_ERROR = `${PADDLE_NUMBER_RANGE_MESSAGE}, or leave it blank.`;
const PADDLE_ID = "guest-check-in-paddle";

/** Checks a guest in: the buying entity when there is a choice, the paddle when one is wanted, then confirm. */
function GuestStepDialog({
  saleId,
  step,
  onClose,
}: {
  saleId: string;
  step: Step | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [entityId, setEntityId] = useState(() => (step ? defaultGuestEntityId(step.guest) : ""));
  const [paddle, setPaddle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [busy, startTransition] = useTransition();
  // A refusal from the server arrives while the field is still disabled (`busy`), where focus
  // cannot land; it is carried here and acted on once the transition has ended.
  const [refocus, setRefocus] = useState(false);

  const guest = step?.guest;
  const name = guest ? guestDisplayName(guest) : "";
  const heldPaddle = guest?.saleRegistration?.paddleNumber ?? null;
  const choosesPaddle = step?.assignPaddle === true;
  const entities = guest?.eligibleEntities ?? [];
  const choosesEntity = entities.length > 1;
  // The paddle is the only field that can fail (the entity choice is a select with a default), so
  // its message sits under it and a failed submit moves focus there. No summary.
  const { fail, announce } = useFormErrors({
    fieldCount: choosesPaddle ? 1 : 0,
    singleFieldId: PADDLE_ID,
  });

  useEffect(() => {
    if (!refocus || busy) return;
    setRefocus(false);
    fail();
  }, [refocus, busy, fail]);

  const validate = (text: string) => (parseOptionalPaddle(text).ok ? null : PADDLE_ERROR);

  const submit = () => {
    if (!step) return;
    if (choosesPaddle) {
      const found = validate(paddle);
      setError(found);
      setAttempted(true);
      if (found) {
        fail();
        return;
      }
    }
    const parsed = parseOptionalPaddle(paddle);
    const chosen = parsed.ok ? parsed.value : null;
    setFailure(null);
    startTransition(async () => {
      const result = await checkInBidder({
        saleId,
        userId: step.guest.userId,
        buyerLegalEntityId: entityId,
        assignPaddle: step.assignPaddle,
        ...(step.assignPaddle && chosen != null ? { paddleNumber: chosen } : {}),
      });
      if (!result.ok || !result.data) {
        if (result.ok) {
          setFailure("Check-in failed.");
        } else if (result.errorCode === "paddle_taken" && chosen != null) {
          // The refusal belongs under the paddle field, not in a banner.
          setError(paddleTakenMessage(chosen));
          setRefocus(true);
        } else {
          setFailure(saleroomCheckInErrorMessage(result.errorCode, result.error));
        }
        return;
      }
      if (step.assignPaddle && result.data.paddleNumber != null) {
        notify.success(`${name} checked in with paddle ${result.data.paddleNumber}`);
      } else {
        notify.success("Marked present", { description: name });
      }
      onClose();
      router.refresh();
    });
  };

  const title = !step
    ? ""
    : !step.assignPaddle
      ? `Mark ${name} present`
      : heldPaddle != null
        ? `Check in ${name}`
        : `Check ${name} in with a paddle`;

  return (
    <StaffDialog
      open={step !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={title}
      description={
        step && !step.assignPaddle
          ? "They are recorded as attending. A paddle can be given later."
          : heldPaddle != null
            ? `They keep paddle ${heldPaddle}. Type another number only to give them a different one.`
            : "Leave the number blank to give the next free paddle."
      }
      initialFocusRef={cancelRef}
      footer={
        <>
          <StaffButton ref={cancelRef} variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </StaffButton>
          <StaffButton variant="primary" loading={busy} onClick={submit}>
            {step && !step.assignPaddle ? "Mark present" : "Check in"}
          </StaffButton>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {failure ? (
          <Notice tone="danger" alert title="That did not go through">
            {failure}
          </Notice>
        ) : null}
        {choosesEntity ? (
          <Field label="Buying as" description="The entity this guest bids for in the room.">
            <EnumSelect
              value={entityId || null}
              onValueChange={setEntityId}
              options={entities.map((entity) => ({
                value: entity.id,
                label: entity.displayName,
              }))}
            />
          </Field>
        ) : null}
        {choosesPaddle ? (
          <Field
            id={PADDLE_ID}
            label="Paddle number"
            description="A whole number from 100 to 99999 that no one else has held in this sale."
            optional
            error={error}
            announce={announce}
            disabled={busy}
          >
            <TextInput
              inputMode="numeric"
              autoComplete="off"
              placeholder={heldPaddle != null ? `Keep ${heldPaddle}` : "Next free paddle"}
              value={paddle}
              onChange={(event) => {
                setPaddle(event.target.value);
                if (attempted) setError(validate(event.target.value));
              }}
            />
          </Field>
        ) : null}
      </form>
    </StaffDialog>
  );
}

/**
 * What staff can do with an expected guest at the door, from the row's `…` menu: mark present,
 * check in (keeping the paddle they hold, or giving one), change the paddle, undo the check-in,
 * or open the profile when something blocks check-in.
 */
export function useExpectedGuestActions(saleId: string, deliveryMode: SaleDeliveryMode) {
  const confirm = useStaffConfirm();
  const { ask } = confirm;
  const [step, setStep] = useState<Step | null>(null);
  const [changing, setChanging] = useState<PaddleChangeTarget | null>(null);
  const hybrid = deliveryMode === "hybrid";

  const actionsFor = useCallback(
    (guest: AdminExpectedGuestRow): OverflowAction[] => {
      const name = guestDisplayName(guest);
      const registration = guest.saleRegistration;
      const blockers = accountBlockers(guest);
      const blockedReason =
        blockers.length > 0
          ? "Resolve the account issues first"
          : hasNoBuyingEntity(guest)
            ? "Set the guest up at the desk first"
            : undefined;
      const gate = blockedReason ? { disabledReason: blockedReason } : {};
      const hasPaddle = registration?.paddleNumber != null;
      const present = registration?.checkedInAt != null;
      const actions: OverflowAction[] = [];

      if (!present && hybrid && !hasPaddle) {
        actions.push({
          id: "present",
          label: "Mark present",
          onSelect: () => setStep({ guest, assignPaddle: false }),
          ...gate,
        });
      }
      if (!hasPaddle || !present) {
        // A guest who holds a paddle and has not arrived checks in with it: after Undo check-in
        // this is the way back.
        actions.push({
          id: "paddle",
          label: hasPaddle ? "Check in" : hybrid ? "Give paddle" : "Assign paddle",
          onSelect: () => setStep({ guest, assignPaddle: true }),
          ...gate,
        });
      }
      if (hasPaddle && registration) {
        actions.push({
          id: "change",
          label: "Change paddle",
          onSelect: () =>
            setChanging({
              registrationId: registration.registrationId,
              bidder: name,
              paddleNumber: registration.paddleNumber,
            }),
        });
      }
      if (present && registration) {
        actions.push({
          id: "undo-check-in",
          label: "Undo check-in",
          onSelect: () =>
            ask({
              title: `Undo check-in for ${name}?`,
              description:
                registration.paddleNumber != null
                  ? `They keep paddle ${registration.paddleNumber}.`
                  : "They are shown as not arrived.",
              confirmLabel: "Undo check-in",
              run: async () => {
                const result = await adminUndoCheckInResultAction({
                  saleId,
                  registrationId: registration.registrationId,
                });
                return result.ok
                  ? { ok: true }
                  : { ok: false, error: result.error, errorCode: result.errorCode };
              },
              success: `Check-in undone for ${name}`,
            }),
        });
      }
      if (hasNoBuyingEntity(guest)) {
        actions.push({ id: "desk", label: "Open desk check-in", href: "#check-in" });
      }
      actions.push({
        id: "client",
        label: "Open client",
        href: `/admin/clients/${encodeURIComponent(guest.userId)}`,
      });
      return actions;
    },
    [ask, hybrid, saleId],
  );

  const dialogs = (
    <>
      {confirm.dialog}
      <GuestStepDialog
        key={step ? `check-in-${step.guest.rsvpId}-${step.assignPaddle}` : "closed"}
        saleId={saleId}
        step={step}
        onClose={() => setStep(null)}
      />
      {changing ? (
        <ChangePaddleDialog
          key={changing.registrationId}
          saleId={saleId}
          target={changing}
          open
          onOpenChange={(open) => {
            if (!open) setChanging(null);
          }}
        />
      ) : null}
    </>
  );

  return { actionsFor, dialogs };
}
