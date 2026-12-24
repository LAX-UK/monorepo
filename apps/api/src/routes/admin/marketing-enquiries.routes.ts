import {
  adminDealConvertSchema,
  adminEnquiryListQuerySchema,
  adminEnquiryPatchSchema,
  adminEnquiryReplyDraftSchema,
  adminEnquiryReplyRetryParamSchema,
  adminEnquiryReplySchema,
  adminEnquiryRoutingSchema,
  enquiryAttachmentParamSchema,
  enquiryRefParamSchema,
  marketingEnquiryIdParamSchema,
} from "@auction/validators";
import { zValidator } from "../../lib/z-validator.js";
import { enquiryViewerOf as viewerOf } from "../../middleware/enquiry-viewer.js";
import {
  requireEnquiries,
  requireEnquiryReply,
  requireEnquiryRoutingManage,
  requirePrivateSaleDealsManage,
} from "../../middleware/require-capability.js";
import type { AdminEnquiryRoutesContainer } from "../../services/interfaces/admin-routes/index.js";
import type {
  EnquiryReplyDraftError,
  EnquiryReplyError,
  IEnquiryReplyDrafts,
} from "../../services/interfaces/marketing-enquiry-service.js";
import type { ConvertEnquiryError } from "../../services/interfaces/private-sale-deal-desk.js";
import type { AdminHono } from "./_shared.js";

const UPDATE_ERROR_STATUS = {
  enquiry_not_found: 404,
  stale_version: 409,
  assign_forbidden: 403,
  assignee_invalid: 422,
  unchanged: 422,
  not_allowed: 422,
  close_reason_required: 422,
  close_reason_not_applicable: 422,
  close_reason_without_status: 422,
  conversion_unavailable: 422,
  conversion_not_manual: 422,
} as const;

const CONVERT_ERROR_STATUS = {
  enquiry_not_found: 404,
  not_a_private_sale_enquiry: 422,
  not_ready: 422,
  already_converted: 409,
  account_required: 422,
  work_required: 422,
  work_not_found: 422,
  work_has_no_seller_contact: 422,
  buyer_is_seller: 422,
  work_not_available: 422,
  work_in_deal: 409,
  artwork_choice_required: 422,
  artwork_not_found: 422,
  artwork_not_original: 422,
  artwork_unavailable: 409,
  artwork_register_busy: 503,
  stale_version: 409,
  unavailable: 503,
} as const satisfies Record<ConvertEnquiryError, 404 | 409 | 422 | 503>;

const REPLY_ERROR_STATUS = {
  enquiry_not_found: 404,
  reply_forbidden: 403,
  enquiry_closed: 409,
  enquiry_erased: 409,
  thread_changed: 409,
  message_id_in_use: 409,
  rate_limited: 429,
  rate_limit_unavailable: 503,
  reply_address_unavailable: 503,
  reply_not_found: 404,
  reply_not_retryable: 409,
} as const satisfies Record<EnquiryReplyError, 403 | 404 | 409 | 429 | 503>;

const REPLY_DRAFT_ERROR_STATUS = {
  enquiry_not_found: 404,
  reply_forbidden: 403,
  enquiry_closed: 409,
  enquiry_erased: 409,
  rate_limited: 429,
} as const satisfies Record<EnquiryReplyDraftError, 403 | 404 | 409 | 429>;

/**
 * Enquiries for client services, specialists and administrators. Who sees which enquiry is
 * decided by the desk service; these routes carry the viewer's capabilities to it.
 */
