type StoppableWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [key: `ga-disable-${string}`]: boolean | undefined;
};

const GA_COOKIE = /^(_ga(_.+)?|_gid|_gat(_.+)?)$/;

/** Meta (`_fbp`, `_fbc`) and Google Ads (`_gcl_au`, `_gcl_aw`, ...) advertising cookies. */
const MARKETING_COOKIE = /^(_fbp|_fbc|_gcl_.+)$/;

/** GA measurement ids the site may send to: the GA4 stream and the GTM container itself. */
function gaIds(): string[] {
  return [process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID, process.env.NEXT_PUBLIC_GTM_ID]
    .map((id) => id?.trim())
    .filter((id): id is string => Boolean(id));
}

/** Domains a GA cookie may have been set on: the host and each parent up to the registrable one. */
function cookieDomains(hostname: string): string[] {
  const parts = hostname.replace(/^www\./, "").split(".");
  const domains = [""];
  for (let i = 0; i <= parts.length - 2; i++) domains.push(`; domain=.${parts.slice(i).join(".")}`);
  domains.push(`; domain=${hostname}`);
  const configured = process.env.NEXT_PUBLIC_COOKIE_DOMAIN?.trim();
  if (configured) domains.push(`; domain=${configured}`);
  return domains;
}

function clearCookiesMatching(pattern: RegExp): void {
  const domains = cookieDomains(window.location.hostname);
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (!name || !pattern.test(name)) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
    }
  }
}

export function clearGaCookies(): void {
  clearCookiesMatching(GA_COOKIE);
}

export function clearMarketingCookies(): void {
  clearCookiesMatching(MARKETING_COOKIE);
}

/**
 * Withdraw a consent choice on a page where GTM already ran, as the art site does: disable
 * GA for the stream ids, tell Consent Mode it is denied, clear the cookies of what was withdrawn
 * (GA cookies for analytics; `_fbp`, `_fbc` and `_gcl_*` for marketing) and stop every
 * later dataLayer push. The first push is the `denied` consent update; once it is queued the
 * array no longer accepts anything, and `gtag` does nothing, so the GTM provider's later
 * `track` and `updateConsent` calls reach nothing.
 *
 * Loaded with a dynamic import only when a visitor withdraws, so no page carries it.
 */
export function stopAnalytics(
  sendDeniedUpdate: () => void,
  withdrawn: { analytics: boolean; marketing: boolean } = { analytics: true, marketing: false },
): void {
  const w = window as unknown as StoppableWindow;
  for (const id of gaIds()) w[`ga-disable-${id}`] = true;
  sendDeniedUpdate();
  if (withdrawn.analytics) clearGaCookies();
  if (withdrawn.marketing) clearMarketingCookies();
  const dataLayer = Array.isArray(w.dataLayer) ? w.dataLayer : [];
  dataLayer.push = () => 0;
  w.dataLayer = dataLayer;
  w.gtag = () => undefined;
}
