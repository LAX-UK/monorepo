"use client";

import { submitAbsenteeBidRequest } from "@/app/(marketing)/lot/[slug]/[id]/onsite-participation-actions";
import { TelephoneBookingRequestForm } from "@/components/marketing/telephone-booking-request-form";
import { SITE_SUPPORT_EMAIL } from "@/lib/brand";
import { moneyFieldValue } from "@/lib/forms/money-field";
import { useActionForm } from "@/lib/forms/use-action-form";
import { useFormErrorSummary } from "@/lib/forms/use-form-error-summary";
import { zodFormResolver } from "@/lib/forms/zod-form-resolver";
import {
  type AbsenteeBidFormValues,
  type OnsiteParticipationContext,
  absenteeBidFormSchema,
  buildAbsenteeMailto,
} from "@/lib/onsite/participation-request-input";
import type { TelephoneBookingSnapshot } from "@/lib/telephone/telephone-booking-types";
import { TelephoneParticipationGate } from "@/lib/telephone/telephone-participation-gate";
import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextArea, TextInput } from "@auction/ui/lax/input";
import { MoneyInput } from "@auction/ui/lax/money-input";
import { Notice } from "@auction/ui/lax/notice";
import { cn } from "@auction/ui/lib/utils";
import { Mail, Phone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Controller } from "react-hook-form";

type Entity = {
  id: string;
  displayName: string;
  memberRole: string;
};

type FormShellProps = {
  trigger: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  done: boolean;
  doneMessage: ReactNode;
};

type AbsenteeProps = {
  ctx: OnsiteParticipationContext;
  triggerClassName?: string;
};

export function OnsiteAbsenteeBidForm({ ctx, triggerClassName }: AbsenteeProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const ids = useId();
  const fieldIds = {
    maxHammerBidPence: `${ids}-max`,
    name: `${ids}-name`,
    email: `${ids}-email`,
    phone: `${ids}-phone`,
    billingAddress: `${ids}-address`,
  };
  const { form, onSubmit, isSubmitting, rootError } = useActionForm<AbsenteeBidFormValues>({
    resolver: zodFormResolver(absenteeBidFormSchema),
    defaultValues: {
      maxHammerBidPence: null,
      name: "",
      email: "",
      phone: "",
      billingAddress: "",
      website: "",
    },
    action: (values) => submitAbsenteeBidRequest(ctx, values),
    onSuccess: () => {
      setDone(true);
      const mailto = buildAbsenteeMailto(ctx, form.getValues(), SITE_SUPPORT_EMAIL);
      window.location.href = mailto;
    },
    toastFailure: false,
    focusInvalidField: false,
  });
  const summary = useFormErrorSummary(form, fieldIds);
  const errors = form.formState.errors;

  return (
    <FormShell
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          // The form outlives its dialog: clear values, errors and the "Error: " page title.
          form.reset();
          setDone(false);
        }
      }}
      done={done}
      doneMessage="Request received. If your email client did not open, use the mailto fallback below or contact support directly."
      title="Submit absentee bid"
      description="Set a confidential maximum hammer price. Our team will confirm receipt and execute bids on your behalf in the saleroom."
      trigger={
        <Button
          variant="primary"
          className={cn("w-full gap-1.5", triggerClassName)}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Mail className="size-3.5" />
          Submit Bid Form
        </Button>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <ErrorSummary errors={summary.errors} focusKey={summary.focusKey} />
        {rootError ? <FocusedFailure key={rootError} message={rootError} /> : null}
        <Field
          label="Maximum hammer bid"
          id={fieldIds.maxHammerBidPence}
          error={errors.maxHammerBidPence?.message}
        >
          <Controller
            control={form.control}
            name="maxHammerBidPence"
            render={({ field: { value, onChange, ...field } }) => (
              <MoneyInput
                {...field}
                value={Number.isNaN(value) ? null : value}
                onValueChange={(_pence, parsed) => onChange(moneyFieldValue(parsed))}
                placeholder="e.g. £5,000"
              />
            )}
          />
        </Field>
        <Field label="Full name" id={fieldIds.name} error={errors.name?.message}>
          <TextInput {...form.register("name")} autoComplete="name" />
        </Field>
        <Field label="Email" id={fieldIds.email} error={errors.email?.message}>
          <TextInput {...form.register("email")} type="email" autoComplete="email" />
        </Field>
        <Field label="Phone" id={fieldIds.phone} error={errors.phone?.message}>
          <TextInput {...form.register("phone")} type="tel" autoComplete="tel" />
        </Field>
        <Field
          label="Billing address"
          id={fieldIds.billingAddress}
          error={errors.billingAddress?.message}
        >
          <TextArea {...form.register("billingAddress")} rows={3} />
        </Field>
        <input
          type="text"
          {...form.register("website")}
          className="hidden"
          tabIndex={-1}
          autoComplete="off"
        />
        <div className="flex flex-col gap-2 pt-2">
          <Button variant="primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Submitting…" : "Submit request"}
          </Button>
          <Button type="button" variant="secondary" asChild>
            <a href={buildAbsenteeMailto(ctx, form.getValues(), SITE_SUPPORT_EMAIL)}>
              Use email client instead
            </a>
          </Button>
        </div>
      </form>
    </FormShell>
  );
}

