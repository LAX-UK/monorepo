import { COLORS, EMAIL_RADIUS_PX, FONT_STACK_BODY } from "@auction/branding";
import { Img, Link, Section, Text } from "@react-email/components";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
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
      return `You've been outbid.${bid ? ` The current bid is ${bid}.` : ""} There's still time to bid again.`;
    default:
      return bid
        ? `Bidding closes in about an hour. The current bid is ${bid}. ${LATE_BID}`
        : `Nobody has bid yet. Bidding closes in about an hour. ${LATE_BID}`;
  }
}

function LotPicture({ lot, width }: { lot: ClosingSoonLot; width: number }) {
  if (!lot.imageUrl) return null;
  return (
    <Link href={lot.lotUrl} style={coverLink}>
      <Img alt={lot.lotTitle} src={lot.imageUrl} style={cover} width={width} />
    </Link>
  );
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
      <TextBlock>Hi {userName || "there"},</TextBlock>
      {several ? (
        <>
          <TextBlock>These lots close within the hour. {LATE_BID}</TextBlock>
          {lots.map((item) => (
            <Section key={item.lotUrl} style={row}>
              <LotPicture lot={item} width={COVER_WIDTH} />
              <Link href={item.lotUrl} style={rowTitle}>
                {item.lotTitle}
              </Link>
              <Text style={rowLine}>
                {item.currentBid ? `Current bid ${item.currentBid}` : "No bids yet"} ·{" "}
                {STANDING_LABEL[item.standing]}
              </Text>
              <Text style={rowLine}>
                Closes <MomentValue moment={item.closesAt} />
              </Text>
            </Section>
          ))}
          {moreCount > 0 ? <Text style={rowLine}>and {moreCount} more</Text> : null}
          <ZoneNoteLine note={zoneNote} />
          <Button href={lot.lotUrl}>View lots</Button>
        </>
      ) : (
        <>
          <LotPicture lot={lot} width={COVER_WIDTH} />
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

/** The inside of the email's card (600, less its border and 32 padding each side), less the picture's border. */
const COVER_WIDTH = 532;

/** On a paper-coloured block so a blocked or darkened picture still reads as a framed picture with its alt text. */
const coverLink = { display: "block", margin: "0 0 14px", textDecoration: "none" };
const cover = {
  backgroundColor: COLORS.paper,
  border: `1px solid ${COLORS.border}`,
  borderRadius: `${EMAIL_RADIUS_PX}px`,
  display: "block",
  height: "auto",
  maxWidth: "100%",
  width: "100%",
};
const row = { borderTop: `1px solid ${COLORS.border}`, padding: "14px 0" };
const rowTitle = {
  color: COLORS.link,
  fontFamily: FONT_STACK_BODY,
  fontSize: "15px",
  fontWeight: 600,
  lineHeight: "22px",
  textDecoration: "underline",
};
const rowLine = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "2px 0 0",
};
