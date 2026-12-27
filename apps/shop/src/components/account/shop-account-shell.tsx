import { ShopAuthLink } from "@/components/shop-auth-link";
import { type ShopBreadcrumbItem, ShopPageHeader } from "@/components/shop-page-header";
import { isShopAuthHref } from "@/lib/is-shop-auth-href";
import { laxAccountUrl } from "@/lib/lax-account-url";
import { MARKETING_CATALOG_PT, MARKETING_PAGE_SHELL } from "@auction/branding";
import { MarketingArrowUpRightIcon } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice, type NoticeTone } from "@auction/ui/lax/notice";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import Link from "next/link";
import type { ReactNode } from "react";

export type ShopAccountNoticeVariant = "default" | "destructive" | "warning";

export type ShopAccountShellProps = {
  title: string;
  breadcrumbs?: readonly ShopBreadcrumbItem[];
  children: ReactNode;
  /** Hidden on pages that are not about the signed-in person, such as the disabled notice. */
  showAccountSettings?: boolean;
  notice?: {
    variant: ShopAccountNoticeVariant;
    title: string;
    description: ReactNode;
  };
};

const noticeTone: Record<ShopAccountNoticeVariant, NoticeTone> = {
  default: "info",
  destructive: "danger",
  warning: "warning",
};

/** Full-width account page: breadcrumbs and title, then the hand-off to lax account settings. */
export function ShopAccountShell({
  title,
  breadcrumbs,
  children,
  showAccountSettings = true,
  notice,
}: ShopAccountShellProps) {
  const trail = breadcrumbs ?? [{ label: "Shop", href: "/" }, { label: title }];

  return (
    <main
      id={MAIN_ID}
      tabIndex={-1}
      className={cn(MARKETING_CATALOG_PT, "bg-page-bg pb-[var(--page-bottom-padding,3rem)]")}
    >
      <div className={cn(MARKETING_PAGE_SHELL, "shop-page py-8 lg:py-12")}>
        <div className="shop-account">
          <div className="shop-account__header">
            <ShopPageHeader title={title} breadcrumbs={trail} />
            {showAccountSettings ? (
              <ButtonLink
                href={laxAccountUrl()}
                variant="secondary"
                className="shop-account__settings"
              >
                lax account settings
                <MarketingArrowUpRightIcon aria-hidden />
              </ButtonLink>
            ) : null}
          </div>
          {notice ? (
            <Notice
              tone={noticeTone[notice.variant]}
              alert={notice.variant === "destructive"}
              title={notice.title}
            >
              <div className="text-on-surface-variant">{notice.description}</div>
            </Notice>
          ) : null}
          <div className="shop-account__body">{children}</div>
        </div>
      </div>
    </main>
  );
}

export type ShopAccountLinkButtonProps = {
  href: string;
  label: string;
  /** `primary` (the default) is the same flat CTA as basket "Checkout" (CSW-24). */
  variant?: "primary" | "secondary";
};

export function ShopAccountLinkButton({
  href,
  label,
  variant = "primary",
}: ShopAccountLinkButtonProps) {
  const className = "w-full sm:w-auto";
  return isShopAuthHref(href) ? (
    <ButtonLink Link={ShopAuthLink} href={href} variant={variant} size="lg" className={className}>
      {label}
    </ButtonLink>
  ) : (
    <ButtonLink Link={Link} href={href} variant={variant} size="lg" className={className}>
      {label}
    </ButtonLink>
  );
}

export function ShopAccountBodyText({ children }: { children: ReactNode }) {
  return <p className="text-sm text-on-surface-variant">{children}</p>;
}
