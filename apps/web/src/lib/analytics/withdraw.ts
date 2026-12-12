type StoppableWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [key: `ga-disable-${string}`]: boolean | undefined;
};

const GA_COOKIE = /^(_ga(_.+)?|_gid|_gat(_.+)?)$/;

let stopped = false;

/** True once analytics was withdrawn on this page: nothing may be pushed or sent any more. */
export function isAnalyticsStopped(): boolean {
  return stopped;
}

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

export function clearGaCookies(): void {
  const domains = cookieDomains(window.location.hostname);
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (!name || !GA_COOKIE.test(name)) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
    }
  }
}

/**
 * Withdraw analytics consent on a page where GTM already ran, as the art site does: disable
 * GA for the stream ids, tell Consent Mode it is denied, clear the GA cookies and stop every
 * later dataLayer push. The first push is the `denied` consent update; once it is queued the
 * array no longer accepts anything.
 */
export function stopAnalytics(sendDeniedUpdate: () => void): void {
  const w = window as unknown as StoppableWindow;
  for (const id of gaIds()) w[`ga-disable-${id}`] = true;
  sendDeniedUpdate();
  stopped = true;
  clearGaCookies();
  if (Array.isArray(w.dataLayer)) w.dataLayer.push = () => 0;
  w.gtag = () => undefined;
}

/** Test-only: forget a withdrawal between cases. */
export function __resetAnalyticsStoppedForTests(): void {
  stopped = false;
}
