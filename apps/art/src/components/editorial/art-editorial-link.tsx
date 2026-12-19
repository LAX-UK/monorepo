import { EmailOff } from "@auction/marketing-ui";
import { isSafeEditorialHref } from "@auction/shop-contracts";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink, type ButtonLinkProps } from "@auction/ui/lax/button-link";
import Link from "next/link";
import type { ReactNode } from "react";

type ArtEditorialLinkProps = {
  href: string | null | undefined;
  className?: string;
  /** Draw the link as a kit button (every safe-href kind keeps its behaviour). */
  button?: Pick<ButtonLinkProps, "variant" | "size">;
  children: ReactNode;
};

/**
 * Single choke point for CMS-authored links: unsafe or missing hrefs render as plain text,
 * site paths use client navigation, external https links open in a new tab and say so to
 * screen readers.
 */
export function ArtEditorialLink({ href, className, button, children }: ArtEditorialLinkProps) {
  if (!isSafeEditorialHref(href)) {
    if (button) {
      return (
        <Button asChild {...button} className={className}>
          <span>{children}</span>
        </Button>
      );
    }
    return <span className={className}>{children}</span>;
  }
  if (button) {
    if (href.startsWith("/")) {
      return (
        <ButtonLink Link={Link} href={href} {...button} className={className}>
          {children}
        </ButtonLink>
      );
    }
    if (href.startsWith("mailto:")) {
      return (
        <EmailOff>
          <ButtonLink href={href} {...button} className={className}>
            {children}
          </ButtonLink>
        </EmailOff>
      );
    }
    return (
      <ButtonLink
        href={href}
        {...button}
        className={className}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </ButtonLink>
    );
  }
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  if (href.startsWith("mailto:")) {
    return (
      <EmailOff>
        <a href={href} className={className}>
          {children}
        </a>
      </EmailOff>
    );
  }
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
