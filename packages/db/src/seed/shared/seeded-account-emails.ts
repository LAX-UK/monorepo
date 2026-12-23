import { CHECK_PEOPLE } from "../check/check-accounts.js";
import { DEMO_PEOPLE } from "../demo/demo-topup-ids.js";
import { LEGACY_DEMO_EMAILS } from "../dev/legacy-demo-emails.js";

/**
 * Every sign-in the seeds create, drawn from the seed definitions themselves: the legacy demo
 * seed, the demo top-up and demo-full people (staff included) and the check accounts. Anything
 * that has to find "the seeded accounts" (such as the password reset) uses this one list.
 */
export function seededAccountEmails(): string[] {
  const emails = [
    ...Object.values(LEGACY_DEMO_EMAILS),
    ...Object.values(DEMO_PEOPLE).map((person) => person.email),
    ...Object.values(CHECK_PEOPLE).map((person) => person.email),
  ];
  return [...new Set(emails.map((email) => email.toLowerCase()))].sort();
}
