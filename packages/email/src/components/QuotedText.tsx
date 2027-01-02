import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import type { ReactNode } from "react";
import { darkClass } from "./dark-mode.js";

/** Earlier words quoted back to the reader, under a line saying whose they are. */
export function QuotedText({ intro, children }: { intro: string; children: ReactNode }) {
  return (
    <>
      <Text className={darkClass("muted")} style={introLine}>
        {intro}
      </Text>
      <Text className={darkClass("secondary", "lineSoft")} style={quote}>
        {children}
      </Text>
    </>
  );
}

const introLine = {
  color: COLORS.textMuted,
  fontFamily: FONT_STACK_BODY,
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 6px",
};

const quote = {
  borderLeft: `3px solid ${COLORS.borderSoft}`,
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 14px",
  padding: "0 0 0 12px",
};
