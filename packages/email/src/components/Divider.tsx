import { COLORS } from "@auction/branding";
import { Hr } from "@react-email/components";
import { darkClass } from "./dark-mode.js";

export function Divider() {
  return <Hr className={darkClass("lineSoft")} style={hr} />;
}

const hr = {
  borderColor: COLORS.borderSoft,
  borderStyle: "solid",
  borderWidth: "1px 0 0",
  margin: "24px 0",
};
