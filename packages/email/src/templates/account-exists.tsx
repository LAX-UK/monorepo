import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "You already have a LAX Account";

export default function AccountExists({
  signInUrl,
  resetPasswordUrl,
  userName,
}: TemplateVarsByName["account-exists"]) {
  return (
    <Layout
      category="account"
      eyebrow="Sign in"
      preview="You already have a LAX Account. Sign in, or reset your password."
      title="You already have a LAX Account"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        Someone tried to create a LAX Account with this email address, and you already have one.
        Sign in to carry on.
      </TextBlock>
      <Button href={signInUrl}>Sign in</Button>
      <TextBlock>
        If you have forgotten your password, you can <a href={resetPasswordUrl}>reset it here</a>.
      </TextBlock>
      <TextBlock>If this was not you, you can ignore this email.</TextBlock>
    </Layout>
  );
}
