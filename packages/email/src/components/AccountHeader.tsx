import { COLORS } from "@auction/branding";
import { Section } from "@react-email/components";
import { Lockup } from "./Lockup.js";
import { darkClass } from "./dark-mode.js";

/**
 * Header for mail sent by lax account: the Account lockup instead of the London Art Exchange
 * wordmark, because a security notice comes from the account, not from one product. It is not
 * a link, so the only link a reader is steered towards is the one to secure the account.
 */
export function AccountHeader() {
  return (
    <Section style={section}>
      <Lockup product="account" style={img} />
      <div className={darkClass("lineFill")} style={rule} />
    </Section>
  );
}

const section = {
  margin: "0 0 8px",
  textAlign: "left" as const,
};

const img = {
  border: 0,
  display: "block",
  height: "auto",
  maxWidth: "100%",
  outline: "none",
};

const rule = {
  backgroundColor: COLORS.border,
  height: "1px",
  margin: "16px 0 0",
  width: "100%",
};
