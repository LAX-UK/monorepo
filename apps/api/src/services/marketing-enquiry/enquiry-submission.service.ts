import type { EnquiryIntakeInput } from "@auction/validators";
import type {
  IMarketingEnquiryIntake,
  MarketingEnquirySubmitted,
} from "../interfaces/marketing-enquiry-service.js";
import type { EnquirerAccountResolution, EnquirerViewer } from "./enquirer-account.resolver.js";
import type { IEnquiryDraftTokens } from "./enquiry-draft-token.js";
import { enquiryIntentOf } from "./enquiry-intake.mapper.js";

export type EnquirySubmissionResult =
  | ({ ok: true } & MarketingEnquirySubmitted)
  | { ok: false; status: number; code: string; error: string };

/** Why a signed-in sender is refused when their account cannot be looked up. */
export const ACCOUNT_NOT_CONFIRMED = {
  status: 403,
  code: "account_not_confirmed",
  error:
    "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.",
} as const;

/** What the public endpoint needs from the person's request: who they are, if signed in. */
export interface IEnquirySubmission {
  submit(
    input: EnquiryIntakeInput,
    viewer: EnquirerViewer | null,
  ): Promise<EnquirySubmissionResult>;
}

/** The name and email an account is known by. */
export type EnquirerIdentity = { name: string; email: string };

export type EnquirySubmissionDeps = {
  intake: IMarketingEnquiryIntake;
  /** Who an account is, so a signed-in sender is never sent under another identity. */
  identities: { identityOf(userId: string): Promise<EnquirerIdentity | null> };
  drafts: Pick<IEnquiryDraftTokens, "verify">;
  accounts: {
    resolve(input: {
      viewer: EnquirerViewer | null;
      intent: ReturnType<typeof enquiryIntentOf>;
      legalEntityId?: string | undefined;
    }): Promise<EnquirerAccountResolution>;
  };
};

/**
 * Turns a request into an enquiry: whose account it is sent from, and whose uploaded files go with
 * it. A signed-in sender brings their own uploads; a visitor brings the draft token they uploaded
 * under. A draft token that has expired costs the visitor their files, never the enquiry.
 */
export class EnquirySubmissionService implements IEnquirySubmission {
  constructor(private readonly deps: EnquirySubmissionDeps) {}

  async submit(
    input: EnquiryIntakeInput,
    viewer: EnquirerViewer | null,
  ): Promise<EnquirySubmissionResult> {
    const resolution = await this.deps.accounts.resolve({
      viewer,
      intent: enquiryIntentOf(input),
      legalEntityId: "legalEntityId" in input ? input.legalEntityId : undefined,
    });
    if (!resolution.ok) return resolution;

    const sender = await this.senderOf(input, viewer);
    if (!sender.ok) return sender;
    const submitted = await this.deps.intake.submit(sender.input, {
      account: resolution.account,
      uploadOwner: this.uploadOwnerOf(input, viewer),
    });
    return { ok: true, ...submitted };
  }

  /**
   * A signed-in sender's enquiry carries their account's email and name, whatever the client sent.
   * An account with no name keeps the name that was submitted. A visitor's enquiry is unchanged.
   * A signed-in sender whose account cannot be found is refused: the client's email is never used.
   */
  private async senderOf(
    input: EnquiryIntakeInput,
    viewer: EnquirerViewer | null,
  ): Promise<
    { ok: true; input: EnquiryIntakeInput } | (typeof ACCOUNT_NOT_CONFIRMED & { ok: false })
  > {
    if (!viewer) return { ok: true, input };
    const account = await this.deps.identities.identityOf(viewer.userId);
    if (!account) return { ok: false, ...ACCOUNT_NOT_CONFIRMED };
    const name = account.name.trim();
    return {
      ok: true,
      input: { ...input, email: account.email.trim().toLowerCase(), ...(name ? { name } : {}) },
    };
  }

  private uploadOwnerOf(input: EnquiryIntakeInput, viewer: EnquirerViewer | null) {
    if (viewer) return { ownerUserId: viewer.userId };
    if (input.intent !== "private_sale_sell" || !input.draftToken) return undefined;
    const draft = this.deps.drafts.verify(input.draftToken);
    return draft ? { enquiryDraftId: draft.draftId } : undefined;
  }
}
