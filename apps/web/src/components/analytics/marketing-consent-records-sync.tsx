"use client";

import { marketingGranted } from "@/lib/analytics/consent/categories";
import { useConsent } from "@/lib/analytics/consent/context";
import { deleteMarketingConsentRecords } from "@/lib/data/http/marketing-consent-records.client";
import { useEffect, useRef } from "react";

const MARKER_KEY = "lax_consent_revoked_for";

/** The choice time the last revoke call was made for, kept in this browser (memory if storage is blocked). */
let memoryMarker: string | null = null;

function readMarker(): string | null {
  try {
    return window.localStorage.getItem(MARKER_KEY);
  } catch {
    return memoryMarker;
  }
}

function writeMarker(value: string): void {
  try {
    window.localStorage.setItem(MARKER_KEY, value);
  } catch {
    // Storage is blocked: the in-memory marker still limits this page load to one call.
    memoryMarker = value;
  }
}

/** True when `choiceTs` is a later time than `markerTs`; an unreadable time never counts as later. */
function isNewerThan(choiceTs: string, markerTs: string | null): boolean {
  const choice = Date.parse(choiceTs);
  if (Number.isNaN(choice)) return false;
  if (markerTs === null) return true;
  const marker = Date.parse(markerTs);
  return Number.isNaN(marker) || choice > marker;
}

/**
 * Tells the API to stop using the carried marketing choice of a signed-in person once the cookie
 * says Marketing is off: at once when they withdraw while signed in, and on the next sign-in when
 * they withdrew while signed out (the API cannot see the cookie). One call per Marketing-off choice
 * per browser; no call on other requests, and none for someone who never made a choice.
 */
export function MarketingConsentRecordsSync({ signedIn }: { signedIn: boolean }) {
  const { snapshot } = useConsent();
  const inFlight = useRef(false);

  useEffect(() => {
    if (!signedIn || !snapshot || marketingGranted(snapshot) || inFlight.current) return;
    if (!isNewerThan(snapshot.ts, readMarker())) return;

    inFlight.current = true;
    deleteMarketingConsentRecords()
      .then(() => writeMarker(snapshot.ts))
      .catch(() => undefined)
      .finally(() => {
        inFlight.current = false;
      });
  }, [signedIn, snapshot]);

  return null;
}
