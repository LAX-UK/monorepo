import { COLORS, FONT_STACK_BODY, SITE_SUPPORT_EMAIL } from "@auction/branding";
import { Text } from "@react-email/components";
import { TextLink } from "./TextLink.js";
import { darkClass } from "./dark-mode.js";

type HelpBlockProps = {
  /** Defaults to `SITE_SUPPORT_EMAIL` */
  email?: string;
};

export function HelpBlock({ email = SITE_SUPPORT_EMAIL }: HelpBlockProps) {
  return (
    <Text className={darkClass("secondary")} style={help}>
      If you have questions, contact <TextLink href={`mailto:${email}`}>{email}</TextLink>.
    </Text>
  );
}

const help = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "22px",
  margin: "16px 0 0",
};
