import { COLORS } from "@auction/branding";
import { Link } from "@react-email/components";
import type { ReactNode } from "react";
import { useLinkColor } from "./use-link-color.js";

type TextLinkProps = {
  href: string;
  children: ReactNode;
  /** `ink` is a link in the colour of the text around it. */
  tone?: "link" | "ink";
  /** A link that is its own paragraph, as the next step. */
  strong?: boolean;
};

/**
 * A link within text, always underlined so that colour is not the only cue. It takes the product's link colour, and carries no
 * dark class: the layout's stylesheet gives every unclassed link the product's on-dark colour.
 */
export function TextLink({ href, children, tone = "link", strong = false }: TextLinkProps) {
  const linkColor = useLinkColor();
  return (
    <Link
      href={href}
      style={{
        color: tone === "ink" ? COLORS.textPrimary : linkColor,
        textDecoration: "underline",
        ...(strong ? { fontWeight: 600 } : {}),
      }}
    >
      {children}
    </Link>
  );
}
