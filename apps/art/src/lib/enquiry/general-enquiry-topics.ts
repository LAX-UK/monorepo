/**
 * The topics a general enquiry can be about. Client-safe: no server or contract imports, so the
 * lazily loaded enquiry form can use it without pulling in the submit code.
 */
export const ART_GENERAL_ENQUIRY_TOPICS = [
  { value: "general", label: "General enquiry" },
  { value: "private_viewing", label: "Private viewing" },
  { value: "art_advisory", label: "Art advisory" },
  { value: "selling", label: "Selling with LAX" },
  { value: "exhibition", label: "Exhibition" },
] as const;

export type ArtGeneralEnquiryTopic = (typeof ART_GENERAL_ENQUIRY_TOPICS)[number]["value"];
