"use client";

import type {
  SignInMethodFlashTone,
  SignInMethodFlashVm,
} from "@/server/domain/account-sign-in-methods.vm";
import { ButtonLink, Notice, type NoticeTone } from "@auction/ui/lax";
import { useEffect, useRef } from "react";

const TONE = {
  success: "success",
  neutral: "info",
  warning: "warning",
  error: "danger",
} as const satisfies Record<SignInMethodFlashTone, NoticeTone>;

type SignInMethodFlashProps = {
  flash: SignInMethodFlashVm;
  /** The Security page's own address, which the notice puts back in the address bar. */
  pagePath: string;
  /** A fresh sign-in that comes back to this page, for the outcome that asks for one. */
  reauthHref: string;
};

/**
 * What happened when the issuer sent the person back from Google or Apple. The notice is drawn on
 * the server from the fixed word in the address; once it is on screen it takes focus, so a screen
 * reader reads it, and the word is taken out of the address so a refresh or a shared link does not
 * show it again. Nothing from the address is ever shown.
 */
export function SignInMethodFlash({ flash, pagePath, reauthHref }: SignInMethodFlashProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-sign-in-method-flash]")?.focus();
    // replaceState, not a navigation: the page is already showing the notice and needs no reload.
    window.history.replaceState(window.history.state, "", pagePath);
  }, [pagePath]);

  const calm = flash.tone === "success" || flash.tone === "neutral";
  return (
    <div ref={ref} className="contents">
      <Notice
        // Focus is moved here so a screen reader reads the notice; it is not a control, so it draws no ring.
        tabIndex={-1}
        data-sign-in-method-flash={flash.tone}
        className="outline-none"
        tone={TONE[flash.tone]}
        titleAs="h3"
        title={flash.title}
        alert={!calm}
        actions={
          flash.reauth ? (
            <ButtonLink href={reauthHref} variant="primary">
              Sign in again
            </ButtonLink>
          ) : undefined
        }
      >
        {flash.body}
      </Notice>
    </div>
  );
}
