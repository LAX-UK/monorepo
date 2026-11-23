"use client";

import { bidFooterAccountLinks } from "@/components/layout/footer-account-links";
import { FooterLink } from "@/components/layout/footer-link";
import { useAppSession } from "@/lib/auth/use-app-session";
import { MARKETING_FOOTER_LIST_CLASS } from "@auction/marketing-ui/marketing-footer-link";

/**
 * The footer's Account list. It follows the session, which can change without the page reloading
 * (signing in or out in another tab), so it is the one part of the footer drawn in the browser.
 */
export function FooterAccountList() {
  const { user } = useAppSession();
  return (
    <ul className={MARKETING_FOOTER_LIST_CLASS}>
      {bidFooterAccountLinks(user).map((link) => (
        <li key={link.href}>
          <FooterLink link={link} />
        </li>
      ))}
    </ul>
  );
}
