import { COLORS } from "@auction/branding";
import { Link } from "@react-email/components";
import type { ReactNode } from "react";

type TextLinkProps = {
  href: string;
  children: ReactNode;
  /** `ink` is a link in the colour of the text around it. */
  tone?: "link" | "ink";
  /** A link that is its own paragraph, as the next step. */
  strong?: boolean;
  underline?: boolean;
};

/**
 * A link within text. It carries no dark class: the layout's stylesheet gives every unclassed
 * link the product's on-dark colour.
 */
export function TextLink({
  href,
  children,
  tone = "link",
  strong = false,
  underline = true,
}: TextLinkProps) {
  return (
    <Link
      href={href}
      style={{
        color: tone === "ink" ? COLORS.textPrimary : COLORS.link,
        ...(underline ? { textDecoration: "underline" } : {}),
        ...(strong ? { fontWeight: 600 } : {}),
      }}
    >
      {children}
    </Link>
  );
}
