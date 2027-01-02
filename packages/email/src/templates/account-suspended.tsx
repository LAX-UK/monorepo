import { SITE_SHORT_NAME, SUSPENSION_EFFECT_SENTENCE } from "@auction/branding";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import { TextLink } from "../components/TextLink.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = `Your ${SITE_SHORT_NAME} account has been suspended`;

export default function AccountSuspendedEmail({
  userName,
  supportContactEmail,
}: TemplateVarsByName["account-suspended"]) {
  return (
    <Layout
      category="account"
      eyebrow="Account status"
      preview={SUSPENSION_EFFECT_SENTENCE}
      title="Account suspended"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        Your {SITE_SHORT_NAME} account has been suspended. {SUSPENSION_EFFECT_SENTENCE}
      </TextBlock>
      <TextBlock>
        If you believe this is a mistake, contact{" "}
        <TextLink href={`mailto:${supportContactEmail}`}>{supportContactEmail}</TextLink> and
        include the email address on this account.
      </TextBlock>
    </Layout>
  );
}
