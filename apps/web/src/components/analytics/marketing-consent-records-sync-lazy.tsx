"use client";

import dynamic from "next/dynamic";

const MarketingConsentRecordsSync = dynamic(
  () =>
    import("@/components/analytics/marketing-consent-records-sync").then((mod) => ({
      default: mod.MarketingConsentRecordsSync,
    })),
  { ssr: false },
);

/** Loads the revoke-sync code only for a signed-in person, so the anonymous page ships none of it. */
export function MarketingConsentRecordsSyncLazy({ userId }: { userId: string }) {
  return <MarketingConsentRecordsSync userId={userId} />;
}
