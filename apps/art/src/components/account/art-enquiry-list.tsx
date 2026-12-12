import type { ArtEnquiryItemVm, ArtEnquiryTone } from "@/lib/account/account-enquiries.vm";
import { MarketingEnquiryListItem } from "@auction/marketing-ui";
import { StatusBadge, type StatusBadgeTone } from "@auction/ui/lax/status-badge";

/** An enquiry still waiting for a reply is in progress: the kit's blue dot. */
const BADGE_TONE: Record<ArtEnquiryTone, StatusBadgeTone> = {
  pending: "info",
  success: "success",
  neutral: "neutral",
};

/** Enquiry rows, newest first: on the Enquiries tab and, the latest few, on the overview. */
export function ArtEnquiryList({ items }: { items: readonly ArtEnquiryItemVm[] }) {
  return (
    <ul data-testid="art-account-enquiries">
      {items.map((item) => (
        <li key={item.id}>
          <MarketingEnquiryListItem
            variant={item.variant}
            typeLabel={item.typeLabel}
            title={item.title}
            description={item.description}
            href={item.href}
            status={
              item.status ? (
                <StatusBadge tone={BADGE_TONE[item.status.tone]}>{item.status.label}</StatusBadge>
              ) : null
            }
            date={<time dateTime={item.createdAtIso}>{item.createdAtLabel}</time>}
          />
        </li>
      ))}
    </ul>
  );
}
