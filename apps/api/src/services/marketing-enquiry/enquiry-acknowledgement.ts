import { enquiryDepartmentLabel, lotEnquiryWorkLabel } from "@auction/domain";
import type {
  ClaimedEnquiryFiles,
  EnquirableLot,
  MarketingEnquiryRecord,
} from "@auction/persistence/interfaces";
import type { EnquiryIntakeInput } from "@auction/validators";
import { enquiryTopicLabel } from "./enquiry-view.js";

/**
 * What the acknowledgement repeats back to the sender: the path, the department and work, and how
 * many photos arrived. Email is not a confidential channel, so it never includes the price in
 * mind, the budget, the notes or the files themselves.
 */
export type EnquiryAcknowledgementSummary = {
  kind: "sell" | "buy" | "general" | "lot";
  topicLabel?: string;
  departmentLabel?: string;
  work?: string;
  photoCount: number;
};

/** Tells the sender their enquiry arrived. */
export interface IEnquiryAcknowledgement {
  send(enquiry: MarketingEnquiryRecord, summary: EnquiryAcknowledgementSummary): Promise<void>;
}

/** Used where acknowledgements are not sent. */
export const noEnquiryAcknowledgement: IEnquiryAcknowledgement = {
  async send() {},
};

export function summariseForAcknowledgement(
  input: EnquiryIntakeInput,
  files: ClaimedEnquiryFiles,
  lot?: EnquirableLot | null,
): EnquiryAcknowledgementSummary {
  // A lot enquiry names the work it was stored about; when the lot was not enquirable it is
  // acknowledged as the general enquiry it was stored as.
  if (input.intent === "lot" && lot) {
    return { kind: "lot", work: lotEnquiryWorkLabel(lot.snapshot), photoCount: files.images };
  }
  if (input.intent === "lot") {
    return { kind: "general", topicLabel: enquiryTopicLabel("buying"), photoCount: files.images };
  }
  if (input.intent === "private_sale_sell") {
    return {
      kind: "sell",
      departmentLabel: enquiryDepartmentLabel(input.departmentSlug),
      work: `${input.artist}, ${input.title}`,
      photoCount: files.images,
    };
  }
  if (input.intent === "private_sale_buy") return { kind: "buy", photoCount: files.images };
  return { kind: "general", topicLabel: enquiryTopicLabel(input.topic), photoCount: files.images };
}
