/**
 * The sign-in emails the legacy demo seed (`runLegacyDemoSeed`) creates users for. The seed reads
 * every user email from here, so the list can never drift from what the seed writes; it is also
 * the source `seededAccountEmails` (../shared/seeded-account-emails.ts) draws from.
 */
export const LEGACY_DEMO_EMAILS = {
  admin: "admin@lax.bid",
  accountant: "accountant@lax.bid",
  staffAuctionMgr: "staff-auction-mgr@lax.bid",
  staffCatalogue: "staff-catalogue@lax.bid",
  platformSpecialist: "platform-specialist@lax.bid",
  staffOps: "staff-ops@lax.bid",
  staffContent: "staff-content@lax.bid",
  staffSupport: "staff-support@lax.bid",
  staffReadonly: "staff-readonly@lax.bid",
  staffAdvisor: "staff-advisor@lax.bid",
  staffOperations: "staff-operations@lax.bid",
  user1: "user1@lax.bid",
  user2: "user2@lax.bid",
  googleTest: "google-test@lax.bid",
  appleTest: "apple-test@lax.bid",
  galleryAdmin: "gallery-admin@lax.bid",
  galleryFinance: "gallery-finance@lax.bid",
  suspended: "suspended@lax.bid",
  unverified: "unverified@lax.bid",
  bounced: "bounced@lax.bid",
  kycPending: "kyc-pending@lax.bid",
  kycRejected: "kyc-rejected@lax.bid",
  estateOwner: "estate-owner@lax.bid",
  companyOwner: "company-owner@lax.bid",
  consignor: "consignor@lax.bid",
  buyerAgent: "buyer-agent@lax.bid",
  viewer: "viewer@lax.bid",
  specialist: "specialist@lax.bid",
  onboardingIncomplete: "onboarding-incomplete@lax.bid",
} as const;
