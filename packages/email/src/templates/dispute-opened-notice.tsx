import { HelpBlock } from "../components/HelpBlock.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import { TextLink } from "../components/TextLink.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = (vars: TemplateVarsByName["dispute-opened-notice"]) =>
  vars.needsAllocation
    ? "Payment dispute needs allocating"
    : `Payment dispute opened for ${vars.entityName}`;

export default function DisputeOpenedNoticeEmail(
  vars: TemplateVarsByName["dispute-opened-notice"],
) {
  return (
    <Layout
      category="alert"
      eyebrow="Dispute opened"
      preview={`Payment dispute opened for ${vars.entityName}`}
      title="Payment dispute opened"
    >
      <TextBlock>Hi {vars.recipientFirstName || "there"},</TextBlock>
      {vars.needsAllocation ? (
        <TextBlock>
          A buyer has opened a payment dispute that needs allocating:{" "}
          <strong>{vars.entityName}</strong>. No seller payout is released for the payments it may
          cover until it is allocated.
        </TextBlock>
      ) : (
        <TextBlock>
          A buyer has opened a payment dispute affecting <strong>{vars.entityName}</strong>.
        </TextBlock>
      )}
      <TextBlock>
        Amount: {vars.currency} {vars.amount}
        <br />
        Reason: {vars.reason || "Not provided"}
        {vars.dueBy ? (
          <>
            <br />
            Respond by: {vars.dueBy}
          </>
        ) : null}
      </TextBlock>
      {vars.reviewUrl ? (
        <TextBlock>
          <TextLink href={vars.reviewUrl} strong>
            Open the dispute
          </TextLink>
        </TextBlock>
      ) : null}
      <HelpBlock email={vars.supportContactEmail} />
    </Layout>
  );
}
