import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import type { ReactNode } from "react";
import { darkClass } from "./dark-mode.js";

/** Names a part of the email below its title. */
export function Subheading({ children }: { children: ReactNode }) {
  return (
    <Text className={darkClass("fg")} style={subheading}>
      {children}
    </Text>
  );
}

const subheading = {
  color: COLORS.ink,
  fontFamily: FONT_STACK_BODY,
  fontSize: "16px",
  fontWeight: 700,
  lineHeight: "24px",
  margin: "20px 0 6px",
};
