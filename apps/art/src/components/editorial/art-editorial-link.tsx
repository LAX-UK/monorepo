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

type HrefTarget = { kind: "site" | "mailto" | "external"; href: string } | { kind: "unsafe" };

/** The one decision tree: what kind of address this is, decided once. */
function classifyHref(href: string | null | undefined): HrefTarget {
  if (!isSafeEditorialHref(href)) return { kind: "unsafe" };
  if (href.startsWith("/")) return { kind: "site", href };
  if (href.startsWith("mailto:")) return { kind: "mailto", href };
  return { kind: "external", href };
}

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * Single choke point for CMS-authored links: unsafe or missing hrefs render as plain text,
 * site paths use client navigation, external https links open in a new tab and say so to
 * screen readers. The button and plain forms share the same decision.
 */
export function ArtEditorialLink({ href, className, button, children }: ArtEditorialLinkProps) {
  const target = classifyHref(href);

  if (target.kind === "unsafe") {
    if (button) {
      return (
        <Button asChild {...button} className={className}>
          <span>{children}</span>
        </Button>
      );
    }
    return <span className={className}>{children}</span>;
  }

  const external = target.kind === "external";
  const content = (
    <>
      {children}
      {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
    </>
  );
  const newTab = external ? NEW_TAB : {};

  let link: ReactNode;
  if (button) {
    link = (
      <ButtonLink
        {...(target.kind === "site" ? { Link } : {})}
        href={target.href}
        {...button}
        className={className}
        {...newTab}
      >
        {content}
      </ButtonLink>
    );
  } else if (target.kind === "site") {
    link = (
      <Link href={target.href} className={className}>
        {content}
      </Link>
    );
  } else {
    link = (
      <a href={target.href} className={className} {...newTab}>
        {content}
      </a>
    );
  }

  return target.kind === "mailto" ? <EmailOff>{link}</EmailOff> : link;
}
