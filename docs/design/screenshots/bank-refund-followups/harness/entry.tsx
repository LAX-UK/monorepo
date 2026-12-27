import type { BankRefundActions } from "@/components/admin/finance/bank-refund-actions";
import { BankRefundsList } from "@/components/admin/finance/bank-refunds-list";
import { OWN_REQUEST, WAITING } from "@/lib/admin/finance/bank-refunds.fixtures";
import { ViewerCapabilitiesProvider } from "@/lib/auth/capabilities";
import { StaffProductProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { normalizeStaffRoles } from "@auction/types";
import { createRoot } from "react-dom/client";

const viewer = {
  role: "staff",
  staffRoles: normalizeStaffRoles(["finance"]),
  name: "Finance fixture",
} as const;

const limited: BankRefundActions = {
  approve: async () => ({ ok: false, error: "Slow down", status: 429 }),
} as unknown as BankRefundActions;

const base = {
  search: {},
  status: "requested" as const,
  refunds: [WAITING, OWN_REQUEST],
  canAct: true,
  loadError: null,
};

const scenarios: Record<string, () => JSX.Element> = {
  // The row: Approve with the quiet Withdraw under or beside it.
  row: () => <BankRefundsList {...base} />,
  // Approve was pressed and the API answered 429.
  "rate-limited": () => (
    <BankRefundsList
      {...base}
      actions={limited}
      startWithApprove={{ refund: WAITING, failure: null }}
    />
  ),
};

(window as unknown as { scenarioNames: string[] }).scenarioNames = Object.keys(scenarios);
(window as unknown as { mountScenario: (n: string) => void }).mountScenario = (name) => {
  const root = document.getElementById("root") as HTMLElement;
  createRoot(root).render(
    <StaffProductProvider product="bid">
      <StaffTooltipProvider>
        <ViewerCapabilitiesProvider user={viewer}>
          <div
            data-staff-ui=""
            data-staff-product="bid"
            className="min-h-dvh bg-staff-canvas p-4 text-staff-fg md:p-8"
          >
            {scenarios[name]?.()}
          </div>
        </ViewerCapabilitiesProvider>
      </StaffTooltipProvider>
    </StaffProductProvider>,
  );
};
