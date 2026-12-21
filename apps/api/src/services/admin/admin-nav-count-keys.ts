/** Every count the shared nav counts return, once; the list the Home registry is checked against. */
export const ADMIN_NAV_COUNT_KEYS = [
  "submissionsPending",
  "artistsPending",
  "conditionReportsPending",
  "manualReviewCount",
  "onboardingIssuesTotal",
  "lotFulfilmentPending",
  "collectionsToHandOver",
  "withdrawalsPending",
  "disputesOpen",
  "payoutsFailed",
  "saleroomLiveCount",
  "invitationsPending",
  "draftSalesNeedingSetup",
  "draftLotsMissingPhotos",
  "amlScreeningsPending",
  "sourceOfFundsPending",
  "telephoneBookingsPending",
  "legalEntityStripeRequirementsCount",
  "failedJobsNeedsReview",
] as const;
export type AdminNavCountKey = (typeof ADMIN_NAV_COUNT_KEYS)[number];