export function attachAdminMarketingEnquiryRoutes(
  platform: AdminHono,
  container: AdminEnquiryRoutesContainer,
): void {
  // The reply-draft routes' middleware answers 404 when staff replies are off, so past it they exist.
  const draftsOf = () => container.admin.enquiryReplyDrafts as IEnquiryReplyDrafts;

  platform.use("/enquiries", requireEnquiries);
  platform.use("/enquiries/*", requireEnquiries);
  platform.use("/enquiry-routing", requireEnquiries);
  platform.use("/enquiry-assignees", requireEnquiries);

  /** GET /admin/enquiries — one page of a view, with filters. */
  platform.get("/enquiries", zValidator("query", adminEnquiryListQuerySchema), async (c) => {
    const data = await container.admin.marketingEnquiries.list(viewerOf(c), c.req.valid("query"));
    return c.json({ data });
  });

  /** GET /admin/enquiries/:ref — what the sender wrote, how to reach them, notes and attachments. */
  platform.get("/enquiries/:ref", zValidator("param", enquiryRefParamSchema), async (c) => {
    const data = await container.admin.marketingEnquiries.detail(
      viewerOf(c),
      c.req.valid("param").ref,
    );
    if (!data) return c.json({ error: "enquiry_not_found" }, 404);
    return c.json({ data });
  });

  /** GET /admin/enquiries/:ref/history — assignments and status changes from the audit trail. */
  platform.get("/enquiries/:ref/history", zValidator("param", enquiryRefParamSchema), async (c) => {
    const data = await container.admin.marketingEnquiries.history(
      viewerOf(c),
      c.req.valid("param").ref,
    );
    if (!data) return c.json({ error: "enquiry_not_found" }, 404);
    return c.json({ data: { entries: data } });
  });

  /** GET /admin/enquiries/:ref/attachments/:attachmentId/link — a one-minute signed link; audited. */
  platform.get(
    "/enquiries/:ref/attachments/:attachmentId/link",
    zValidator("param", enquiryAttachmentParamSchema),
    async (c) => {
      const { ref, attachmentId } = c.req.valid("param");
      const data = await container.admin.marketingEnquiries.attachmentLink(
        viewerOf(c),
        ref,
        attachmentId,
      );
      if (!data) return c.json({ error: "attachment_not_found" }, 404);
      c.header("Cache-Control", "no-store");
      return c.json({ data });
    },
  );

  /** PATCH /admin/enquiries/:ref — assign, change status, close with a reason, add a note. */
  platform.patch(
    "/enquiries/:ref",
    zValidator("param", enquiryRefParamSchema),
    zValidator("json", adminEnquiryPatchSchema),
    async (c) => {
      const result = await container.admin.marketingEnquiries.update(
        viewerOf(c),
        c.get("userId") as string,
        c.req.valid("param").ref,
        c.req.valid("json"),
      );
      if (result.ok) return c.json({ data: result.enquiry });
      return c.json(
        {
          error: result.error,
          ...(result.currentVersion !== undefined ? { currentVersion: result.currentVersion } : {}),
        },
        UPDATE_ERROR_STATUS[result.error],
      );
    },
  );

  /** POST /admin/enquiries/:ref/convert — a private sale enquiry becomes a proposed deal. */
  platform.post(
    "/enquiries/:ref/convert",
    requirePrivateSaleDealsManage,
    zValidator("param", enquiryRefParamSchema),
    zValidator("json", adminDealConvertSchema),
    async (c) => {
      const viewer = viewerOf(c);
      const result = await container.admin.enquiryConversion.convert(
        { userId: viewer.userId, readsPrivateSale: viewer.readsPrivateSale },
        c.req.valid("param").ref,
        c.req.valid("json"),
      );
      if (result.ok) return c.json({ data: { reference: result.reference } }, 201);
      return c.json(
        {
          error: result.error,
          ...(result.message ? { message: result.message } : {}),
          ...(result.lock ? { lock: result.lock } : {}),
        },
        CONVERT_ERROR_STATUS[result.error],
      );
    },
  );

  /** POST /admin/enquiries/:id/handled — client services replied or decided no reply is needed. */
  platform.post(
    "/enquiries/:id/handled",
    zValidator("param", marketingEnquiryIdParamSchema),
    async (c) => {
      const result = await container.admin.marketingEnquiries.markHandled(
        viewerOf(c),
        c.req.valid("param").id,
        c.get("userId") as string,
      );
      if (result.ok) return c.json({ data: result.enquiry });
      return c.json({ error: result.error }, result.error === "enquiry_not_found" ? 404 : 409);
    },
  );

  /**
   * POST /admin/enquiries/:id/replies — a staff member answers the sender by email. Off (404, as
   * if the route did not exist) until `ENQUIRY_STAFF_REPLIES_ENABLED`. The body is the text, the
   * id of this send and the newest message seen; the recipient and every header are the server's.
   * The same-origin check and staff session are the admin app's, as for every other mutation.
   */
  platform.post(
    "/enquiries/:id/replies",
    async (c, next) => {
      if (!container.admin.enquiryReplies) return c.json({ error: "Not found" }, 404);
      await next();
    },
    requireEnquiryReply,
    zValidator("param", marketingEnquiryIdParamSchema),
    zValidator("json", adminEnquiryReplySchema),
    async (c) => {
      const replies = container.admin.enquiryReplies;
      if (!replies) return c.json({ error: "Not found" }, 404);
      // The signature team is worked out once, with the viewer, from the session's own roles.
      const viewer = viewerOf(c);
      const result = await replies.send(
        viewer,
        { userId: viewer.userId, signatureTeam: viewer.signatureTeam },
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      c.header("Cache-Control", "no-store");
      if (result.ok) {
        return c.json(
          {
            data: {
              messageId: result.messageId,
              outboxId: result.outboxId,
              status: result.status,
              replayed: result.replayed,
            },
          },
          result.replayed ? 200 : 201,
        );
      }
      if (result.retryAfterSec !== undefined) c.header("Retry-After", String(result.retryAfterSec));
      return c.json(
        {
          error: result.error,
          ...(result.newestMessageId !== undefined
            ? { newestMessageId: result.newestMessageId }
            : {}),
        },
        REPLY_ERROR_STATUS[result.error],
      );
    },
  );

  /**
   * POST /admin/enquiries/:id/replies/:messageId/retry — sends a reply again whose email failed
   * for good ("Not sent"). The same flag, access and limits as a send; the request has no body,
   * so the text, the recipient and every header are the ones already queued.
   */
  platform.post(
    "/enquiries/:id/replies/:messageId/retry",
    async (c, next) => {
      if (!container.admin.enquiryReplies) return c.json({ error: "Not found" }, 404);
      await next();
    },
    requireEnquiryReply,
    zValidator("param", adminEnquiryReplyRetryParamSchema),
    async (c) => {
      const replies = container.admin.enquiryReplies;
      if (!replies) return c.json({ error: "Not found" }, 404);
      const { id, messageId } = c.req.valid("param");
      const result = await replies.retry(
        viewerOf(c),
        { userId: c.get("userId") as string },
        id,
        messageId,
      );
      c.header("Cache-Control", "no-store");
      if (result.ok) {
        return c.json(
          {
            data: {
              messageId: result.messageId,
              outboxId: result.outboxId,
              status: result.status,
              replayed: result.replayed,
            },
          },
          200,
        );
      }
      if (result.retryAfterSec !== undefined) c.header("Retry-After", String(result.retryAfterSec));
      return c.json({ error: result.error }, REPLY_ERROR_STATUS[result.error]);
    },
  );

  /**
   * GET /admin/enquiries/:id/reply-draft — the person's own saved draft and who else has a reply
   * started. Off (404) with the staff replies. Never returns anyone else's text.
   */
  platform.get(
    "/enquiries/:id/reply-draft",
    async (c, next) => {
      if (!container.admin.enquiryReplyDrafts) return c.json({ error: "Not found" }, 404);
      await next();
    },
    requireEnquiryReply,
    zValidator("param", marketingEnquiryIdParamSchema),
    async (c) => {
      const result = await draftsOf().read(viewerOf(c), c.req.valid("param").id);
      c.header("Cache-Control", "no-store");
      if (result.ok) return c.json({ data: result.view });
      return c.json({ error: result.error }, REPLY_DRAFT_ERROR_STATUS[result.error]);
    },
  );

  /**
   * PUT /admin/enquiries/:id/reply-draft — saves the person's draft as they type; an empty text
   * deletes it. The answer is the same view as the read, so a save also says who else is writing.
   */
  platform.put(
    "/enquiries/:id/reply-draft",
    async (c, next) => {
      if (!container.admin.enquiryReplyDrafts) return c.json({ error: "Not found" }, 404);
      await next();
    },
    requireEnquiryReply,
    zValidator("param", marketingEnquiryIdParamSchema),
    zValidator("json", adminEnquiryReplyDraftSchema),
    async (c) => {
      const result = await draftsOf().save(
        viewerOf(c),
        c.req.valid("param").id,
        c.req.valid("json").body,
      );
      c.header("Cache-Control", "no-store");
      if (result.ok) return c.json({ data: result.view });
      if (result.retryAfterSec !== undefined) c.header("Retry-After", String(result.retryAfterSec));
      return c.json({ error: result.error }, REPLY_DRAFT_ERROR_STATUS[result.error]);
    },
  );

  /** GET /admin/enquiry-assignees — the staff an enquiry may be given to, by name. */
  platform.get("/enquiry-assignees", async (c) => {
    return c.json({ data: { assignees: await container.admin.enquiryRouting.assignees() } });
  });

  /** GET /admin/enquiry-routing — who receives each department's enquiries. */
  platform.get("/enquiry-routing", async (c) => {
    return c.json({ data: { rules: await container.admin.enquiryRouting.rules() } });
  });

  /** PUT /admin/enquiry-routing — replace the table; administrators and sales managers. */
  platform.put(
    "/enquiry-routing",
    requireEnquiryRoutingManage,
    zValidator("json", adminEnquiryRoutingSchema),
    async (c) => {
      const result = await container.admin.enquiryRouting.replace(
        c.get("userId") as string,
        c.req.valid("json").rules,
      );
      if (!result.ok) return c.json({ error: result.error, userId: result.userId }, 422);
      return c.json({ data: { rules: result.rules } });
    },
  );
}
