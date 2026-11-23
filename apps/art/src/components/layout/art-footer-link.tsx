import { ArtAuthLink } from "@/components/art-auth-link";
import { isArtAuthHref } from "@/lib/is-art-auth-href";
import {
  MARKETING_FOOTER_LINK_CLASS as LINK_CLASS,
  type MarketingFooterLink,
} from "@auction/marketing-ui";
import Link from "next/link";

/** One footer link: auth routes skip prefetch, in-page and external links are plain anchors. */
export function ArtFooterLink({ link }: { link: MarketingFooterLink }) {
  if (isArtAuthHref(link.href)) {
    return (
      <ArtAuthLink href={link.href} className={LINK_CLASS}>
        {link.label}
      </ArtAuthLink>
    );
  }
  if (link.href.startsWith("#")) {
    return (
      <a href={link.href} className={LINK_CLASS}>
        {link.label}
      </a>
    );
  }
  if (link.href.startsWith("http://") || link.href.startsWith("https://")) {
    return (
      <a href={link.href} className={LINK_CLASS} rel="noopener noreferrer">
        {link.label}
      </a>
    );
  }
  return (
    <Link href={link.href} className={LINK_CLASS}>
      {link.label}
    </Link>
  );
}
