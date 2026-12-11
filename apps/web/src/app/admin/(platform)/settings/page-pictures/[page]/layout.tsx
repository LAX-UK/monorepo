import { PAGE_PICTURES_PATH, pageCoverFormPath } from "@/lib/admin/page-covers/page-cover-pages";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { PAGE_COVERS_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { isPageCoverKey } from "@auction/types";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Answers a page that has no cover picture with a real 404. The page itself streams behind its
 * loading state, by which time the status is already sent, so the check lives here. Access comes
 * first: staff without it are sent away before they learn which pages exist.
 */
export default async function PagePictureLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  await requireAdminCapability(
    PAGE_COVERS_READ_ACCESS,
    isPageCoverKey(page) ? pageCoverFormPath(page) : PAGE_PICTURES_PATH,
  );
  if (!isPageCoverKey(page)) notFound();
  return children;
}
