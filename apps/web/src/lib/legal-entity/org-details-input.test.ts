import {
  ORG_DETAILS_ERRORS,
  ORG_DETAILS_FIELD_IDS,
  orgDetailsSummaryItems,
  validateOrgDetails,
} from "@/lib/legal-entity/org-details-input";
import { describe, expect, it } from "vitest";

const complete = {
  displayName: "Hart & Rowe",
  address: { line1: "14 Riverside Walk", city: "London", postalCode: "SE1 9PP", country: "UK" },
  displayNameTaken: false,
};

describe("validateOrgDetails", () => {
  it("passes a complete step", () => {
    expect(validateOrgDetails(complete)).toEqual({});
  });

  it("names every missing required field instead of one generic line", () => {
    expect(
      validateOrgDetails({
        displayName: "  ",
        address: { line1: "", city: " ", postalCode: "", country: "" },
        displayNameTaken: false,
      }),
    ).toEqual({
      displayName: ORG_DETAILS_ERRORS.displayNameMissing,
      line1: ORG_DETAILS_ERRORS.line1Missing,
      city: ORG_DETAILS_ERRORS.cityMissing,
      postalCode: ORG_DETAILS_ERRORS.postalCodeMissing,
      country: ORG_DETAILS_ERRORS.countryMissing,
    });
  });

  it("puts a taken name on the display name field", () => {
    expect(validateOrgDetails({ ...complete, displayNameTaken: true })).toEqual({
      displayName: ORG_DETAILS_ERRORS.displayNameTaken,
    });
  });
});

describe("orgDetailsSummaryItems", () => {
  it("lists errors in page order, each linking to its control", () => {
    expect(orgDetailsSummaryItems({ postalCode: "P", displayName: "D" })).toEqual([
      { fieldId: ORG_DETAILS_FIELD_IDS.displayName, message: "D" },
      { fieldId: ORG_DETAILS_FIELD_IDS.postalCode, message: "P" },
    ]);
  });
});
