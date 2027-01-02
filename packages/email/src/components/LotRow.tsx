import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Link, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { darkClass } from "./dark-mode.js";
import { useLinkColor } from "./use-link-color.js";

/** One item in a list of lots: an optional picture, the title as a link, then its lines. */
export function LotRow({
  href,
  title,
  picture,
  children,
}: {
  href: string;
  title: string;
  /** A `LotCover` (or a thumbnail), shown above the title. */
  picture?: ReactNode;
  children?: ReactNode;
}) {
  const color = useLinkColor();
  return (
    <Section className={darkClass("line")} style={row}>
      {picture}
      <Link href={href} style={{ color, ...rowTitle }}>
        {title}
      </Link>
      {children}
    </Section>
  );
}

/** A line of detail under a row's title. */
export function LotRowLine({ children }: { children: ReactNode }) {
  return (
    <Text className={darkClass("secondary")} style={rowLine}>
      {children}
    </Text>
  );
}

const row = { borderTop: `1px solid ${COLORS.border}`, padding: "12px 0" };
const rowTitle = {
  fontFamily: FONT_STACK_BODY,
  fontSize: "15px",
  fontWeight: 600,
  lineHeight: "22px",
  textDecoration: "underline",
};
const rowLine = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "2px 0 0",
};
