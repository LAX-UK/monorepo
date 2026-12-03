import { AccountPageHeader } from "@/components/account-ui";
import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import { SELLING_TOOL_AUDIENCE, type SellingTool } from "@/server/domain/selling/selling-access";
import { SELLING_TOOL_LABELS } from "@/server/domain/selling/selling-routes";
import { AccessDeniedState } from "@auction/ui/components/access-denied-state";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { AccountShell } from "../account-shell";
import {
  APPLICATION_PAGE_DESCRIPTION,
  APPLICATION_PAGE_TITLE,
  SellingApplication,
} from "./selling-application";

/**
 * A Selling page the person holds no role for: it names the page, says who it is for and offers
 * the way back to Home, instead of sending them there with no word (CSW-56).
 *
 * The application page is the exception. Having no application is not a refusal, so it shows the
 * page's own "No application yet" state, with the way to apply on lax.art when it is configured.
 */
export function SellingNoAccessState({
  tool,
  applyHref = null,
}: {
  tool: SellingTool;
  /** lax.art's apply form, for the application page; null when lax.art is not configured. */
  applyHref?: string | null;
}) {
  if (tool === "application") {
    return (
      <>
        <AccountPageHeader
          title={APPLICATION_PAGE_TITLE}
          description={APPLICATION_PAGE_DESCRIPTION}
        />
        <SellingApplication view={{ kind: "none", applyHref }} />
      </>
    );
  }
  return (
    <AccessDeniedState
      page={SELLING_TOOL_LABELS[tool]}
      reason={SELLING_TOOL_AUDIENCE[tool]}
      actions={
        <ButtonLink href={ACCOUNT_ROUTES.overview} variant="primary">
          Back to Home
        </ButtonLink>
      }
    />
  );
}

/** The no-access state in the Account shell, in place of the Selling page. */
export function SellingNoAccess({
  tool,
  applyHref = null,
}: {
  tool: SellingTool;
  applyHref?: string | null;
}) {
  return (
    <AccountShell width={tool === "application" ? "wide" : "narrow"}>
      <SellingNoAccessState tool={tool} applyHref={applyHref} />
    </AccountShell>
  );
}
