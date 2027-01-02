import { contextLine, oneAccountSection } from "../chrome.js";
import { HOSTED_COPY } from "../copy.js";
import { escapeHostedHtml } from "../escape.js";
import {
  accountSwitchAnchor,
  buildHostedAuthHtml,
  continuationAnchor,
  floatingInput,
  hostedButton,
  passwordField,
  statusRegions,
  turnstileHost,
  viewChrome,
} from "../html.js";
import { hostedLegalProduct } from "../legal-links.js";
import { hostedInfoNotice } from "../notice.js";
import { PASSKEY_COPY } from "../passkey-copy.js";
import { HOSTED_AUTH_ASSET_VERSION } from "../policy.js";
import { signUpViaAttribute } from "../sign-up-via-attribute.js";
import { socialActions } from "../social-actions.js";
import {
  type HostedAuthView,
  hostedAuthViewFromSearch,
  resolveHostedProductBackLink,
} from "../view.js";

export { HOSTED_LOGIN_SCRIPT } from "../scripts.js";

/** The email box lets the browser offer saved passkeys when passkeys are on. */
function emailAutocomplete(view: HostedAuthView): string {
  return view.capabilities.passkeysEnabled ? "username webauthn" : "username";
}

function phoneAndSignUp(view: HostedAuthView): string {
  // A re-check confirms the person already signed in: never offer a new account.
  if (view.flow.reauth) return "";
  if (view.flow.audience === "staff") {
    return `<p class="links-secondary staff-access-note">Access is limited to lax staff accounts. Ask an administrator if you need access.</p>`;
  }
  const signUp = `<p class="links-secondary">${escapeHostedHtml(HOSTED_COPY.accountLinks.noAccount)} ${accountSwitchAnchor("Create account", "/sign-up", view.flow)}</p>`;
  return `<div class="links links--stacked" data-login-chrome="footer">${signUp}</div>
    ${oneAccountSection(`?v=${HOSTED_AUTH_ASSET_VERSION}`, view.capabilities.offeredProducts)}`;
}

/** Why the person is being asked again, when the product said. */
function signInNotice(view: HostedAuthView): string {
  const reason = view.flow.signInReason;
  return reason ? hostedInfoNotice(HOSTED_COPY.signInNotices[reason]) : "";
}

function magicLinkInsteadButton(view: HostedAuthView): string {
  if (view.flow.audience === "staff") return "";
  return hostedButton({
    label: "Email me a sign-in link instead",
    type: "button",
    kind: "secondary",
    id: "magic-link-instead",
    loadingLabel: "Sending…",
  });
}

function emailFirstBody(view: HostedAuthView): string {
  return `<div id="login-root" class="auth-stack" data-email-first="true" data-legal-product="${hostedLegalProduct(view.flow.product)}"${signUpViaAttribute(view)}>
    ${signInNotice(view)}
    ${socialActions(view, HOSTED_COPY.socialSignInAgreement, { passkey: true })}
    <form id="login-form" class="auth-form" novalidate>
      <div class="auth-step" data-login-step="email">
        ${floatingInput({ id: "email", label: "Email address", type: "email", autocomplete: emailAutocomplete(view), ...(view.flow.loginHint ? { value: view.flow.loginHint } : {}) })}
        ${hostedButton({ label: "Continue", loadingLabel: "Continue" })}
      </div>
      <div class="auth-step" data-login-step="credentials" hidden>
        <div class="email-summary">
          <span class="email-summary-label">Email</span>
          <div class="email-summary-row">
            <span id="email-summary-value" class="email-summary-value"></span>
            ${hostedButton({ label: "Change", type: "button", kind: "link", id: "change-email" })}
          </div>
        </div>
        ${passwordField({ id: "password", label: "Password", autocomplete: "current-password" })}
        <div class="field-row-end">${continuationAnchor("Forgot password?", "/forgot-password", view.flow)}</div>
        ${hostedButton({ label: "Sign in", loadingLabel: "Signing in…" })}
        ${magicLinkInsteadButton(view)}
      </div>
      <div class="auth-step" data-login-step="magic-link-sent" hidden>
        <p id="magic-link-confirmation" class="lead"></p>
        ${hostedButton({
          label: "Resend sign-in link",
          type: "button",
          kind: "secondary",
          id: "magic-link-resend",
          loadingLabel: "Sending…",
        })}
        ${hostedButton({ label: "Use a different email", type: "button", kind: "link", id: "different-email" })}
      </div>
      ${turnstileHost()}
      ${statusRegions()}
    </form>
    ${phoneAndSignUp(view)}
  </div>`;
}

function combinedBody(view: HostedAuthView): string {
  return `<div id="login-root" class="auth-stack" data-email-first="false" data-legal-product="${hostedLegalProduct(view.flow.product)}"${signUpViaAttribute(view)}>
    ${signInNotice(view)}
    ${socialActions(view, HOSTED_COPY.socialSignInAgreement, { passkey: true })}
    <form id="login-form" class="auth-form" novalidate>
      ${floatingInput({ id: "email", label: "Email address", type: "email", autocomplete: emailAutocomplete(view), ...(view.flow.loginHint ? { value: view.flow.loginHint } : {}) })}
      ${passwordField({ id: "password", label: "Password", autocomplete: "current-password" })}
      <div class="field-row-end">${continuationAnchor("Forgot password?", "/forgot-password", view.flow)}</div>
      ${hostedButton({ label: "Sign in", loadingLabel: "Signing in…" })}
      ${hostedButton({
        label: "Email me a sign-in link instead",
        type: "button",
        kind: "secondary",
        id: "magic-link-instead",
        loadingLabel: "Sending…",
      })}
      ${turnstileHost()}
      ${statusRegions()}
    </form>
    ${phoneAndSignUp(view)}
  </div>`;
}

/**
 * lax account asked for a fresh sign-in, but the issuer could not fix the person (no session, or
 * nothing to confirm with): the ordinary form, still titled "Confirm it's you" with the reason,
 * and without sign-up. Account's callback still accepts only the person already signed in there.
 */
function reauthLead(view: HostedAuthView) {
  const copy = PASSKEY_COPY.confirm;
  return {
    title: copy.title,
    description: view.flow.reauthReason ? copy.leadByReason[view.flow.reauthReason] : copy.lead,
    showDestination: false,
  };
}

export function buildHostedLoginHtml(view: HostedAuthView = hostedAuthViewFromSearch("")): string {
  const productBack = resolveHostedProductBackLink(view);
  if (view.flow.reauth) {
    return buildHostedAuthHtml({
      ...reauthLead(view),
      ...viewChrome(view),
      body: view.capabilities.emailFirst ? emailFirstBody(view) : combinedBody(view),
      scriptSrc: "/hosted-login.js",
    });
  }
  // Staff sign-in names its tool in the lead; customers are told where they are heading.
  const lead =
    view.flow.audience === "staff"
      ? { description: "Staff sign-in for lax shop admin.", showDestination: false }
      : { contextLine: contextLine(view.brand.chip, view.flow.context) };
  return buildHostedAuthHtml({
    title: HOSTED_COPY.titles.signIn,
    ...lead,
    ...viewChrome(view),
    body: view.capabilities.emailFirst ? emailFirstBody(view) : combinedBody(view),
    scriptSrc: "/hosted-login.js",
    ...(productBack ? { productBack } : {}),
  });
}

export type { HostedLoginStep } from "../browser/login-state.js";
