import { OutboundMark } from "@/components/marketing/outbound-mark";
import type { AtgBidsPointerVm } from "@/lib/bid/atg-bids-pointer";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { Notice } from "@auction/ui/lax/notice";

/**
 * The one quiet row on My bids that says where bids in ATG sales are. The address is a sentence
 * link with the outbound arrow, opened in this tab like the ATG sale panel's links. A server
 * component, handed to the list as a slot so the list's client code does not carry it.
 */
export function AtgBidsPointer({ pointer }: { pointer: AtgBidsPointerVm }) {
  return (
    <Notice
      tone="info"
      quiet
      title={
        <>
          {pointer.lead}
          <InlineTextLink href={pointer.href}>
            {pointer.linkText}
            <OutboundMark className="ml-1 inline align-text-bottom" />
          </InlineTextLink>
        </>
      }
    />
  );
}
