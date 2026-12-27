import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import type { ReactNode } from "react";

export type AccountAreaProps = {
  /** The account sub-navigation, for products with more than one account page. */
  subNav?: ReactNode;
  /** Notices about the account as a whole (an ended view-as session, a failed load). */
  banner?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * Where signed-in account pages sit on a product's public site: under the public header, after
 * the optional account sub-navigation, in the site's page column. It owns the main landmark.
 */
export function AccountArea({ subNav, banner, children, className }: AccountAreaProps) {
  return (
    <>
      {subNav}
      <main
        id={MAIN_ID}
        tabIndex={-1}
        className={cn(MARKETING_PAGE_SHELL, "pt-6 pb-16 md:pt-10 md:pb-22", className)}
      >
        {/* A banner may render nothing until it has something to say: the gap goes with it. */}
        {banner ? <div className="mb-6 flex flex-col gap-3 empty:hidden">{banner}</div> : null}
        {children}
      </main>
    </>
  );
}
