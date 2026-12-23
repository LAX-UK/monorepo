"use client";

import { useAdminAction } from "@/components/use-admin-action.client";
import {
  recordFulfilmentPossession,
  updateFulfilment,
} from "@/server/application/admin-operations-actions.server";
import {
  type FulfilmentEditErrors,
  checkFulfilmentEdit,
  fulfilmentEditPermission,
  fulfilmentMoveKind,
  fulfilmentMoveLabel,
  movesNeedTracking,
  possessionDefault,
} from "@/server/domain/fulfilment-edit.vm";
import {
  fulfilmentNextOptions,
  fulfilmentOptionLabel,
  presentFulfilmentStatus,
} from "@/server/domain/order-detail.vm";
import {
  type AdminOrderDetail,
  FULFILMENT_CARRIER_MAX_LENGTH,
  FULFILMENT_TRACKING_NUMBER_MAX_LENGTH,
} from "@auction/shop-contracts";
import type { ShopFulfilmentStatus } from "@auction/shop-domain";
import {
  DateTimeInput,
  EnumSelect,
  Field,
  FieldRow,
  FormActions,
  FormErrorSummary,
  KeyValueList,
  MappedStatusBadge,
  Section,
  StaffButton,
  TextInput,
  formatStaffDateTime,
  useBeforeUnloadGuard,
} from "@auction/staff-ui";
import { PenLine } from "@auction/staff-ui/icons";
import { useEffect, useId, useState } from "react";

type FulfilmentRecord = NonNullable<AdminOrderDetail["fulfilmentRecord"]>;

/** What moving a fulfilment on needs to know about it. */
export type FulfilmentMoveTarget = Pick<
  FulfilmentRecord,
  "fulfilmentId" | "status" | "carrier" | "trackingNumber" | "possessionAt"
>;

/**
 * The order's fulfilment: its status, tracking and possession as facts, and Edit to move it on in
 * place. Only the statuses it can reach next are offered. Moving to a delivered, collected or
 * stored status records when the customer took possession; moving into the post records the
 * carrier and tracking number. Staff who cannot change fulfilment see the facts without Edit.
 */
