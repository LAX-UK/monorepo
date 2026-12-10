import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import { OutboundMark } from "@/components/marketing/outbound-mark";
import type { AtgChargesNote } from "@/lib/catalog/atg-charges-note";
import { ATG_SALEROOM_LINK_LABEL } from "@/lib/catalog/atg-public-copy";
import Link from "next/link";

const TEXT_LINK = LOT_TEXT_LINK;

/** The terms link sits inside the small note, so it takes the note's size and never breaks. */
const NOTE_LINK = `whitespace-nowrap ${LOT_TEXT_LINK}`;

const MUTED_TEXT = "m-0 text-lax-13 leading-5 text-lax-muted";

/** What a winner pays on top of the hammer, small under the panel's text, with a link to the terms. */
export function PanelChargesNote({ note }: { note: AtgChargesNote }) {
  return (
    <p className={MUTED_TEXT}>
      {note.text}{" "}
      <Link href={note.termsHref} className={NOTE_LINK}>
        {note.termsLabel}
      </Link>
    </p>
  );
}

/** Where the main button goes and how to sign in, small under it. */
export function PanelGoingNote({ text }: { text: string }) {
  return <p className={MUTED_TEXT}>{text}</p>;
}

/**
 * A link out to a partner's site that is not the panel's main action: text with the outbound
 * arrow, opened in this tab like every other link to a partner (the main button, the home card).
 */
export function PanelPartnerLink({
  href,
  label,
  context,
}: { href: string; label: string; context?: string }) {
  return (
    <a href={href} className={`inline-flex w-fit items-center gap-1.5 ${TEXT_LINK}`}>
      {label}
      {context ? <span className="sr-only">{context}</span> : null}
      <OutboundMark />
    </a>
  );
}

/** The same sale on the-saleroom. Only drawn when staff have added its address. */
export function PanelSaleroomLink({ href }: { href: string }) {
  return <PanelPartnerLink href={href} label={ATG_SALEROOM_LINK_LABEL} />;
}
