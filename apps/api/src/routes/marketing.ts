import {
  MARKETING_CONSENT_ANALYTICS_HEADER,
  MARKETING_CONSENT_MARKETING_HEADER,
  META_CLICK_ID_MAX_LENGTH,
} from "@auction/http-headers";
import {
  marketingAttributionPutBodySchema,
  parseMarketingAttributionSnapshot,
} from "@auction/validators";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { ContainerMarketingRoutesSlice } from "../container.js";
import { buildEnrichedWebsiteUserEvent } from "../lib/marketing-attribution-context.js";
import { recordMarketingAttributionOperation } from "../lib/marketing-attribution-metrics.js";
import { CONSENT_TS_MAX_FUTURE_SKEW_MS } from "../lib/marketing-consent-meta-header.js";
import {
  isMarketingAttributionEnabled,
  isMarketingEventsEnabled,
} from "../lib/marketing-events-enabled.js";
import { marketingWebsiteContextFromHono } from "../lib/marketing-website-context.js";
import { zValidator } from "../lib/z-validator.js";
import { createRequireAuth } from "../middleware/require-auth.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";

const chosenAtSchema = z.string().datetime({ offset: true });

/** The ISO `chosenAt` from the query or a JSON body; `now` when absent; null when invalid or too far ahead. */
async function consentRecordsChosenBefore(c: Context, now: Date): Promise<Date | null> {
  let raw: unknown = c.req.query("chosenAt");
  if (raw === undefined) {
    const body: unknown = await c.req.json().catch(() => undefined);
    raw =
      body !== null && typeof body === "object"
        ? (body as { chosenAt?: unknown }).chosenAt
        : undefined;
  }
  if (raw === undefined) return now;
  const parsed = chosenAtSchema.safeParse(raw);
  if (!parsed.success) return null;
  const chosenAt = new Date(parsed.data);
  if (Number.isNaN(chosenAt.getTime())) return null;
  if (chosenAt.getTime() - now.getTime() > CONSENT_TS_MAX_FUTURE_SKEW_MS) return null;
  return chosenAt;
}

const clickIdsBodySchema = z.object({
  fbp: z.string().max(META_CLICK_ID_MAX_LENGTH).optional(),
  fbc: z.string().max(META_CLICK_ID_MAX_LENGTH).optional(),
});

const oauthOutcomeBodySchema = z.object({
  provider: z.enum(["google", "apple"]),
});

export function createMarketingRoutes(
  container: ContainerMarketingRoutesSlice,
  authenticator: IAuthenticator,
) {
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.userSuspensionChecker.isSuspended(id),
  });
  const r = new Hono<{ Variables: { userId?: string } }>();

  r.post("/click-ids", requireAuth, zValidator("json", clickIdsBodySchema), async (c) => {
    if (!isMarketingEventsEnabled(container.env)) {
      return c.body(null, 204);
    }
    const userId = c.get("userId") as string;
    const body = c.req.valid("json");
    await container.clickIdStore.put(userId, {
      ...(body.fbp ? { fbp: body.fbp } : {}),
      ...(body.fbc ? { fbc: body.fbc } : {}),
    });
    return c.body(null, 204);
  });

  r.put(
    "/attribution",
    requireAuth,
    zValidator("json", marketingAttributionPutBodySchema),
    async (c) => {
      const enabled = isMarketingAttributionEnabled(container.env);
      if (!enabled) {
        recordMarketingAttributionOperation("sync", "disabled", false);
        return c.body(null, 204);
      }
      if (c.req.header(MARKETING_CONSENT_MARKETING_HEADER) !== "1") {
        recordMarketingAttributionOperation("sync", "rejected", true);
        return c.body(null, 204);
      }
      const userId = c.get("userId") as string;
      const body = c.req.valid("json");
      const snapshot = parseMarketingAttributionSnapshot(body.snapshot);
      if (!snapshot) {
        return c.json({ error: "invalid_attribution_snapshot" }, 400);
      }
      try {
        await container.attributionStore.put(userId, snapshot);
      } catch (error) {
        recordMarketingAttributionOperation("sync", "failed", true);
        throw error;
      }
      recordMarketingAttributionOperation("sync", "accepted", true);
      return c.body(null, 204);
    },
  );

  r.delete("/attribution", requireAuth, async (c) => {
    const enabled = isMarketingAttributionEnabled(container.env);
    const userId = c.get("userId") as string;
    try {
      await container.attributionStore.delete(userId);
    } catch (error) {
      recordMarketingAttributionOperation("delete", "failed", enabled);
      throw error;
    }
    recordMarketingAttributionOperation("delete", "accepted", enabled);
    return c.body(null, 204);
  });

  // Withdrawal while signed in: every open record of the person stops covering a later conversion.
  // `chosenAt` is when the cookie's "no" was chosen; only records chosen before it are revoked, so a
  // newer "yes" made in another browser survives. Without it the withdrawal is happening now.
  r.delete("/consent-records", requireAuth, async (c) => {
    const now = new Date();
    const chosenBefore = await consentRecordsChosenBefore(c, now);
    if (!chosenBefore) return c.json({ error: "invalid_chosen_at" }, 400);
    await container.marketingConsentRecorder.revokeAllFor(
      c.get("userId") as string,
      "withdrawn",
      chosenBefore,
    );
    return c.body(null, 204);
  });

  r.post("/oauth-outcome", requireAuth, zValidator("json", oauthOutcomeBodySchema), async (c) => {
    const userId = c.get("userId") as string;
    const { provider } = c.req.valid("json");
    const linked = await container.authOAuthAccountReader.hasLinkedProvider(userId, provider);
    if (!linked) return c.json({ error: "oauth_provider_not_linked" }, 403);

    const authEvent = await container.oauthAttributionStore.resolveOutcome(userId, provider);

    if (
      authEvent === "signup" &&
      isMarketingEventsEnabled(container.env) &&
      c.req.header(MARKETING_CONSENT_MARKETING_HEADER) === "1" &&
      c.req.header(MARKETING_CONSENT_ANALYTICS_HEADER) === "1"
    ) {
      await container.marketingEventService.emit(
        await buildEnrichedWebsiteUserEvent(
          marketingWebsiteContextFromHono(c),
          {
            name: "Lead",
            eventId: `oauth-lead:${userId}`,
            userId,
            customData: { method: "oauth" },
          },
          {
            attributionEnabled: isMarketingAttributionEnabled(container.env),
            attributionStore: container.attributionStore,
          },
        ),
      );
    }

    return c.json({ data: { event: authEvent, method: provider } });
  });

  return r;
}
