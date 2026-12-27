import { AuthLayout } from "@/components/auth/auth-layout";
import { buildHostedLoginStartHref } from "@/lib/auth/hosted-login-start-href";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { loadStaffAccessLaunchLinks } from "@/lib/invitations/staff-access-launch.server";
import { parseWelcomePlatforms } from "@/lib/invitations/welcome-platforms";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Your lax access",
  "Open the lax products you now have access to.",
);

export default async function StaffAccessWelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ platforms?: string | string[] }>;
}) {
  const { platforms } = await searchParams;
  const products = parseWelcomePlatforms(platforms);
  const query = products.length > 0 ? `?platforms=${products.join(",")}` : "";
  // Staff and clients both land here, so no shell guard (which would send staff to /admin).
  if (!(await getServerSessionUser())) {
    redirect(buildHostedLoginStartHref({ next: `/invitations/welcome${query}` }));
  }
  const links = loadStaffAccessLaunchLinks(products);

  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <AuthLayout
        chrome="task"
        title={links.length > 0 ? "You now have access" : "Invitation accepted"}
        description="Your lax account now works on these platforms. Sign-in carries over between them."
      >
        <ul className="m-0 grid list-none gap-3 p-0">
          {links.map((link) => (
            <li
              key={link.product}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-soft bg-surface-container-lowest p-4"
            >
              <div className="min-w-0">
                <p className="font-body text-sm font-semibold text-on-surface">{link.label}</p>
                <p className="font-body text-xs text-on-surface-variant">{link.description}</p>
              </div>
              {link.external ? (
                <ButtonLink
                  href={link.href}
                  variant={link.product === products[0] ? "primary" : "secondary"}
                  size="lg"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.cta}
                  <ArrowUpRight className="size-4" aria-hidden />
                </ButtonLink>
              ) : (
                <ButtonLink
                  href={link.href}
                  Link={Link}
                  variant={link.product === products[0] ? "primary" : "secondary"}
                  size="lg"
                >
                  {link.cta}
                </ButtonLink>
              )}
            </li>
          ))}
        </ul>
        {links.length === 0 ? (
          <ButtonLink href="/home" Link={Link} variant="primary" size="lg" className="mt-2 w-full">
            Continue
          </ButtonLink>
        ) : null}
      </AuthLayout>
    </main>
  );
}
