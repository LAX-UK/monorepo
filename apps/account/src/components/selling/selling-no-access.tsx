import { Button } from "@/components/account-button";
import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import { SELLING_TOOL_AUDIENCE, type SellingTool } from "@/server/domain/selling/selling-access";
import { SELLING_TOOL_LABELS } from "@/server/domain/selling/selling-routes";
import { AccessDeniedState } from "@auction/ui/components/access-denied-state";
import { AccountShell } from "../account-shell";

/**
 * A Selling page the person holds no role for: it names the page, says who it is for and offers
 * the way back to Home, instead of sending them there with no word (CSW-56).
 */
export function SellingNoAccessState({ tool }: { tool: SellingTool }) {
  return (
    <AccessDeniedState
      page={SELLING_TOOL_LABELS[tool]}
      reason={SELLING_TOOL_AUDIENCE[tool]}
      actions={
        <Button asChild variant="cta">
          <a href={ACCOUNT_ROUTES.overview}>Back to Home</a>
        </Button>
      }
    />
  );
}

/** The no-access state in the Account shell, in place of the Selling page. */
export function SellingNoAccess({ tool }: { tool: SellingTool }) {
  return (
    <AccountShell>
      <SellingNoAccessState tool={tool} />
    </AccountShell>
  );
}
