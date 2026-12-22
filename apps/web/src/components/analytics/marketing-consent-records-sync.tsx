"use client";

import { marketingGranted } from "@/lib/analytics/consent/categories";
import { useConsent } from "@/lib/analytics/consent/context";
import {
  MarketingConsentRecordsError,
  deleteMarketingConsentRecords,
} from "@/lib/data/http/marketing-consent-records.client";
import { useEffect, useRef } from "react";

const MARKER_KEY_PREFIX = "lax_consent_revoked_for:";

/** The choice time the last revoke call was made for, per account (memory if storage is blocked). */
const memoryMarkers = new Map<string, string>();

function readMarker(userId: string): string | null {
  try {
    return window.localStorage.getItem(MARKER_KEY_PREFIX + userId);
  } catch {
    return memoryMarkers.get(userId) ?? null;
  }
}

function writeMarker(userId: string, value: string): void {
  try {
    window.localStorage.setItem(MARKER_KEY_PREFIX + userId, value);
  } catch {
    // Storage is blocked: the in-memory marker still limits this page load to one call.
    memoryMarkers.set(userId, value);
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
 * per account per browser; no call on other requests, and none for someone who never made a choice.
 */
export function MarketingConsentRecordsSync({ userId }: { userId: string }) {
  const { snapshot } = useConsent();
  const inFlight = useRef(false);

  useEffect(() => {
    if (!snapshot || marketingGranted(snapshot) || inFlight.current) return;
    if (!isNewerThan(snapshot.ts, readMarker(userId))) return;

    inFlight.current = true;
    deleteMarketingConsentRecords(snapshot.ts)
      .then(() => writeMarker(userId, snapshot.ts))
      .catch((error: unknown) => {
        // A 401 means the session is gone: retrying on every page load would only repeat it.
        if (error instanceof MarketingConsentRecordsError && error.status === 401) {
          writeMarker(userId, snapshot.ts);
        }
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [userId, snapshot]);

  return null;
}
