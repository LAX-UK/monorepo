import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import { TextLink } from "../components/TextLink.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "You already have a lax account";

export default function AccountExists({
  signInUrl,
  resetPasswordUrl,
  userName,
}: TemplateVarsByName["account-exists"]) {
  return (
    <Layout
      category="account"
      eyebrow="Sign in"
      preview="You already have a lax account. Sign in, or reset your password."
      title="You already have a lax account"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        Someone tried to create a lax account with this email address, and you already have one.
        Sign in to carry on.
      </TextBlock>
      <Button href={signInUrl}>Sign in</Button>
      <TextBlock>
        If you have forgotten your password, you can{" "}
        <TextLink href={resetPasswordUrl}>reset it here</TextLink>.
      </TextBlock>
      <TextBlock>If this was not you, you can ignore this email.</TextBlock>
    </Layout>
  );
}
