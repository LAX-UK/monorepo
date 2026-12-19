"use client";

import { CARD, CARD_PADDING, CARD_TITLE } from "@/components/account-ui";
import { createPayoutSessionAction } from "@/server/application/selling-actions.server";
import type { PayoutAccountVm } from "@/server/domain/selling/selling-payouts.vm";
import {
  ACCOUNT_CTA_ON_DARK,
  BRAND_COLORS,
  PRODUCT_ACCENTS,
  PRODUCT_ACCENTS_ON_DARK,
} from "@auction/branding/brand-identity";
import { STRIPE_COLOUR_FALLBACKS, stripeVariables } from "@auction/branding/stripe-appearance";
import { cn } from "@auction/ui";
import { Button, Notice } from "@auction/ui/lax";
import { readLaxColour } from "@auction/ui/lax/read-colour";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { readCssColor } from "@auction/ui/lib/read-css-color";
import { type StripeConnectInstance, loadConnectAndInitialize } from "@stripe/connect-js/pure";
import {
  ConnectAccountManagement,
  ConnectAccountOnboarding,
  ConnectComponentsProvider,
} from "@stripe/react-connect-js";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

/**
 * The bank account lax pays sales into, as a status card. The button opens Stripe's own setup
 * or management forms inside the card; Stripe holds the bank details, never lax account.
 */
export function PayoutAccountCard({ account }: { account: PayoutAccountVm }) {
  const router = useRouter();
  const [instance, setInstance] = useState<StripeConnectInstance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const action = account.action;
  const publishableKey = account.publishableKey;

  const open = useCallback(() => {
    if (!publishableKey || !action) return;
    setError(null);
    const scheme = document.documentElement.classList.contains("dark") ? "dark" : "light";
    const dark = scheme === "dark";
    const accent =
      (dark ? PRODUCT_ACCENTS_ON_DARK.account : PRODUCT_ACCENTS.account) ?? BRAND_COLORS.obsidian;
    const ctaBg = dark ? ACCOUNT_CTA_ON_DARK : accent;
    const ctaOn = dark ? BRAND_COLORS.obsidian : STRIPE_COLOUR_FALLBACKS.light.surface;
    try {
      setInstance(
        loadConnectAndInitialize({
          publishableKey,
          fetchClientSecret: async () => {
            const result = await createPayoutSessionAction(action.surface);
            if (result.ok) return result.clientSecret;
            const message =
              result.reason === "sign_in_required"
                ? "Your sign-in has ended. Sign in again to continue."
                : "We couldn't open payout setup just now. Please try again in a moment.";
            setError(message);
            setInstance(null);
            throw new Error(message);
          },
          appearance: {
            overlays: "dialog",
            variables: {
              ...stripeVariables(scheme, readLaxColour),
              // One accent per product: teal is lax account, so the Stripe primary is the product
              // accent, not the kit's ink. The background follows the card in both schemes.
              colorPrimary: readCssColor("--color-product-accent", accent),
              // Stripe's primary buttons match ours: the calmer teal in dark mode, white or
              // obsidian text on it, read from the same tokens as the kit's own button.
              buttonPrimaryColorBackground: readCssColor("--color-cta-bg", ctaBg),
              buttonPrimaryColorBorder: readCssColor("--color-cta-bg", ctaBg),
              buttonPrimaryColorText: readCssColor("--color-cta-on", ctaOn),
              colorBackground: readCssColor(
                "--color-surface",
                STRIPE_COLOUR_FALLBACKS[scheme].surface,
              ),
              fontFamily: "var(--font-body, system-ui, sans-serif)",
            },
          },
        }),
      );
    } catch {
      setError("We couldn't load Stripe just now. Please try again in a moment.");
    }
  }, [action, publishableKey]);

  const close = useCallback(() => {
    setInstance(null);
    router.refresh();
  }, [router]);

  return (
    <section
      aria-labelledby="payout-account-heading"
      className={cn(CARD, CARD_PADDING, "flex flex-col gap-4")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="payout-account-heading" className={CARD_TITLE}>
          {account.title}
        </h2>
        <StatusBadge tone={account.tone}>{account.statusLabel}</StatusBadge>
      </div>
      <p className="max-w-prose text-sm leading-6 text-on-surface-variant">{account.description}</p>
      {instance ? (
        <div className="min-h-[420px]">
          <ConnectComponentsProvider connectInstance={instance}>
            {action?.surface === "management" ? (
              <ConnectAccountManagement />
            ) : (
              <ConnectAccountOnboarding
                onExit={close}
                collectionOptions={{ fields: "eventually_due", futureRequirements: "include" }}
              />
            )}
          </ConnectComponentsProvider>
        </div>
      ) : action ? (
        <Button
          type="button"
          variant={account.stage === "ready" ? "secondary" : "primary"}
          className="self-start"
          onClick={open}
        >
          {action.label}
        </Button>
      ) : null}
      {error ? <Notice tone="danger" alert title={error} /> : null}
    </section>
  );
}
