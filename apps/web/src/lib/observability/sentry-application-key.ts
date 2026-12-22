/**
 * Application key the Sentry bundler plugin stamps on every script our build emits
 * (`next.config.ts`, `webpack.unstable_sentryWebpackPluginOptions.applicationKey`). The browser
 * `thirdPartyErrorFilterIntegration` (`sentry-client-options.ts`) reads it back from each stack
 * frame to tell our code from scripts the browser or an extension injects. Both sides import this
 * one constant, so they cannot drift apart.
 */
export const SENTRY_APPLICATION_KEY = "lax-web";
