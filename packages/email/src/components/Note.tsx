import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import type { ReactNode } from "react";
import { darkClass } from "./dark-mode.js";

type NoteProps = {
  children: ReactNode;
  size?: "small" | "regular";
  /** Adds space above, for a line that ends a list. */
  endsList?: boolean;
};

/** A quieter paragraph beside the main text. */
export function Note({ children, size = "regular", endsList = false }: NoteProps) {
  return (
    <Text
      className={darkClass("secondary")}
      style={{
        ...note,
        fontSize: size === "small" ? "13px" : "14px",
        margin: endsList ? "8px 0 14px" : "0 0 14px",
      }}
    >
      {children}
    </Text>
  );
}

/** A quieter phrase inside other text, such as what is still missing from a value. */
export function InlineNote({ children }: { children: ReactNode }) {
  return (
    <span className={darkClass("muted")} style={inline}>
      {children}
    </span>
  );
}

const note = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  lineHeight: "20px",
};

const inline = { color: COLORS.textMuted, fontFamily: FONT_STACK_BODY };
