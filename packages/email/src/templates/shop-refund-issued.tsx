import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import { formatGbpPence } from "../format-money.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "Your LAX Shop refund";

export default function ShopRefundIssuedEmail({
  orderId,
  orderReference,
  amountPence,
}: TemplateVarsByName["shop-refund-issued"]) {
  const order = orderReference ?? orderId;
  return (
    <Layout
      category="finance"
      eyebrow="Refund"
      preview={`Refund of ${formatGbpPence(amountPence)} for order ${order}`}
      title="Your refund is on its way"
    >
      <TextBlock>
        We have issued a refund of {formatGbpPence(amountPence)} for your order {order}.
      </TextBlock>
      <TextBlock>
        It may take a few days to appear on your statement, depending on your bank.
      </TextBlock>
    </Layout>
  );
}
