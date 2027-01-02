import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import type { ZoneNote } from "../templates/types/moment.js";
import { TextLink } from "./TextLink.js";
import { darkClass } from "./dark-mode.js";

/** "Sydney time comes from your lax account. Change time zone": under a local time. */
export function ZoneNoteLine({ note }: { note: ZoneNote | null | undefined }) {
  if (!note) return null;
  return (
    <Text className={darkClass("muted")} style={line}>
      {note.city} time comes from your lax account.{" "}
      <TextLink href={note.changeUrl}>Change time zone</TextLink>
    </Text>
  );
}

const line = {
  color: COLORS.textMuted,
  fontFamily: FONT_STACK_BODY,
  fontSize: "12px",
  lineHeight: "18px",
  margin: "0 0 14px",
};
