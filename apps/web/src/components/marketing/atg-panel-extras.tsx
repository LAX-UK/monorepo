import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import type { AtgChargesNote } from "@/lib/catalog/atg-charges-note";
import { ATG_SALEROOM_LINK_LABEL } from "@/lib/catalog/atg-public-copy";
import { ExternalLinkIcon } from "lucide-react";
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

/** The same sale on the-saleroom, opened in this tab. Only drawn when staff have added its address. */
export function PanelSaleroomLink({ href }: { href: string }) {
  return (
    <a href={href} className={`w-fit ${TEXT_LINK}`}>
      {ATG_SALEROOM_LINK_LABEL}
    </a>
  );
}

/** A link to LAX Auctions that is not the panel's main action: text, in a new tab. */
export function PanelExternalTextLink({
  href,
  label,
  context,
}: { href: string; label: string; context?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex w-fit items-center gap-1.5 ${TEXT_LINK}`}
    >
      {label}
      {context ? <span className="sr-only">{context}</span> : null}
      <ExternalLinkIcon className="size-3.5" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
