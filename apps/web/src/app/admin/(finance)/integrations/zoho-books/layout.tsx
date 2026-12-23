import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { BOOKS_CONNECTION_MANAGE_ACCESS } from "@/lib/navigation/staff-nav-access";
import type { ReactNode } from "react";

/** Connecting Books for either company is its own capability, not part of the Accounting view. */
export default async function AdminZohoBooksLayout({ children }: { children: ReactNode }) {
  await requireAdminCapability(BOOKS_CONNECTION_MANAGE_ACCESS, "/admin/integrations/zoho-books");
  return children;
}
