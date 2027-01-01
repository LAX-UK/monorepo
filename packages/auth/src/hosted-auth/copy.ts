/**
 * Wording shared by every hosted page: product names, the one-account promise and the
 * two-step verification vocabulary. Pages import from here so a rename is one edit and the
 * sign-in screens never drift into five names for the same account.
 *
 * "Two-step verification" is the feature; an "authenticator app" is only the thing that
 * produces the code. Never write "authenticator" as a noun on its own.
 */
export const HOSTED_COPY = {
  accountName: "lax account",
  /** The one-account promise, as lax account words it. */
  oneAccountTitle: "One account for all of lax",
  oneAccountLead: "Sign in once to manage your details, security and works across",
  /** The same promise when this deployment offers one product: nothing to be "across". */
  oneAccountLeadSingle: "Sign in to manage your details, security and works on",
  /** The product names the promise lists, each set in plain text. */
  oneAccountProducts: { bid: "lax bid", shop: "lax shop", art: "lax art" },
  /** Quiet line under the heading when the person came from a product: "to continue to lax bid". */
  continueTo: "to continue to",
  /** The page headings: the account is named in words, whichever product the person came from. */
  titles: { signIn: "Sign in to lax account", signUp: "Create your lax account" },
  /**
   * The quiet line under the heading, naming what the account is for: the words around the product
   * name ("to bid at" + "lax bid"). Selling is Bid with a sell intent. No product, no line.
   */
  contextLines: {
    bid: { before: "to bid at", after: "" },
    bidSell: { before: "to send your work to", after: "specialists" },
    auctions: { before: "to bid on", after: "" },
    shop: { before: "to buy at", after: "" },
    art: { before: "to enquire and follow artists on", after: "" },
  },
  /**
   * Who provides the account, for the footer. The issuer may not import `@auction/branding`, so
   * this is a copy of `legalOperatorSentence("account")`; `packages/branding/tests` fails when it
   * drifts from the registry.
   */
  accountOperators:
    "lax account is provided by London Auction Xchange LTD and London Art Exchange Ltd.",
  footer: { privacy: "Privacy notice", help: "Help" },
  /** Above the sign-in form, by the reason the product gave for asking again. */
  signInNotices: {
    session_expired: { title: "Your session timed out.", detail: "Sign in again to continue." },
  },
  /** Sign-in and sign-up cross-links and the create button, naming the service in words. */
  accountLinks: {
    noAccount: "Don't have a lax account?",
    haveAccount: "Already have a lax account?",
    create: "Create account",
    creating: "Creating account…",
  },
  signUpAgreement: {
    lead: "By creating a lax account you agree to the",
    terms: "Terms",
    privacy: "Privacy notice",
  },
  /** Under Google and Apple on sign-in, which can also create the account. */
  socialSignInAgreement: {
    lead: "By continuing, you agree to the",
    terms: "Terms",
    privacy: "Privacy notice",
  },
  theme: { toDark: "Switch to dark theme", toLight: "Switch to light theme" },
  products: {
    bid: "lax bid",
    /** The white-label auction site: Bid's family, so its name matches Bid's. */
    auctions: "lax auctions",
    shop: "lax shop",
    shopAdmin: "lax shop admin",
    art: "lax art",
  },
  twoStep: {
    name: "two-step verification",
    title: "Two-step verification",
    app: "authenticator app",
    codeLabel: "6-digit code",
  },
} as const;
