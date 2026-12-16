"use client";

import { FormBanner } from "@/components/auth/primitives/form-error";
import { RHFPasswordField } from "@/components/auth/primitives/password-field";
import { AuthSubmitButton } from "@/components/auth/primitives/submit-button";
import { useActivateSetPasswordController } from "@/lib/auth/hooks/use-activate-set-password-controller";
import { Button } from "@auction/ui/lax/button";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

type ActivateSetPasswordFormProps = {
  /** Server already confirmed the user has no password, so skip the client loading gate. */
  serverConfirmedNoPassword?: boolean;
};

export function ActivateSetPasswordForm({
  serverConfirmedNoPassword = false,
}: ActivateSetPasswordFormProps = {}) {
  const { form, onSubmit, onSkip, loading, bannerError, userEmail, initializing } =
    useActivateSetPasswordController({ serverConfirmedNoPassword });

  if (initializing) {
    return (
      <PageSkeleton label="Loading…" className="w-full">
        <div className="flex flex-col gap-8">
          <Skeleton className="h-lax-control-md w-full" />
          <Skeleton className="h-lax-control-md w-full" />
        </div>
      </PageSkeleton>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-10" noValidate>
      {userEmail ? (
        <output
          className="block font-footer-links text-sm leading-relaxed text-on-surface"
          aria-live="polite"
        >
          Signed in as <span className="font-medium">{userEmail}</span>. Set a password so you can
          sign in faster next time, or skip for now.
        </output>
      ) : null}
      <FormBanner message={bannerError} />
      <div className="flex flex-col gap-8">
        <RHFPasswordField
          control={form.control}
          name="newPassword"
          label="Password"
          autoComplete="new-password"
        />
        <RHFPasswordField
          control={form.control}
          name="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
        />
      </div>
      <div className="flex flex-col gap-4">
        <AuthSubmitButton loading={loading} loadingLabel="Saving…">
          Save password
        </AuthSubmitButton>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => void onSkip()}
          disabled={loading}
        >
          Skip for now
        </Button>
      </div>
    </form>
  );
}
