import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "You've been outbid";

export default function BidOutbidEmail({
  userName,
  lotTitle,
  lotUrl,
  currentBid,
  manageUrl,
}: TemplateVarsByName["bid-outbid"]) {
  return (
    <Layout
      category="auction"
      eyebrow="Outbid"
      preview={`You've been outbid on ${lotTitle}.`}
      title="You've been outbid"
      {...(manageUrl ? { manage: { href: manageUrl, label: "Manage email preferences" } } : {})}
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        Another bidder placed a higher bid on {lotTitle}.
        {currentBid ? ` The current bid is ${currentBid}.` : ""}
      </TextBlock>
      <Button href={lotUrl}>View lot and bid again</Button>
    </Layout>
  );
}
