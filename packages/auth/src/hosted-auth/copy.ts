/**
 * Wording shared by every hosted page: product names, the one-account promise and the
 * two-step verification vocabulary. Pages import from here so a rename is one edit and the
 * sign-in screens never drift into five names for the same account.
 *
 * "Two-step verification" is the feature; an "authenticator app" is only the thing that
 * produces the code. Never write "authenticator" as a noun on its own.
 */
export const HOSTED_COPY = {
  accountName: "LAX Account",
  /** The one-account promise, as LAX Account words it. */
  oneAccountTitle: "One account for all of LAX",
  oneAccountLead: "Sign in once to manage your details, security and works across",
  /** The product names the promise lists, each set in its own product's colour. */
  oneAccountProducts: { bid: "LAX Bid", shop: "LAX Shop", art: "lax.art" },
  /** Quiet line under the heading when the person came from a product: "to continue to LAX Bid". */
  continueTo: "to continue to",
  /** The page headings: the account is named in words, whichever product the person came from. */
  titles: { signIn: "Sign in to LAX Account", signUp: "Create your LAX Account" },
  /**
   * The quiet line under the heading, naming what the account is for: the words around the product
   * name ("to bid at" + "LAX Bid"). Selling is Bid with a sell intent. No product, no line.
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
    "LAX Account is provided by London Auction Xchange LTD and London Art Exchange Ltd.",
  footer: { privacy: "Privacy notice", help: "Help" },
  /** Sign-in and sign-up cross-links and the create button, naming the service in words. */
  accountLinks: {
    noAccount: "Don't have a LAX Account?",
    haveAccount: "Already have a LAX Account?",
    create: "Create account",
    creating: "Creating account…",
  },
  signUpAgreement: {
    lead: "By creating a LAX Account you agree to the",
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
    bid: "LAX Bid",
    /** The white-label auction site: Bid's family, so it wears Bid's colour. */
    auctions: "LAX Auctions",
    shop: "LAX Shop",
    shopAdmin: "LAX Shop Admin",
    art: "lax.art",
  },
  twoStep: {
    name: "two-step verification",
    title: "Two-step verification",
    app: "authenticator app",
    codeLabel: "6-digit code",
  },
} as const;
