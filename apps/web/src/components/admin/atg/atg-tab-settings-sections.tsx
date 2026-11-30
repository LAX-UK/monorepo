"use client";

import { AtgSaleLinkSection } from "@/components/admin/atg/atg-sale-link-section";
import { AtgSaleroomLinkSection } from "@/components/admin/atg/atg-saleroom-link-section";
import { AtgSettingsSection } from "@/components/admin/atg/atg-settings-section";
import { windowsZoneId } from "@auction/datetime";
import { Notice } from "@auction/staff-ui";
import type { AtgSaleSyncView } from "@auction/types";

type Props = {
  saleId: string;
  view: AtgSaleSyncView;
  canManage: boolean;
  /** Another ATG action is running: the settings wait for it. */
  busy: boolean;
  /** Why the sale's state keeps the settings as they are, when it does. */
  lockedReason?: string | undefined;
  /** The sale's IANA time zone, when known: ATG needs a Windows zone it can map it to. */
  timeZone?: string | undefined;
  /** A push was queued by saving the settings; the tab waits for it. */
  onPushQueued: (jobId: string) => void;
};

/** The sections of the ATG tab that configure the sale: ATG settings, the LAX Auctions sale link and the-saleroom link. */
export function AtgTabSettingsSections({
  saleId,
  view,
  canManage,
  busy,
  lockedReason,
  timeZone,
  onPushQueued,
}: Props) {
  const zoneUnmapped = timeZone !== undefined && windowsZoneId(timeZone) === null;
  return (
    <>
      {zoneUnmapped ? (
        <Notice tone="warning" title="ATG has no matching time zone">
          This sale's time zone, {timeZone}, has no Windows zone ATG can show the auction in, so it
          cannot be pushed. Choose another time zone for the sale while it is a draft, or ask for
          the zone to be added.
        </Notice>
      ) : null}
      <AtgSettingsSection
        key={`${view.settings.auctionType}:${view.settings.distribution}`}
        saleId={saleId}
        view={view}
        canManage={canManage}
        busy={busy}
        lockedReason={lockedReason}
        onSaved={(pushJobId) => {
          if (pushJobId) onPushQueued(pushJobId);
        }}
      />
      <AtgSaleLinkSection
        key={view.whiteLabelUrl ?? ""}
        saleId={saleId}
        view={view}
        canManage={canManage}
      />
      <AtgSaleroomLinkSection
        key={view.saleroomUrl ?? ""}
        saleId={saleId}
        saleroomUrl={view.saleroomUrl}
        canManage={canManage}
      />
    </>
  );
}
