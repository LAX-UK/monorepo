import { EnquiryView } from "@/components/admin/enquiries/enquiry-view";
import { departmentLabel } from "@/lib/admin/enquiries/department-label";
import { enquiryHref } from "@/lib/admin/enquiries/enquiries-search";
import { enquiryAbilities } from "@/lib/admin/enquiries/enquiry-access";
import { firstNameOf } from "@/lib/admin/enquiries/enquiry-reply-preview";
import { loadAdminEnquiryPage } from "@/lib/admin/enquiries/load-enquiry-page";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import {
  ENQUIRIES_ACCESS,
  PRIVATE_SALE_DEALS_MANAGE_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import {
  type UserRole,
  laxStaffRoleOption,
  primaryStaffRole,
  userHasAccessTo,
} from "@auction/types";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

type Props = { params: Promise<{ reference: string }> };

export const metadata: Metadata = metadataForPrivate(
  "Enquiry",
  "One enquiry: what the client wrote, who has it, its notes and its history.",
);

/**
 * How the server will sign this person's replies: their first name, and the label of their first
 * Bid role. The preview shows the same words the email will carry.
 */
function replySignatureOf(
  name: string | null | undefined,
  staffRoles: Parameters<typeof primaryStaffRole>[0] | undefined,
): { name: string; team: string } {
  const role = primaryStaffRole(staffRoles ?? []);
  return {
    name: firstNameOf(name) ?? "The team",
    team: (role ? laxStaffRoleOption("bid", role)?.label : null) ?? "Client services",
  };
}

export default async function AdminEnquiryPage({ params }: Props) {
  const { reference } = await params;
  const ref = decodeURIComponent(reference);
  const user = await requireAdminCapability(ENQUIRIES_ACCESS, `/admin/enquiries/${reference}`);
  const page = await loadAdminEnquiryPage(ref);
  if (page.kind === "not_found") notFound();
  if (page.kind !== "ready") {
    throw new Error(
      page.kind === "forbidden" ? "forbidden" : "Enquiry unavailable. Try again in a moment.",
    );
  }
  // Links from the work inbox carry the id; the address people share is the reference.
  if (page.enquiry.reference !== ref) redirect(enquiryHref(page.enquiry.reference));
  const signature = replySignatureOf(user.name, user.staffRoles);
  const abilities = enquiryAbilities({ role: user.role as UserRole, staffRoles: user.staffRoles });
  return (
    <EnquiryView
      enquiry={page.enquiry}
      assignees={page.assignees}
      history={page.history}
      viewerId={user.id}
      departmentName={
        page.enquiry.departmentSlug ? departmentLabel(page.enquiry.departmentSlug) : null
      }
      canWork={abilities.canWork}
      canConvert={userHasAccessTo(
        user.role as UserRole,
        user.staffRoles,
        PRIVATE_SALE_DEALS_MANAGE_ACCESS,
      )}
      now={new Date().toISOString()}
      replySignature={signature}
    />
  );
}
