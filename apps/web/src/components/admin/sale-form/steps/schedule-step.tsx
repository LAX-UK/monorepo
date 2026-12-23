"use client";

import {
  findLotsOutsideSaleWindow,
  lotsForPendingWindow,
  parseSaleWindowFromForm,
} from "@/lib/admin/sale-lot-window-sync";
import { FormSection } from "@auction/staff-ui";
import { useMemo, useRef } from "react";
import { BuyerPremiumSection } from "./schedule-step/buyer-premium-section";
import { DeliveryModeField } from "./schedule-step/delivery-mode-field";
import { LotConflictAlert } from "./schedule-step/lot-conflict-alert";
import { ReadOnlyNotice } from "./schedule-step/read-only-notice";
import { ScheduleTimesSection } from "./schedule-step/schedule-times-section";
import { StreamUrlField } from "./schedule-step/stream-url-field";
import type { SaleScheduleStepProps } from "./schedule-step/types";
import { VenueLocationFields } from "./schedule-step/venue-location-fields";

export type { SaleScheduleStepProps, TierPreview } from "./schedule-step/types";

export function SaleScheduleStep({
  form,
  isDraft,
  savedTimeZone,
  timeZoneLocked = false,
  timeZoneFixedByAtg = false,
  isSaleroom,
  pending: _pending,
  fields,
  append,
  remove,
  tierBandPreview,
  formattedPreviewAddress,
  previewMapUrl,
  customMapUrl,
  postcodeIsValid,
  lots = [],
  lotsSetupHref,
  venues = [],
  streamUrlEditable,
  initialStreamUrl = "",
  streamUrlGateRef,
}: SaleScheduleStepProps) {
  const deliveryMode = form.watch("deliveryMode");
  const streamFieldEnabled = isSaleroom && (streamUrlEditable ?? isDraft);
  const streamBlurRef = useRef<(() => void) | null>(null);
  const startTime = form.watch("startTime");
  const endTime = form.watch("endTime");
  const timeZone = form.watch("timeZone");
  const lotConflicts = useMemo(() => {
    const window = parseSaleWindowFromForm({ deliveryMode, startTime, endTime, timeZone });
    if (!window || lots.length === 0) return [];
    return findLotsOutsideSaleWindow(
      lotsForPendingWindow(lots, savedTimeZone ?? window.timeZone, window),
      window,
    );
  }, [deliveryMode, endTime, lots, savedTimeZone, startTime, timeZone]);
  const pendingWindow = parseSaleWindowFromForm({ deliveryMode, startTime, endTime, timeZone });

  return (
    <>
      <LotConflictAlert
        lotConflicts={lotConflicts}
        pendingWindow={pendingWindow}
        {...(lotsSetupHref ? { lotsSetupHref } : {})}
      />

      <ReadOnlyNotice isDraft={isDraft} />

      <FormSection
        title="Format and venue"
        description="How the sale runs and, for a saleroom, where it is and its live stream."
      >
        <DeliveryModeField
          form={form}
          isDraft={isDraft}
          deliveryMode={deliveryMode}
          runsOnAtg={timeZoneFixedByAtg}
        />

        {isSaleroom ? (
          <>
            <StreamUrlField
              form={form}
              streamFieldEnabled={streamFieldEnabled}
              initialStreamUrl={initialStreamUrl}
              streamBlurRef={streamBlurRef}
              {...(streamUrlGateRef ? { streamUrlGateRef } : {})}
            />

            <VenueLocationFields
              form={form}
              isDraft={isDraft}
              venues={venues}
              formattedPreviewAddress={formattedPreviewAddress}
              previewMapUrl={previewMapUrl}
              customMapUrl={customMapUrl}
              postcodeIsValid={postcodeIsValid}
            />
          </>
        ) : null}
      </FormSection>

      <ScheduleTimesSection
        form={form}
        isDraft={isDraft}
        timeZoneLocked={timeZoneLocked}
        timeZoneFixedByAtg={timeZoneFixedByAtg}
        isSaleroom={isSaleroom}
      />

      <BuyerPremiumSection
        form={form}
        isDraft={isDraft}
        fields={fields}
        append={append}
        remove={remove}
        tierBandPreview={tierBandPreview}
        syncsToAtg={timeZoneFixedByAtg}
      />
    </>
  );
}
