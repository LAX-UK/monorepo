"use client";

import { AuthLayout } from "@/components/auth/auth-layout";
import { isSafeNextPath } from "@/lib/auth/safe-next-path";
import { SIGN_IN_KEPT_PARAM } from "@/lib/auth/sign-in-kept-param";
import Link from "next/link";

const ERROR_COPY: Record<string, { title: string; description: string }> = {
  oidc_callback: {
    title: "Sign-in could not be completed",
    description: "Your login session expired or the response was invalid. Please try again.",
  },
  oidc_exchange: {
    title: "Sign-in could not be completed",
    description: "We could not finish signing you in with the identity provider. Please try again.",
  },
  rate_limited: {
    title: "Too many sign-in attempts",
    description: "Please wait a few minutes, then try again.",
  },
  reauth_subject_mismatch: {
    title: "You are still signed in",
    description:
      "That sign-in used a different account. Your original session was restored. Continue below or try again.",
  },
};

const RESTORED_COPY = {
  title: "You are still signed in",
  description:
    "Step-up sign-in did not complete, but your session is unchanged. Continue below or try again.",
};

export function HostedLoginErrorPanel({
  errorCode,
  next,
  restored,
  retryIntent,
  signInKept,
}: {
  errorCode: string;
  next?: string | null;
  restored?: boolean;
  retryIntent?: string | null;
  /** The error landing left a sign-in under way; the way back must keep the session cookie fast path off. */
  signInKept?: boolean;
}) {
  const copy =
    restored === true
      ? RESTORED_COPY
      : (ERROR_COPY[errorCode] ?? {
          title: "Sign-in failed",
          description: "Something went wrong while signing you in. Please try again.",
        });
  const safeNext = next && isSafeNextPath(next) ? next : null;
  const continueHref = safeNext ?? "/home";
  const retryParams = new URLSearchParams();
  if (safeNext) retryParams.set("next", safeNext);
  const reauth = retryIntent === "reauth" || errorCode === "reauth_subject_mismatch";
  if (reauth) retryParams.set("intent", "reauth");
  const retryQuery = retryParams.toString();
  const retryHref = retryQuery ? `/api/auth/login?${retryQuery}` : "/api/auth/login";
  const backParams = new URLSearchParams();
  if (safeNext) backParams.set("next", safeNext);
  if (signInKept) backParams.set(SIGN_IN_KEPT_PARAM.name, SIGN_IN_KEPT_PARAM.value);
  const backQuery = backParams.toString();
  const backHref = backQuery ? `/login?${backQuery}` : "/login";

  return (
    <main id="main-content">
      <AuthLayout chrome="task" title={copy.title} description={copy.description}>
        <div className="flex flex-col gap-4">
          {restored || errorCode === "reauth_subject_mismatch" ? (
            <Link
              href={continueHref}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Continue
            </Link>
          ) : null}
          <Link
            href={retryHref}
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            {reauth ? "Try step-up again" : "Try again"}
          </Link>
          <Link href={backHref} className="text-center text-sm text-muted-foreground underline">
            Back to sign-in
          </Link>
        </div>
      </AuthLayout>
    </main>
  );
}
