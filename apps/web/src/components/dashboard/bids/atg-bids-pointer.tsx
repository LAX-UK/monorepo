import { PanelPartnerLink } from "@/components/marketing/atg-panel-extras";
import type { AtgBidsPointerVm } from "@/lib/bid/atg-bids-pointer";
import { Notice } from "@auction/ui/lax/notice";

/**
 * The one quiet row on My bids that says where bids in ATG sales are. The address is the same
 * outbound link the ATG sale panel uses: this tab, with the outbound arrow. A server component,
 * handed to the list as a slot so the list's client code does not carry it.
 */
export function AtgBidsPointer({ pointer }: { pointer: AtgBidsPointerVm }) {
  return (
    <Notice
      tone="info"
      quiet
      title={
        <>
          {pointer.lead}
          <PanelPartnerLink href={pointer.href} label={pointer.linkText} />
        </>
      }
    />
  );
}
