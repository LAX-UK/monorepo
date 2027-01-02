import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { CLOSING_SOON_ALERT_NAME } from "@auction/domain/partner-closing-today";
import { PARTNER_SIGN_IN_NO_NEW_ACCOUNT, SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
import { Link, Text } from "@react-email/components";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { LotCover } from "../components/LotCover.js";
import { LotRow, LotRowLine } from "../components/LotRow.js";
import { MomentValue } from "../components/MomentValue.js";
import { TextBlock } from "../components/TextBlock.js";
import { ZoneNoteLine } from "../components/ZoneNoteLine.js";
import { darkClass } from "../components/dark-mode.js";
import type { TemplateVarsByName } from "../types.js";
import { shortLotTitle } from "./short-lot-title.js";
import type { PartnerClosingTodayLot } from "./types/bidding.js";

type Vars = TemplateVarsByName["partner-closing-today"];

const PARTNER = SALE_PLATFORM_WORDS.atg;
const heading = (vars: Vars) => `Closing starts ${vars.closingDay}`;

function total(vars: Vars): number {
  return vars.lots.length + (vars.moreCount ?? 0);
}

export const subject = (vars: Vars) => {
  const [first] = vars.lots;
  if (!first) throw new Error("partner-closing-today needs at least one lot");
  return total(vars) > 1
    ? `${total(vars)} lots you watch start closing ${vars.closingDay} on ${PARTNER.name}`
    : `${shortLotTitle(first.lotTitle)} starts closing ${vars.closingDay} on ${PARTNER.name}`;
};

function WatchedLot({ lot }: { lot: PartnerClosingTodayLot }) {
  return (
    <LotRow
      href={lot.lotUrl}
      picture={
        <>
          {lot.imageUrl ? (
            <LotCover alt={lot.lotTitle} href={lot.lotUrl} src={lot.imageUrl} />
          ) : null}
          {lot.lotNumber != null ? <LotRowLine>Lot {lot.lotNumber}</LotRowLine> : null}
        </>
      }
      title={lot.lotTitle}
    >
      <LotRowLine>{lot.priceLine}</LotRowLine>
    </LotRow>
  );
}

export default function PartnerClosingTodayEmail(vars: Vars) {
  const { userName, saleTitle, saleUrl, ukTime, closesFrom, lots, moreCount = 0 } = vars;
  const manage = vars.manageUrl
    ? { manage: { href: vars.manageUrl, label: "Manage email preferences" } }
    : {};
  const when = vars.closingDay === "tomorrow" ? " tomorrow" : "";
  const opening = `lots close one by one from ${ukTime} UK time${when}`;

  return (
    <Layout
      category="auction"
      eyebrow={PARTNER.on}
      preview={`${saleTitle}: ${opening}.`}
      title={heading(vars)}
      footerReason={`You're getting this because you watch lots in this sale and ${CLOSING_SOON_ALERT_NAME} emails are on. You can change this in Settings.`}
      unsubscribeUrl={vars.unsubscribeUrl}
      unsubscribeLabel={`Turn off ${CLOSING_SOON_ALERT_NAME} emails`}
      {...manage}
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        Bidding for {saleTitle} runs on {PARTNER.firstMention}. Lots close one by one from {ukTime}{" "}
        UK time{when}, and a late bid can extend a lot by a few minutes.
      </TextBlock>
      {closesFrom?.local ? (
        <FactCard
          rows={[{ label: "Lots start closing", value: <MomentValue moment={closesFrom} /> }]}
        />
      ) : null}
      <ZoneNoteLine note={vars.zoneNote} />
      {lots.map((lot) => (
        <WatchedLot key={lot.lotUrl} lot={lot} />
      ))}
      {moreCount > 0 ? (
        <Text style={moreLine}>
          <Link href={saleUrl} style={moreLink}>
            and {moreCount} more in this sale
          </Link>
        </Text>
      ) : null}
      <Button href={vars.partnerSaleUrl}>{`Watch the closing on ${PARTNER.name}`}</Button>
      <Text className={darkClass("secondary")} style={goingNote}>
        {PARTNER.address}
        {vars.signInWithAccount ? ` ${PARTNER_SIGN_IN_NO_NEW_ACCOUNT}` : null}
      </Text>
    </Layout>
  );
}

const moreLine = {
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "8px 0 0",
};
const moreLink = { color: COLORS.link, textDecoration: "underline" };
const goingNote = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 14px",
};
