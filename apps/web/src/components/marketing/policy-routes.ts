import { BID_DOCUMENT_NAMES } from "@/lib/legal/bid-document-names";
import { FOOTER_LEGAL } from "@auction/marketing-ui/footer-legal-column";

export type PolicyRoute = {
  href: string;
  /** Tab label in the policy hub top nav. */
  label: string;
  /** Verbose label in the policy hub sidebar. */
  sidebarLabel: string;
  /** Verbose label used in the footer + /legal index (defaults to `label`). */
  footerLabel?: string;
  /** Part of the legal policy cluster (/legal index). */
  legal?: boolean;
};

/** Canonical manifest for every policy-hub surface. The hub nav and the /legal
 * index are derived from this list so the order and labels stay in lock-step. */
export const policyRoutes: readonly PolicyRoute[] = [
  { href: "/about", label: "About", sidebarLabel: "About" },
  { href: "/legal", label: "Legal", sidebarLabel: "Legal hub", footerLabel: FOOTER_LEGAL.index },
  { href: "/buy", label: "Buy", sidebarLabel: "Buying at lax bid" },
  { href: "/sell", label: "Sell", sidebarLabel: "Selling with lax bid" },
  { href: "/contact", label: "Contact", sidebarLabel: "Contact" },
  { href: "/press", label: "Press", sidebarLabel: "Press & media" },
  { href: "/faq", label: "FAQ", sidebarLabel: "FAQ" },
  {
    href: "/terms",
    label: "Terms",
    sidebarLabel: BID_DOCUMENT_NAMES.terms,
    footerLabel: BID_DOCUMENT_NAMES.terms,
    legal: true,
  },
  {
    href: "/privacy",
    label: "Privacy",
    sidebarLabel: BID_DOCUMENT_NAMES.privacy,
    footerLabel: BID_DOCUMENT_NAMES.privacy,
    legal: true,
  },
  {
    href: "/cookies",
    label: "Cookies",
    sidebarLabel: BID_DOCUMENT_NAMES.cookies,
    footerLabel: BID_DOCUMENT_NAMES.cookies,
    legal: true,
  },
  {
    href: "/shipping",
    label: "Shipping",
    sidebarLabel: "Shipping & logistics",
    footerLabel: "Shipping & logistics",
    legal: true,
  },
] as const;

export type PolicyRouteHref = (typeof policyRoutes)[number]["href"];

/** Legal policy documents, in canonical order (terms → privacy → cookies → shipping). */
export const legalPolicyRoutes: readonly PolicyRoute[] = policyRoutes.filter(
  (route) => route.legal,
);

/** Resolve the display label used in the footer / legal index. */
export function policyRouteLabel(route: PolicyRoute): string {
  return route.footerLabel ?? route.label;
}
