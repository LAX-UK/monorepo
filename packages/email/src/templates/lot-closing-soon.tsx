import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { LotCover } from "../components/LotCover.js";
import { LotRow, LotRowLine } from "../components/LotRow.js";
import { MomentValue } from "../components/MomentValue.js";
import { TextBlock } from "../components/TextBlock.js";
import { ZoneNoteLine } from "../components/ZoneNoteLine.js";
import type { TemplateVarsByName } from "../types.js";
import type { ClosingSoonLot, ClosingSoonStanding } from "./types/bidding.js";

type Vars = TemplateVarsByName["lot-closing-soon"];

const MAX_TITLE = 60;
const LATE_BID = "A late bid can extend the close.";

/** Lot titles are cut at 60 characters in the subject and heading. */
function short(title: string): string {
  const t = title.trim();
  return t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE - 1).trimEnd()}…` : t;
}

const STANDING_WORDS: Record<ClosingSoonStanding, string> = {
  leading: "leading",
  outbid: "outbid",
  not_bid: "not bid yet",
};

const STANDING_LABEL: Record<ClosingSoonStanding, string> = {
  leading: "Leading",
  outbid: "Outbid",
  not_bid: "Not bid yet",
};

function total(vars: Vars): number {
  return vars.lots.length + (vars.moreCount ?? 0);
}

function first(vars: Vars): ClosingSoonLot {
  const lot = vars.lots[0];
  if (!lot) throw new Error("lot-closing-soon needs at least one lot");
  return lot;
}

export const subject = (vars: Vars) =>
  total(vars) > 1
    ? `${total(vars)} lots you follow close within the hour`
    : `${short(first(vars).lotTitle)} closes in about an hour`;

function singlePreview(lot: ClosingSoonLot): string {
  const closes = `Closes ${lot.closesAt.official}.`;
  if (lot.standing === "leading") {
    return `You're leading${lot.currentBid ? ` at ${lot.currentBid}` : ""}. ${closes}`;
  }
  if (lot.standing === "outbid") {
    return `You've been outbid${lot.currentBid ? `. The current bid is ${lot.currentBid}` : ""}. ${closes}`;
  }
  return lot.currentBid
    ? `Not bid yet. The current bid is ${lot.currentBid}. ${closes}`
    : `Not bid yet. ${closes}`;
}

function standingLine(lot: ClosingSoonLot): string {
  const bid = lot.currentBid;
  switch (lot.standing) {
    case "leading":
      return `You're the highest bidder${bid ? ` at ${bid}` : ""}. Bidding closes in about an hour. ${LATE_BID}`;
    case "outbid":
      return `You've been outbid.${bid ? ` The current bid is ${bid}.` : ""} There's still time to bid again. ${LATE_BID}`;
    default:
      return bid
        ? `Bidding closes in about an hour. The current bid is ${bid}. ${LATE_BID}`
        : `Nobody has bid yet. Bidding closes in about an hour. ${LATE_BID}`;
  }
}

/**
 * A reminder about an hour before a timed lot closes, built from live figures. One lot gets the
 * full layout; two or more are listed. Follows the shared light layout (it does not add dark
 * styles of its own): the picture sits in a bordered block and the button has its own colour.
 */
export default function LotClosingSoonEmail(vars: Vars) {
  const { userName, lots, moreCount = 0, zoneNote, unsubscribeUrl, manageUrl } = vars;
  const lot = first(vars);
  const several = total(vars) > 1;
  const manage = manageUrl
    ? { manage: { href: manageUrl, label: "Manage email preferences" } }
    : {};

  return (
    <Layout
      category="auction"
      eyebrow="Closing soon"
      preview={several ? `Closing first: ${short(lot.lotTitle)}.` : singlePreview(lot)}
      title={several ? `${total(vars)} lots close within the hour` : short(lot.lotTitle)}
      footerReason={
        several
          ? "You get this because you bid on, or watch, these lots."
          : "You get this because you bid on, or watch, this lot."
      }
      unsubscribeUrl={unsubscribeUrl}
      unsubscribeLabel="Turn off closing soon emails"
      {...manage}
    >
      {several ? (
        <>
          <TextBlock>Hi {userName || "there"},</TextBlock>
          <TextBlock>These lots close within the hour. {LATE_BID}</TextBlock>
          {lots.map((item) => (
            <LotRow
              href={item.lotUrl}
              key={item.lotUrl}
              picture={
                item.imageUrl ? (
                  <LotCover alt={item.lotTitle} href={item.lotUrl} src={item.imageUrl} />
                ) : null
              }
              title={item.lotTitle}
            >
              <LotRowLine>
                {item.currentBid
                  ? `Current bid ${item.currentBid} · ${STANDING_LABEL[item.standing]}`
                  : "No bids yet"}
              </LotRowLine>
              <LotRowLine>
                Closes <MomentValue moment={item.closesAt} />
              </LotRowLine>
            </LotRow>
          ))}
          {moreCount > 0 ? <Text style={moreLine}>and {moreCount} more</Text> : null}
          <ZoneNoteLine note={zoneNote} />
          <Button href={lot.lotUrl}>View lots</Button>
        </>
      ) : (
        <>
          {lot.imageUrl ? (
            <LotCover alt={lot.lotTitle} href={lot.lotUrl} src={lot.imageUrl} />
          ) : null}
          <TextBlock>Hi {userName || "there"},</TextBlock>
          <TextBlock>{standingLine(lot)}</TextBlock>
          <FactCard
            rows={[
              { label: "Current bid", value: lot.currentBid ?? "No bids yet" },
              ...(lot.yourBid
                ? [{ label: "Your bid", value: `${lot.yourBid} (${STANDING_WORDS[lot.standing]})` }]
                : []),
              { label: "Closes", value: <MomentValue moment={lot.closesAt} /> },
            ]}
          />
          <ZoneNoteLine note={zoneNote} />
          <Button href={lot.lotUrl}>
            {lot.standing === "outbid" ? "View lot and bid again" : "View lot"}
          </Button>
        </>
      )}
    </Layout>
  );
}

/** "and N more" ends the list, with room before what follows (the zone note, then the button). */
const moreLine = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "8px 0 14px",
};
