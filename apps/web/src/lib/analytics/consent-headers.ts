import { readCookie } from "@auction/ui/lib/read-cookie";
import { marketingGranted } from "./consent/categories";
import { CONSENT_COOKIE_NAME, type ConsentSnapshot, parseConsentCookie } from "./consent/cookie";
import { metaConsentHeaders } from "./meta-consent-headers";

/** Read the full lax_consent snapshot from document.cookie (browser only). */
function readConsentSnapshotFromDocument(): ConsentSnapshot | null {
  if (typeof document === "undefined") return null;
  const raw = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${CONSENT_COOKIE_NAME}=`))
    ?.split("=")
    .slice(1)
    .join("=");
  if (!raw) return null;
  return parseConsentCookie(decodeURIComponent(raw));
}

/** Read lax_consent from document.cookie (browser only). */
export function readConsentFromDocument(): {
  marketing: boolean;
  analytics: boolean;
} | null {
  const snapshot = readConsentSnapshotFromDocument();
  if (!snapshot) return null;
  return { marketing: snapshot.marketing, analytics: snapshot.analytics };
}

export function marketingConsentHeaderValues(): Record<string, string> {
  const snapshot = readConsentSnapshotFromDocument();
  if (!snapshot) return {};
  const cookies = typeof document === "undefined" ? "" : document.cookie;
  return {
    "x-lax-consent-marketing": marketingGranted(snapshot) ? "1" : "0",
    "x-lax-consent-analytics": snapshot.analytics ? "1" : "0",
    ...metaConsentHeaders(snapshot, {
      fbp: readCookie(cookies, "_fbp"),
      fbc: readCookie(cookies, "_fbc"),
    }),
  };
}
