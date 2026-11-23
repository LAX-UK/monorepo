/**
 * One wording for "this did not load", wherever it happens: a list, a section or a whole route.
 * The label is the nav label ("Payments", "Delivery quotes"), so the title matches the menu.
 */
export function loadFailedTitle(label?: string): string {
  return label ? `${label} could not load` : "This page could not load";
}