export function FulfilmentSection({
  fulfilment,
  fallbackOption,
  paidAt,
  canEdit,
}: {
  fulfilment: FulfilmentRecord | null;
  /** The order's chosen delivery option, shown before a fulfilment record exists. */
  fallbackOption: string;
  paidAt: string | null;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const options = fulfilment ? fulfilmentNextOptions(fulfilment.status) : [];
  const permission = fulfilmentEditPermission({ canEdit, nextStatusCount: options.length });

  if (!fulfilment) {
    return (
      <Section title="Fulfilment" description={fulfilmentOptionLabel(fallbackOption)}>
        <p className="text-staff-sm text-staff-muted">Fulfilment starts once the order is paid.</p>
      </Section>
    );
  }

  return (
    <Section
      id="fulfilment"
      title="Fulfilment"
      description={fulfilmentOptionLabel(fulfilment.option)}
      action={
        <>
          <MappedStatusBadge status={fulfilment.status} present={presentFulfilmentStatus} />
          {permission.kind === "editable" && !editing ? (
            <StaffButton
              variant="ghost"
              size="sm"
              requires="fulfilment.write"
              icon={<PenLine aria-hidden />}
              onClick={() => setEditing(true)}
            >
              Edit
            </StaffButton>
          ) : null}
        </>
      }
    >
      {editing ? (
        <FulfilmentEditForm
          fulfilment={fulfilment}
          paidAt={paidAt}
          onDone={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <KeyValueList
            items={[
              {
                label: "Tracking",
                value: fulfilment.trackingNumber
                  ? `${fulfilment.carrier ?? "Carrier"} ${fulfilment.trackingNumber}`
                  : null,
                ...(fulfilment.trackingNumber ? { copyValue: fulfilment.trackingNumber } : {}),
              },
              {
                label: "Possession",
                value: fulfilment.possessionAt
                  ? formatStaffDateTime(fulfilment.possessionAt)
                  : "Not recorded",
              },
              { label: "Last updated", value: formatStaffDateTime(fulfilment.updatedAt) },
            ]}
          />
          {permission.kind === "final" ? (
            <p className="text-staff-sm text-staff-muted">
              {presentFulfilmentStatus(fulfilment.status).label} is final, so there is nothing
              further to change.
            </p>
          ) : null}
        </div>
      )}
    </Section>
  );
}

/**
 * Moves a fulfilment to one of the statuses it can reach next, asking for possession time or
 * carrier and tracking where the move needs them. Used on the order page and in the fulfilment
 * list's panel; a failed save stays in the form.
 */
export function FulfilmentEditForm({
  fulfilment,
  paidAt,
  onDone,
  onDirtyChange,
  cancelLabel = "Cancel",
}: {
  fulfilment: FulfilmentMoveTarget;
  paidAt: string | null;
  onDone: () => void;
  /** Told when a move is chosen or cleared, so a panel can warn before closing. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Null leaves Cancel out, where the surrounding panel already closes. */
  cancelLabel?: string | null;
}) {
  const mutation = useAdminAction();
  const options = fulfilmentNextOptions(fulfilment.status);
  const possessionRecorded = Boolean(fulfilment.possessionAt);
  const [status, setStatus] = useState<ShopFulfilmentStatus | null>(null);
  const [carrier, setCarrier] = useState(fulfilment.carrier ?? "");
  const [tracking, setTracking] = useState(fulfilment.trackingNumber ?? "");
  const [now] = useState(() => new Date());
  // Possession defaults to now (London time in the field); staff change it when it was earlier.
  const [possessionAt, setPossessionAt] = useState<string | null>(() => possessionDefault(now));
  const [submits, setSubmits] = useState(0);
  const idPrefix = useId();

  const kind = status ? fulfilmentMoveKind(status, { possessionRecorded }) : null;
  const showTracking = status !== null && movesNeedTracking(status);
  const showPossession = kind === "possession";
  const dirty = status !== null;
  useBeforeUnloadGuard(dirty);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const checked = checkFulfilmentEdit({
    status,
    carrier,
    tracking,
    possessionAt,
    possessionRecorded,
    paidAt,
    now,
  });
  // Errors show after the first Save, then clear as each field is put right.
  const errors: FulfilmentEditErrors = submits > 0 && !checked.ok ? checked.errors : {};
  // The owner rule: a one-field form shows its error inline only; with two or more fields visible
  // there is a summary as well. "Move to" is always there; possession adds one, tracking adds two.
  const visibleFields = 1 + (showPossession ? 1 : 0) + (showTracking ? 2 : 0);
  const summaryErrors =
    visibleFields >= 2
      ? [
          ...(errors.status ? [{ fieldId: `${idPrefix}-status`, message: errors.status }] : []),
          ...(errors.possessionAt
            ? [{ fieldId: `${idPrefix}-possession`, message: errors.possessionAt }]
            : []),
          ...(errors.carrier ? [{ fieldId: `${idPrefix}-carrier`, message: errors.carrier }] : []),
          ...(errors.tracking
            ? [{ fieldId: `${idPrefix}-tracking`, message: errors.tracking }]
            : []),
        ]
      : [];

  const save = async () => {
    setSubmits((count) => count + 1);
    if (!checked.ok) return;
    const request = checked.request;
    const ok = await mutation.run(
      () =>
        request.kind === "possession"
          ? recordFulfilmentPossession({
              fulfilmentId: fulfilment.fulfilmentId,
              status: request.status,
              possessionAt: request.possessionAt,
              idempotencyKey: mutation.idempotencyKey,
            })
          : updateFulfilment({
              fulfilmentId: fulfilment.fulfilmentId,
              status: request.status,
              ...(request.carrier ? { carrier: request.carrier } : {}),
              ...(request.trackingNumber ? { trackingNumber: request.trackingNumber } : {}),
              idempotencyKey: mutation.idempotencyKey,
            }),
      request.kind === "possession"
        ? "Possession recorded"
        : `Fulfilment moved to ${presentFulfilmentStatus(request.status).label.toLowerCase()}`,
      "update this fulfilment",
    );
    if (ok) {
      onDirtyChange?.(false);
      onDone();
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {mutation.error}
      <FormErrorSummary focusKey={submits} errors={summaryErrors} />
      <Field label="Move to" id={`${idPrefix}-status`} error={errors.status}>
        <EnumSelect
          value={status}
          onValueChange={setStatus}
          options={options}
          placeholder="Choose the next status"
        />
      </Field>
      {showPossession ? (
        <Field
          label="Customer took possession"
          id={`${idPrefix}-possession`}
          description="When the customer received or collected the work; now, unless it was earlier. It starts their cancellation period."
          error={errors.possessionAt}
        >
          <DateTimeInput
            value={possessionAt}
            onValueChange={setPossessionAt}
            {...(paidAt ? { min: paidAt } : {})}
            max={now.toISOString()}
          />
        </Field>
      ) : null}
      {showTracking ? (
        <FieldRow>
          <Field label="Carrier" id={`${idPrefix}-carrier`} optional error={errors.carrier}>
            <TextInput
              value={carrier}
              onChange={(event) => setCarrier(event.target.value)}
              maxLength={FULFILMENT_CARRIER_MAX_LENGTH}
              placeholder="Royal Mail"
            />
          </Field>
          <Field
            label="Tracking number"
            id={`${idPrefix}-tracking`}
            optional
            error={errors.tracking}
          >
            <TextInput
              value={tracking}
              onChange={(event) => setTracking(event.target.value)}
              maxLength={FULFILMENT_TRACKING_NUMBER_MAX_LENGTH}
              autoComplete="off"
            />
          </Field>
        </FieldRow>
      ) : null}
      <FormActions>
        {cancelLabel ? (
          <StaffButton variant="ghost" onClick={onDone} disabled={mutation.pending}>
            {cancelLabel}
          </StaffButton>
        ) : null}
        <StaffButton type="submit" variant="primary" loading={mutation.pending}>
          {fulfilmentMoveLabel(status)}
        </StaffButton>
      </FormActions>
      {mutation.stepUpDialog}
    </form>
  );
}
