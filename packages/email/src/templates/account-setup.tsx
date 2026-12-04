import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "Finish setting up your LAX Account";

export default function AccountSetup({
  setupUrl,
  userName,
  expirationMinutes,
}: TemplateVarsByName["account-setup"]) {
  return (
    <Layout
      category="account"
      eyebrow="Set up"
      preview="Choose your password to finish setting up your account."
      title="Finish setting up your account"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        An account for this email address has not been finished yet. Choose your password to finish
        setting it up. This also replaces any password set earlier.
      </TextBlock>
      <Button href={setupUrl}>Choose your password</Button>
      <TextBlock>This link expires in {expirationMinutes} minutes.</TextBlock>
      <TextBlock>If this was not you, you can ignore this email.</TextBlock>
    </Layout>
  );
}
