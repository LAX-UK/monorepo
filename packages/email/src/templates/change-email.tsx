import { Button } from "../components/Button.js";
import { HelpBlock } from "../components/HelpBlock.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "Confirm your email change";

export default function ChangeEmail({
  confirmationUrl,
  oldEmail,
  newEmail,
  userName,
  recipient,
  validForDays,
}: TemplateVarsByName["change-email"]) {
  const isNewInbox = recipient === "new";
  return (
    <Layout
      category="account"
      eyebrow="Email change"
      preview={
        isNewInbox
          ? "Confirm you control this address for your lax account."
          : "Confirm this email change from your current address."
      }
      title="Confirm email change"
    >
      <TextBlock>Hi {userName || (isNewInbox ? newEmail : oldEmail)},</TextBlock>
      {isNewInbox ? (
        <>
          <TextBlock>
            Someone requested to use this address ({newEmail}) as the login email for a lax account
            currently registered as {oldEmail}. Confirm only if this was you.
          </TextBlock>
          <Button href={confirmationUrl}>Confirm I control this address</Button>
        </>
      ) : (
        <>
          <TextBlock>
            We received a request to change your lax account email from {oldEmail} to {newEmail}.
            Click below to confirm you still control {oldEmail} and approve this change.
          </TextBlock>
          <Button href={confirmationUrl}>Confirm from current email</Button>
        </>
      )}
      {validForDays ? (
        <TextBlock>{`The link works for ${validForDays} ${validForDays === 1 ? "day" : "days"}.`}</TextBlock>
      ) : null}
      <TextBlock>If this was not you, do not click the link and contact support.</TextBlock>
      <HelpBlock />
    </Layout>
  );
}
