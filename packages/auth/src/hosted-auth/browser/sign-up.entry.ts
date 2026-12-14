import { showPasswordBreached } from "./password-breached.js";
import { signUpLegalAcceptanceFields } from "./sign-up-legal-acceptance.js";
import { signUpOutcome } from "./sign-up-outcome.js";
import { signUpViaFields } from "./sign-up-via.js";
import { bindSocialCallbackError, bindSocialSignIn } from "./social-sign-in.js";
import { hostedAuth, inputValue, submitButton } from "./window-auth.js";

const auth = hostedAuth();
bindSocialCallbackError(auth);
// What the page tells the issuer about the new account, for the email form and the Google/Apple
// buttons alike: the statement it showed and, on lax auctions, where the person came from.
const signUpFields = () => ({
  ...signUpLegalAcceptanceFields(),
  ...signUpViaFields(document.getElementById("signup-root")?.dataset.signUpVia),
});
bindSocialSignIn(auth, signUpFields);
const form = document.getElementById("signup-form");
if (!(form instanceof HTMLFormElement)) {
  throw new Error("hosted sign-up form missing");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!auth.validateFields(["name", "email", "password"])) return;
  auth.hideStatus();
  const submit = submitButton(form, event);
  auth.setBusy(submit, true);
  try {
    const { response, data } = await auth.postJson("/api/auth/sign-up/email", {
      name: inputValue("name").trim(),
      email: inputValue("email").trim(),
      password: inputValue("password"),
      ...signUpFields(),
    });
    if (response.status === 429 || response.status >= 500) {
      auth.reportFailure({ response, data }, "other", auth.GENERIC_REGISTER);
      return;
    }
    const outcome = signUpOutcome({
      requireEmailVerification: auth.config.requireEmailVerification,
      status: response.status,
      data,
    });
    if (outcome === "password-breached") {
      showPasswordBreached(auth);
      return;
    }
    if (outcome === "check-email") {
      auth.showSuccess(auth.REGISTER_CHECK_EMAIL);
      return;
    }
    if (outcome === "generic-error") {
      auth.showError(auth.GENERIC_REGISTER);
      return;
    }
    auth.showSuccess("Account created. Check your email if verification is required.");
    if (data && typeof data === "object" && "url" in data && typeof data.url === "string") {
      auth.continueAfterAuth(data);
      return;
    }
    auth.restartProduct();
  } catch {
    auth.showError(auth.GENERIC_NETWORK);
  } finally {
    auth.setBusy(submit, false);
  }
});
