import { AccountPageHeader } from "@/components/account-ui";
import { AlertPreferences } from "@/components/alert-preferences.client";
import { type ProductHrefs, withProductNames } from "@/components/product-name";
import { ALERTS_FOOTER, type AlertsPageVm } from "@/server/domain/account-alerts.vm";
import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import { legalOperatorSentence } from "@auction/branding";
import { Notice, TextLink } from "@auction/ui/lax";

/** The Email alerts page below the shell: header, the verify notice when needed, then the switches. */
export function AlertsContent({
  page,
  productHrefs,
}: {
  page: AlertsPageVm;
  /** Where each offered product lives, so the lead can link the first mention of each. */
  productHrefs: ProductHrefs;
}) {
  return (
    <>
      <AccountPageHeader
        title="Email alerts"
        description={page.description}
        productHrefs={productHrefs}
      />
      {page.notice ? (
        <Notice
          tone="warning"
          titleAs="h2"
          title={page.notice.title}
          actions={
            <TextLink href={page.notice.link.href} className="inline-flex min-h-11 items-center">
              {page.notice.link.label}
            </TextLink>
          }
        >
          {page.notice.body}
        </Notice>
      ) : null}
      <AlertPreferences
        sections={page.sections}
        disabled={page.notice !== null}
        returnTo={ACCOUNT_ROUTES.alerts}
      />
      <p className="text-xs text-on-surface-variant">
        {withProductNames(`${ALERTS_FOOTER} ${legalOperatorSentence("account")}`)}
      </p>
    </>
  );
}
