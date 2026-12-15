import { StaffKitSheet } from "@auction/staff-ui/kit";

export const metadata = { title: "Staff kit" };

/**
 * The reference sheet of the staff kit: every staff component in each state. It sits under the
 * staff layout, so it needs the same sign-in as every other staff page.
 *
 * The file is `page.kit.tsx`, so this is a route only in `next dev` and in builds with
 * `LAX_STAFF_KIT_PAGES=1` (the test image); deploy and CI size builds contain no kit page.
 */
export default function StaffKitPage() {
  return <StaffKitSheet />;
}
