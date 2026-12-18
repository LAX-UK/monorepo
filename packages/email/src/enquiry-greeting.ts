/**
 * The greeting of the emails an enquirer receives. The name is what they typed on the form, so
 * only the first word is used and a blank name falls back to a plain "Hello,". Shared by the
 * acknowledgement and the staff reply so the two cannot greet the same person differently.
 */

/** The first word of a name, or null when the name is missing or blank. */
export function firstNameOf(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

/** "Dear Daniel," or "Hello Alex,"; "Hello," when there is no name to use. */
export function enquiryGreeting(
  recipientName: string | null | undefined,
  salutation: "Dear" | "Hello",
): string {
  const first = firstNameOf(recipientName);
  return first ? `${salutation} ${first},` : "Hello,";
}
