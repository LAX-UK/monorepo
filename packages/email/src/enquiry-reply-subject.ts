/**
 * The subject of every staff reply on a thread. It matches the acknowledgement's thread so mail
 * clients group them, and the API stores the same text on the thread row.
 */
export function enquiryReplySubject(reference: string): string {
  return `Re: Your enquiry (${reference})`;
}
