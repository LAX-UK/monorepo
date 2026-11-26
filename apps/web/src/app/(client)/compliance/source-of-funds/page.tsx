import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { DashboardPageHeader } from "@/components/dashboard/primitives/dashboard-page-header";
import { getWriteContainer } from "@/lib/data/write-container.server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SofComplianceClient } from "./sof-compliance-client";

export const metadata: Metadata = { title: "Source of funds" };

export default async function SourceOfFundsCompliancePage() {
  const view = await getWriteContainer().buyerSof.getView();
  if (!view) {
    redirect("/purchases");
  }

  return (
    <DashboardPage>
      <DashboardPageHeader
        title="Source of funds verification"
        description="Securely upload documents requested by our compliance team. Do not send sensitive files by email."
      />
      <SofComplianceClient initial={view} />
    </DashboardPage>
  );
}
