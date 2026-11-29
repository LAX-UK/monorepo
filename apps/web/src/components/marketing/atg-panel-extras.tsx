import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import type { AtgChargesNote } from "@/lib/catalog/atg-charges-note";
import { ATG_SALEROOM_LINK_LABEL } from "@/lib/catalog/atg-public-copy";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";

/** Which page's tokens the panel is drawn in: the sale page's, or the lot template's. */
export type PanelLook = "sale" | "lot";

/**
 * The sale panel's links use the panel's own text colour, underlined: the blue prose-link colour
 * does not reach 4.5:1 on the panel's dark surface.
 */
const SALE_LINK = `rounded-sm text-on-surface underline decoration-1 underline-offset-4 hover:decoration-2 ${FOCUS_RING}`;

const TEXT_LINK: Record<PanelLook, string> = {
  sale: `text-sm ${SALE_LINK}`,
  lot: LOT_TEXT_LINK,
};

/** The terms link sits inside the small note, so it takes the note's size and never breaks. */
const NOTE_LINK: Record<PanelLook, string> = {
  sale: `whitespace-nowrap text-xs ${SALE_LINK}`,
  lot: `whitespace-nowrap ${LOT_TEXT_LINK}`,
};

const MUTED_TEXT: Record<PanelLook, string> = {
  sale: "text-xs leading-5 text-on-surface-variant",
  lot: "m-0 text-lax-13 leading-5 text-lax-muted",
};

/** What a winner pays on top of the hammer, small under the panel's text, with a link to the terms. */
export function PanelChargesNote({ note, look }: { note: AtgChargesNote; look: PanelLook }) {
  return (
    <p className={MUTED_TEXT[look]}>
      {note.text}{" "}
      <Link href={note.termsHref} className={NOTE_LINK[look]}>
        {note.termsLabel}
      </Link>
    </p>
  );
}

/** The same sale on the-saleroom, opened in this tab. Only drawn when staff have added its address. */
export function PanelSaleroomLink({ href, look }: { href: string; look: PanelLook }) {
  return (
    <a href={href} className={`w-fit ${TEXT_LINK[look]}`}>
      {ATG_SALEROOM_LINK_LABEL}
    </a>
  );
}

/** A link to LAX Auctions that is not the panel's main action: text, in a new tab. */
export function PanelExternalTextLink({
  href,
  label,
  look,
}: { href: string; label: string; look: PanelLook }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex w-fit items-center gap-1.5 ${TEXT_LINK[look]}`}
    >
      {label}
      <ExternalLinkIcon className="size-3.5" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
