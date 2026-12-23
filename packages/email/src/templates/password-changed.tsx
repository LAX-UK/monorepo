import { emailSubjects } from "@auction/branding";
import { SecurityNotice } from "../components/SecurityNotice.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = emailSubjects.passwordChanged;

export default function PasswordChanged(vars: TemplateVarsByName["password-changed"]) {
  return (
    <SecurityNotice
      {...vars}
      preview="Your lax account password was changed."
      title="Password changed"
    >
      <TextBlock>
        The password for your lax account was changed. It signs you in to lax bid, lax shop and lax
        art.
      </TextBlock>
    </SecurityNotice>
  );
}
