import { PARTNER_CLOSING_TODAY_EMAIL_ON } from "@auction/domain/partner-closing-today";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

const PARTNER = SALE_PLATFORM_WORDS.atg;

export const WATCHING_ON_PARTNER_TITLE = `Can I watch lots on ${PARTNER.name}?`;

/** The answer promises the closing email only while its switch is on. */
export function watchingOnPartnerBody(closingEmailOn: boolean = PARTNER_CLOSING_TODAY_EMAIL_ON) {
  return [
    `Yes. Tap the heart on any lot in a sale on ${PARTNER.name} and it appears in Watching with its estimate and, after the sale, its result.`,
    ...(closingEmailOn
      ? ["We email you once, on the morning lots start closing or the morning before."]
      : []),
    `Bids and closing times are on ${PARTNER.name}, so we can't tell you if you are winning; check that on ${PARTNER.host}.`,
  ].join(" ");
}
