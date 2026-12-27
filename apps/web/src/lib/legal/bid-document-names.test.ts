import { accountOnboardingClientFormSchema } from "@auction/validators";
import { describe, expect, it } from "vitest";
import { BID_DOCUMENT_TITLES } from "./bid-document-names";

describe("the sign-up checkbox error", () => {
  it("names the terms by the title of their page", () => {
    const result = accountOnboardingClientFormSchema.safeParse({ acceptTerms: false });
    const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
    expect(messages).toContain(`You must accept the ${BID_DOCUMENT_TITLES.terms}`);
  });
});
