import { SITE_SUPPORT_EMAIL } from "@/lib/brand";
import { getSiteUrl } from "@/lib/site-url";
import { type Sale, salePath } from "@auction/types";

export type ViewingRequestSale = Pick<Sale, "id" | "title">;

type Options = {
  sale: ViewingRequestSale;
  lotTitle: string;
  /** Opening line of the message, after "I would like to arrange". */
  request?: string;
  subjectPrefix?: string;
};

/**
 * The "request a viewing" email to the saleroom team. The sale page is written as an absolute
 * URL so it still opens from a mail client.
 */
export function buildRequestViewingMailto({
  sale,
  lotTitle,
  request = "a viewing",
  subjectPrefix = "Viewing request",
}: Options): string {
  const subject = encodeURIComponent(`${subjectPrefix}: ${sale.title} — ${lotTitle}`);
  const body = encodeURIComponent(
    `I would like to arrange ${request} for:\n\nSale: ${sale.title}\nLot: ${lotTitle}\nSale page: ${getSiteUrl()}${salePath(sale)}\n\n`,
  );
  return `mailto:${SITE_SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}
