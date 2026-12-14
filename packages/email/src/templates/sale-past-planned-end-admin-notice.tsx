import { COLORS } from "@auction/branding";
import { Link } from "@react-email/components";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = (vars: TemplateVarsByName["sale-past-planned-end-admin-notice"]) =>
  `${vars.saleTitle} is past its planned end with lots still open`;

/**
 * Tells staff that a room sale is past its planned end and still has open lots. Room sales never
 * close lots by the clock, so they stay open until the room hammers them or the sale is ended.
 * Nothing is closed automatically.
 */
export default function SalePastPlannedEndAdminNoticeEmail(
  vars: TemplateVarsByName["sale-past-planned-end-admin-notice"],
) {
  const { recipientFirstName, saleTitle, openLots, saleEndDisplay, consoleUrl } = vars;
  const lots = openLots === 1 ? "1 open lot" : `${openLots} open lots`;
  return (
    <Layout
      category="alert"
      eyebrow="Saleroom"
      preview={`${saleTitle} is past its planned end and still has ${lots}`}
      title="This sale is past its planned end"
    >
      <TextBlock>Hello {recipientFirstName ?? "team"},</TextBlock>
      <TextBlock>
        {saleTitle} is past its planned end and still has {lots}. Room sales do not close lots on a
        timer, so they stay open until the room closes them. Nothing has been closed automatically.
      </TextBlock>
      <FactCard
        rows={[
          { label: "Sale", value: saleTitle },
          { label: "Planned end", value: saleEndDisplay },
          { label: "Open lots", value: String(openLots) },
        ]}
      />
      <TextBlock>
        <Link href={consoleUrl} style={{ color: COLORS.link, textDecoration: "underline" }}>
          Open the clerk console or use End sale
        </Link>
      </TextBlock>
    </Layout>
  );
}
