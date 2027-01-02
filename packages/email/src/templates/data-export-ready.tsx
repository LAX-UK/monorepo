import { emailSubjects } from "@auction/branding";
import { Button } from "../components/Button.js";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { Subheading } from "../components/Subheading.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = emailSubjects.dataExportReady;

/** Links to lax account only: the file itself is never in an email, and a download needs a recent sign-in. */
export default function DataExportReadyEmail({
  userName,
  dataExportUrl,
  expiresDisplay,
  retentionDays,
}: TemplateVarsByName["data-export-ready"]) {
  return (
    <Layout
      category="account"
      eyebrow="Privacy"
      header="account"
      preview={`Your data is ready to download until ${expiresDisplay}.`}
      title="Your data is ready"
    >
      <TextBlock>Hi {userName || "there"},</TextBlock>
      <TextBlock>
        The copy of your data you asked for is ready. Sign in to lax account to download it. For
        your security we ask you to confirm it is you first.
      </TextBlock>
      <FactCard rows={[{ label: "Available until", value: expiresDisplay }]} />
      <Button href={dataExportUrl}>Go to your data</Button>
      <Subheading>How long it stays</Subheading>
      <TextBlock>
        The copy stays available for {retentionDays} days and is then deleted. You can delete it
        yourself sooner from the same page, and ask for a new one at any time.
      </TextBlock>
      <TextBlock>
        If you did not ask for this, sign in and secure your account from the security page.
      </TextBlock>
    </Layout>
  );
}
