import { MarketingFooterSocials } from "@auction/marketing-ui/marketing-footer-socials";

const socialClass = "h-6 w-6 text-lax-fg transition-opacity hover:opacity-70 dark:text-on-surface";

export function FooterSocials() {
  return <MarketingFooterSocials product="bid" linkClassName={socialClass} />;
}
