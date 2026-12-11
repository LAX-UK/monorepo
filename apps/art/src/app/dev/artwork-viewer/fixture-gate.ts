/**
 * The artwork viewer's test page and its fixture pictures exist only outside production builds:
 * local development and test runs, or a production build started on purpose for the browser tests
 * with `CARD_FIXTURE_REVIEW=1`. No deployed environment sets that variable, so the routes answer
 * 404 there.
 */
export function isViewerFixtureAvailable(
  nodeEnv: string | undefined = process.env.NODE_ENV,
  optIn: string | undefined = process.env.CARD_FIXTURE_REVIEW,
): boolean {
  return nodeEnv !== "production" || optIn === "1";
}
