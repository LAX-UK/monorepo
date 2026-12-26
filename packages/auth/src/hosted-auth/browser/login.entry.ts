import { HOSTED_AUTH_POLICY } from "../policy.js";
import { createCaptchaGate } from "./captcha-gate.js";
import { legalAcceptanceFields } from "./legal-acceptance.js";
import {
  type HostedLoginStep,
  announcementForLoginStep,
  focusTargetForLoginStep,
  nextLoginStep,
} from "./login-state.js";
import { bindPasskeySignIn } from "./passkey-sign-in-dom.js";
import { signUpViaFields } from "./sign-up-via.js";
import { bindSocialCallbackError, bindSocialSignIn } from "./social-sign-in.js";
import { asButton, hostedAuth, inputValue, submitButton } from "./window-auth.js";

const auth = hostedAuth();
const captcha = createCaptchaGate(auth);
bindSocialCallbackError(auth);
bindPasskeySignIn(auth);
const root = document.getElementById("login-root");
// Google and Apple can create the account here, so they carry the statement the page showed and,
// on lax auctions, where the person came from; email and password sign-in does not.
bindSocialSignIn(auth, () => ({
  ...legalAcceptanceFields(root?.dataset.legalProduct),
  ...signUpViaFields(root?.dataset.signUpVia),
}));
const form = document.getElementById("login-form");
const emailFirst = root?.getAttribute("data-email-first") === "true";
const cooldownMs = HOSTED_AUTH_POLICY.magicLinkCooldownMs;
let step: HostedLoginStep = emailFirst ? "email" : "credentials";
let cooldownUntil = 0;

function setStep(next: HostedLoginStep): void {
  if (!root) return;
  step = next;
  for (const node of root.querySelectorAll("[data-login-step]")) {
    if (node instanceof HTMLElement) {
      node.hidden = node.getAttribute("data-login-step") !== next;
    }
  }
  const methods = root.querySelector("[data-login-chrome=methods]");
  if (methods instanceof HTMLElement) {
    methods.hidden = next === "magic-link-sent" || methods.dataset.methodsEmpty === "true";
  }
  const footer = root.querySelector("[data-login-chrome=footer]");
  if (footer instanceof HTMLElement) footer.hidden = next === "magic-link-sent";
  const summary = document.getElementById("email-summary-value");
  if (summary) summary.textContent = inputValue("email").trim();
  const confirmation = document.getElementById("magic-link-confirmation");
  if (confirmation && next === "magic-link-sent") {
    confirmation.textContent = `If we find an account for ${inputValue("email").trim()}, we'll email a secure sign-in link. Links expire in ${String(HOSTED_AUTH_POLICY.magicLinkExpiresMinutes)} minutes.`;
  }
  auth.announce(
    {
      email: announcementForLoginStep("email"),
      credentials: announcementForLoginStep("credentials"),
      "magic-link-sent": announcementForLoginStep("magic-link-sent"),
    }[next] || "",
  );
  const focusId = {
    email: focusTargetForLoginStep("email"),
    credentials: focusTargetForLoginStep("credentials"),
    "magic-link-sent": focusTargetForLoginStep("magic-link-sent"),
  }[next];
  window.setTimeout(() => auth.focusById(focusId), 0);
}

async function signInEmail(submit: HTMLButtonElement | null): Promise<void> {
  if (!auth.validateFields(["email", "password"])) return;
  auth.hideStatus();
  auth.setBusy(submit, true);
  try {
    const { response, data } = await auth.postJson("/api/auth/sign-in/email", {
      email: inputValue("email").trim(),
      password: inputValue("password"),
    });
    if (await captcha.handle(data, [submit])) return;
    if (!response.ok) {
      auth.reportFailure({ response, data }, "sign-in", auth.GENERIC_SIGN_IN);
      return;
    }
    auth.continueAfterAuth(data);
  } catch {
    auth.showError(auth.GENERIC_NETWORK);
  } finally {
    auth.setBusy(submit, false);
  }
}

async function sendMagicLink(button: HTMLButtonElement | null): Promise<void> {
  if (!auth.validateFields(["email"])) return;
  if (Date.now() < cooldownUntil) return;
  auth.hideStatus();
  auth.setBusy(button, true);
  try {
    // The issuer refuses a sign-in link without a valid check, so the check comes first and the
    // request goes out once, with its token.
    const usedToken = await auth.awaitTurnstileToken([button]);
    let result: Awaited<ReturnType<typeof auth.postJson>>;
    try {
      result = await auth.postJson("/api/auth/sign-in/magic-link", {
        email: inputValue("email").trim(),
        callbackURL: auth.magicLinkCallbackUrl(),
      });
    } finally {
      // A token works once, even when the request threw after the server got it: the next try, a
      // resend, waits for a fresh one. It is cleared before the answer is handled, so a new check
      // that answer asks for is not wiped.
      if (usedToken) auth.clearTurnstileToken();
    }
    const { response, data } = result;
    if (await captcha.handle(data, [button])) return;
    if (!response.ok) {
      auth.reportFailure({ response, data }, "other", auth.GENERIC_NETWORK);
      return;
    }
    cooldownUntil = Date.now() + cooldownMs;
    // The sent step already says it, once, and announces it.
    setStep("magic-link-sent");
    const resend = asButton(document.getElementById("magic-link-resend"));
    if (resend) {
      auth.setBusy(resend, true);
      resend.textContent = "Wait 30s to resend";
      window.setTimeout(() => {
        resend.textContent = resend.dataset.label || "Resend sign-in link";
        auth.setBusy(resend, false);
      }, cooldownMs);
    }
  } catch {
    auth.showError(auth.GENERIC_NETWORK);
  } finally {
    if (button && button.id !== "magic-link-resend") auth.setBusy(button, false);
  }
}

if (form instanceof HTMLFormElement) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = submitButton(form, event);
    if (emailFirst && step === "email") {
      if (!auth.validateFields(["email"])) return;
      setStep(nextLoginStep("email", "continue-email"));
      return;
    }
    await signInEmail(submit);
  });
}

const changeEmail = document.getElementById("change-email");
if (changeEmail) {
  changeEmail.addEventListener("click", () => {
    auth.hideStatus();
    auth.clearTurnstileToken();
    setStep("email");
  });
}

const magicInstead = asButton(document.getElementById("magic-link-instead"));
if (magicInstead) {
  magicInstead.addEventListener("click", () => {
    void sendMagicLink(magicInstead);
  });
}

const magicResend = asButton(document.getElementById("magic-link-resend"));
if (magicResend) {
  magicResend.dataset.label = magicResend.textContent || "Resend sign-in link";
  magicResend.addEventListener("click", () => {
    void sendMagicLink(magicResend);
  });
}

const differentEmail = document.getElementById("different-email");
if (differentEmail) {
  differentEmail.addEventListener("click", () => {
    auth.hideStatus();
    setStep("email");
  });
}
