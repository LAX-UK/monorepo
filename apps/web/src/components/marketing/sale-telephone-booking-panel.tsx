"use client";

import { moneyFieldValue } from "@/lib/forms/money-field";
import { createTelephoneBooking } from "@/lib/telephone/telephone-booking-api";
import {
  type TelephoneBookingFormValues,
  telephoneBookingFormSchema,
  telephoneBookingRequestFields,
} from "@/lib/telephone/telephone-booking-form";
import type { TelephoneBookingSnapshot } from "@/lib/telephone/telephone-booking-types";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@auction/ui/components/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@auction/ui/components/select";
import { Textarea } from "@auction/ui/components/textarea";
import { Button } from "@auction/ui/lax/button";
import { MoneyInput } from "@auction/ui/lax/money-input";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

export type TelephoneBookingPanelEntity = {
  id: string;
  displayName: string;
  memberRole: string;
};

export type SaleTelephoneBookingPanelFormProps = {
  saleId: string;
  buyerEntities: TelephoneBookingPanelEntity[];
  /** The number staff will call, as shown to the bidder. */
  contactNumber: string | null;
  onBooked: (booking: TelephoneBookingSnapshot) => void;
};

/**
 * The request form of the telephone booking card. It is its own download (react-hook-form, the form controls and
 * the validation schema): only an eligible bidder reaches it, as the section nears the screen.
 */
export function SaleTelephoneBookingPanelForm({
  saleId,
  buyerEntities,
  contactNumber,
  onBooked,
}: SaleTelephoneBookingPanelFormProps) {
  const [rootError, setRootError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const defaultEntity =
    buyerEntities.find((e) => e.memberRole === "individual") ?? buyerEntities[0];

  const form = useForm<TelephoneBookingFormValues>({
    resolver: zodResolver(telephoneBookingFormSchema),
    defaultValues: {
      buyerLegalEntityId: defaultEntity?.id ?? "",
      authorizedMaxPence: null,
      buyerNotes: "",
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setRootError(null);
    startTransition(async () => {
      const result = await createTelephoneBooking({
        saleId,
        buyerLegalEntityId: values.buyerLegalEntityId,
        ...telephoneBookingRequestFields(values),
      });
      if (!result.ok) {
        setRootError(result.message);
        return;
      }
      onBooked(result.booking);
    });
  });

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {rootError ? <p className="text-sm text-error">{rootError}</p> : null}
        <FormField
          control={form.control}
          name="buyerLegalEntityId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Buyer profile</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select profile" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {buyerEntities.map((entity) => (
                    <SelectItem key={entity.id} value={entity.id}>
                      {entity.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="authorizedMaxPence"
          render={({ field: { value, onChange, ...field } }) => (
            <FormItem>
              <FormLabel>Authorised maximum (optional)</FormLabel>
              <FormControl>
                <MoneyInput
                  {...field}
                  value={Number.isNaN(value) ? null : value}
                  onValueChange={(_pence, parsed) => onChange(moneyFieldValue(parsed))}
                  placeholder="e.g. £5,000"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="buyerNotes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes for the clerk (optional)</FormLabel>
              <FormControl>
                <Textarea {...field} rows={3} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <p className="font-body text-xs text-on-surface-variant">
          We will call {contactNumber} when your lot is approaching the block.
        </p>
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Submitting…" : "Request telephone line"}
        </Button>
      </form>
    </Form>
  );
}
