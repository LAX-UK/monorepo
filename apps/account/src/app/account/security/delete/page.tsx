import { AccountShell } from "@/components/account-shell";
import { AccountPageHeader } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import { DeleteAccountSection } from "@/components/delete-account-section";
import { DownloadBeforeDeletePrompt } from "@/components/download-before-delete-prompt";
import { loadAccountSession } from "@/server/application/load-account-session";
import { getLaxAccountContainer } from "@/server/container";
import { buildDeletionPageVm } from "@/server/domain/account-deletion.vm";
import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import { offeredProductNamesAny } from "@/server/domain/offered-products";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Delete your account · LAX Account" };

/**
 * Delete your account. Every visit asks Identity, which asks each product what the person still
 * has in flight, so the page always shows the current answer rather than a stale one.
 */
export default async function DeleteAccountPage() {
  const session = await loadAccountSession({ withLiveDeletion: true });
  if (session.status === "unavailable")
    return <AccountUnavailable retryHref={ACCOUNT_ROUTES.deleteAccount} />;
  if (session.status !== "ok") redirect(`/api/auth/login?returnTo=${ACCOUNT_ROUTES.deleteAccount}`);

  const vm = buildDeletionPageVm(
    session.liveDeletion,
    offeredProductNamesAny(getLaxAccountContainer().config),
  );

  return (
    <AccountShell showDeletionBanner={false}>
      <AccountPageHeader
        title="Delete your account"
        description="This permanently removes your LAX account and everything in it."
        backHref={ACCOUNT_ROUTES.security}
        backLabel="Security"
      />
      {vm.kind === "unavailable" ? null : <DownloadBeforeDeletePrompt />}
      <DeleteAccountSection vm={vm} pagePath={ACCOUNT_ROUTES.deleteAccount} />
    </AccountShell>
  );
}
