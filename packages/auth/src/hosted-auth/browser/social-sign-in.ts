import { socialErrorMessage } from "./social-errors.js";
import type { HostedAuthApi } from "./window-auth.js";

/**
 * The provider pages a social sign-in may send the browser to. The hosted continue rules only
 * allow the issuer's own pages and registered product callbacks, so the provider's authorize URL
 * is checked here against this exact list instead.
 */
export const SOCIAL_PROVIDER_AUTHORIZE_ORIGINS: readonly string[] = [
  "https://accounts.google.com",
  "https://appleid.apple.com",
];

/** The provider authorize URL from a `/sign-in/social` reply, or null when it is not one we trust. */
export function socialProviderRedirectUrl(data: unknown): string | null {
  const raw = (data as { url?: unknown } | null)?.url;
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return SOCIAL_PROVIDER_AUTHORIZE_ORIGINS.includes(url.origin) ? url.toString() : null;
  } catch {
    return null;
  }
}

function asButton(node: Element | null): HTMLButtonElement | null {
  return node instanceof HTMLButtonElement ? node : null;
}

/**
 * `additionalData` is carried through the provider round trip and read back when the callback
 * creates the account; the sign-up and sign-in pages use it to say which Terms and Privacy notice it showed.
 */
export function bindSocialSignIn(
  auth: HostedAuthApi,
  additionalData?: () => Record<string, unknown>,
): void {
  for (const node of document.querySelectorAll("[data-social-provider]")) {
    const button = asButton(node);
    if (!button) continue;
    const labelEl = button.querySelector(".btn-label");
    button.dataset.label = labelEl?.textContent ?? button.textContent ?? "";
    button.addEventListener("click", async () => {
      auth.hideStatus();
      auth.setBusy(button, true);
      try {
        const callbackURL = auth.productHintLoginUrl();
        const { response, data } = await auth.postJson("/api/auth/sign-in/social", {
          provider: button.getAttribute("data-social-provider"),
          callbackURL,
          errorCallbackURL: callbackURL,
          ...(additionalData ? { additionalData: additionalData() } : {}),
        });
        if (!response.ok) {
          auth.showError(auth.GENERIC_NETWORK);
          return;
        }
        const providerUrl = socialProviderRedirectUrl(data);
        if (providerUrl) {
          window.location.assign(providerUrl);
          return;
        }
        auth.continueAfterAuth(data);
      } catch {
        auth.showError(auth.GENERIC_NETWORK);
      } finally {
        auth.setBusy(button, false);
      }
    });
  }
}

export function bindSocialCallbackError(auth: HostedAuthApi): void {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("error");
  const message = socialErrorMessage(code);
  if (!message) return;
  auth.showError(message);
  params.delete("error");
  params.delete("error_description");
  const next = `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", next);
}
