import { AccountShell } from "@/components/account-shell";
import { AccountPageHeader, SettingsGroup } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import { loadAccountSession } from "@/server/application/load-account-session";
import { getLaxAccountContainer } from "@/server/container";
import { buildAccountLinks } from "@/server/domain/account-links";
import { buildOfferedProductHrefs } from "@/server/domain/account-products.vm";
import { ACCOUNT_ROUTES, buildHelpGroups } from "@/server/domain/account-settings.vm";
import { productPageTitle } from "@auction/branding";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: productPageTitle("account", "Help") };

export default async function HelpPage() {
  const session = await loadAccountSession();
  if (session.status === "unavailable")
    return <AccountUnavailable retryHref={ACCOUNT_ROUTES.help} />;
  if (session.status !== "ok") redirect(`/api/auth/login?returnTo=${ACCOUNT_ROUTES.help}`);
  const { config, offered } = getLaxAccountContainer();
  const groups = buildHelpGroups(buildAccountLinks(config));
  if (groups.length === 0) notFound();
  const productHrefs = buildOfferedProductHrefs(config, offered.products);

  return (
    <AccountShell>
      <AccountPageHeader
        title="Help"
        description="Find answers in the help centre, or get in touch with us."
        productHrefs={productHrefs}
      />
      {groups.map((group) => (
        <SettingsGroup key={group.id} group={group} productHrefs={productHrefs} />
      ))}
    </AccountShell>
  );
}
