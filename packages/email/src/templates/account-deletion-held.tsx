import { emailSubjects } from "@auction/branding";
import { BulletList } from "../components/BulletList.js";
import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { Subheading } from "../components/Subheading.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = emailSubjects.accountDeletionHeld;

export default function AccountDeletionHeldEmail({
  userName,
  title,
  basis,
  reasonsIntro,
  reasons,
  recheck,
  resolution,
  cancelDeletionUrl,
}: TemplateVarsByName["account-deletion-held"]) {
  return (
    <Layout category="account" eyebrow="Security" header="account" preview={basis} title={title}>
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>{basis}</TextBlock>
      <Subheading>{reasonsIntro}</Subheading>
      <BulletList items={reasons} roomy />
      <TextBlock>{recheck}</TextBlock>
      <TextBlock>{resolution}</TextBlock>
      <Button href={cancelDeletionUrl}>Cancel deletion</Button>
    </Layout>
  );
}
