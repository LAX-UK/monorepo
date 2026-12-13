import { StaffKitSheet } from "./staff-kit-sheet.lazy";

export const metadata = { title: "Staff kit" };

/**
 * The reference sheet of the staff kit: every staff component in each state. It sits under the
 * staff layout, so it needs the same sign-in as every other staff page.
 */
export default function StaffKitPage() {
  return <StaffKitSheet />;
}
