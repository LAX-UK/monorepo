import { formatStaffDateTime, formatStaffMoney } from "@auction/staff-ui";

export function formatAdminDetailGbpPence(pence: number): string {
  return formatStaffMoney(pence);
}

/** The one staff date style, always London time, so server and browser render the same text. */
export function formatAdminDetailDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatStaffDateTime(date);
}