/**
 * A server failure, shown at the top of a sheet while focus is on Submit: it takes focus when it
 * appears (a new message remounts it) so it is announced and in view.
 */
function FocusedFailure({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <Notice tone="danger" alert title={message} />
    </div>
  );
}

function FormShell({
  trigger,
  title,
  description,
  children,
  open,
  onOpenChange,
  done,
  doneMessage,
}: FormShellProps) {
  return (
    <>
      {trigger}
      <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
        {done ? (
          <output
            className="block rounded-lax-card border border-lax-line bg-lax-sunken px-4 py-5 text-lax-ui text-lax-fg"
            aria-live="polite"
          >
            {doneMessage}
          </output>
        ) : (
          children
        )}
      </Dialog>
    </>
  );
}

type TelephoneProps = {
  ctx: OnsiteParticipationContext;
  saleId: string;
  lotId: string;
  loginNextPath: string;
  isAuthenticated: boolean;
  kycApproved: boolean;
  mobile: string | null;
  phoneNumberVerified?: boolean;
  mobileDisplay?: string | null;
  buyerEntities: Entity[];
  existingBooking?: TelephoneBookingSnapshot | null;
  orgModuleEnabled?: boolean;
  triggerClassName?: string;
};

export function OnsiteTelephoneBidForm({
  ctx,
  saleId,
  lotId,
  loginNextPath,
  isAuthenticated,
  kycApproved,
  mobile,
  phoneNumberVerified = false,
  mobileDisplay,
  buyerEntities,
  existingBooking = null,
  orgModuleEnabled = true,
  triggerClassName,
}: TelephoneProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [createdBookingId, setCreatedBookingId] = useState<string | null>(null);

  return (
    <FormShell
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setDone(false);
          setCreatedBookingId(null);
        }
      }}
      done={done}
      doneMessage={
        <div className="flex flex-col gap-3">
          <p>
            Telephone line requested for {ctx.saleTitle}
            {ctx.lotNumber != null ? ` · Lot ${ctx.lotNumber}` : ""}. Our team will confirm before
            your lot opens.
          </p>
          {createdBookingId ? (
            <Button variant="secondary" asChild>
              <Link href={`/bids/telephone/${createdBookingId}`}>View booking</Link>
            </Button>
          ) : null}
        </div>
      }
      title="Request telephone line"
      description="Register for a live telephone bidding line. A representative will call you before this lot opens."
      trigger={
        <Button
          variant="secondary"
          className={cn("w-full gap-1.5", triggerClassName)}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Phone className="size-3.5" />
          Request Line
        </Button>
      }
    >
      <TelephoneParticipationGate
        isAuthenticated={isAuthenticated}
        kycApproved={kycApproved}
        mobile={mobile}
        phoneNumberVerified={phoneNumberVerified}
        {...(mobileDisplay ? { mobileDisplay } : {})}
        buyerEntities={buyerEntities}
        loginNextPath={loginNextPath}
        orgModuleEnabled={orgModuleEnabled}
        existingBooking={existingBooking}
      >
        <TelephoneBookingRequestForm
          saleId={saleId}
          lotIds={[lotId]}
          buyerEntities={buyerEntities}
          contactNumber={mobileDisplay ?? mobile}
          submitLabel="Submit request"
          fullWidthSubmit
          onBooked={(booking) => {
            setCreatedBookingId(booking.id);
            setDone(true);
          }}
        />
      </TelephoneParticipationGate>
    </FormShell>
  );
}
