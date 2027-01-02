import { COLORS, EMAIL_RADIUS_PX, FONT_STACK_BODY } from "@auction/branding";
import { Img, Link } from "@react-email/components";
import { darkClass } from "./dark-mode.js";

/**
 * The cover's width: the inside of the email's card (600, less its border and 32 padding each
 * side), less the cover's own 1px border each side.
 */
export const LOT_COVER_WIDTH_PX = 532;

/**
 * A lot's picture, as a link to the lot. It scales down on narrow screens and sits on a
 * paper-coloured block so a picture that fails to load, or is darkened by a mail app's dark mode,
 * still reads as a framed picture with its alt text rather than a hole.
 */
export function LotCover({ href, src, alt }: { href: string; src: string; alt: string }) {
  return (
    <Link href={href} style={coverLink}>
      <Img
        alt={alt}
        className={darkClass("cover")}
        src={src}
        style={cover}
        width={LOT_COVER_WIDTH_PX}
      />
    </Link>
  );
}

const coverLink = { display: "block", margin: "0 0 10px", textDecoration: "none" };
const cover = {
  backgroundColor: COLORS.paper,
  border: `1px solid ${COLORS.border}`,
  borderRadius: `${EMAIL_RADIUS_PX}px`,
  color: COLORS.textSecondary,
  display: "block",
  fontFamily: FONT_STACK_BODY,
  fontSize: "13px",
  height: "auto",
  maxWidth: "100%",
  width: `${LOT_COVER_WIDTH_PX}px`,
};
