import { userEmailStatuses, userKycStatuses, userRoles, userStaffRoles } from "@auction/types";
import { z } from "zod";
import { mediaReferenceSchema } from "./media.js";

/** Whether live Identity security fields were available for this response. */
export const securityStatusAvailableSchema = z.boolean();

const PHONE_MANAGED_MESSAGE = "Phone is managed in lax account";

/** Bid profile patch — identity-owned phone is managed via LAX Account / auth, not bid_user_profile. */
export const updateProfileSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    image: mediaReferenceSchema.nullable().optional(),
    phone: z.unknown().optional(),
    mobile: z.unknown().optional(),
    mobileCountry: z.unknown().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.phone !== undefined) {
      ctx.addIssue({ code: "custom", message: PHONE_MANAGED_MESSAGE, path: ["phone"] });
    }
    if (data.mobile !== undefined) {
      ctx.addIssue({ code: "custom", message: PHONE_MANAGED_MESSAGE, path: ["mobile"] });
    }
    if (data.mobileCountry !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: PHONE_MANAGED_MESSAGE,
        path: ["mobileCountry"],
      });
    }
  })
  .transform(({ phone: _p, mobile: _m, mobileCountry: _c, ...rest }) => rest);

/** RHF: display name only. */
export const updateProfileNameFormSchema = z.object({
  name: z.string().min(1, "Name is required").max(200),
});

export const setRoleSchema = z.object({
  userId: z.string().min(1).max(191),
  role: z.enum(userRoles),
});

export const adminSetRoleBodySchema = z
  .object({
    role: z.enum(userRoles),
    staffRole: z.enum(userStaffRoles).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.role === "staff") {
      if (v.staffRole == null) {
        ctx.addIssue({
          code: "custom",
          message: "staffRole is required when role is staff",
          path: ["staffRole"],
        });
      }
    } else if (v.staffRole != null) {
      ctx.addIssue({
        code: "custom",
        message: "staffRole must be omitted when role is client",
        path: ["staffRole"],
      });
    }
  });

export const adminPatchStaffRoleBodySchema = z.object({
  staffRole: z.enum(userStaffRoles).nullable(),
});

/** Better Auth user ids are opaque strings (not always UUID). */
export const userIdParamSchema = z.object({
  userId: z.string().min(1).max(191),
});

export const watchlistLotIdParamSchema = z.object({
  lotId: z.string().uuid(),
});

export const notificationIdUuidParamSchema = z.object({
  notificationId: z.string().uuid(),
});

const adminUserListTriStateSchema = z.enum(["1", "0"]);

const adminUserListIsoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const adminUserListSortEnum = z.enum([
  "created_desc",
  "created_asc",
  "name_asc",
  "name_desc",
  "kyc_status",
  "lax_first_desc",
]);

/**
 * Which clients to show by their use of LAX Auctions: joined there, existing accounts that signed
 * in, anyone who signed in, or nobody yet (accounts that joined there but did not finish count).
 */
export const adminUserListLaxAuctionsFilterEnum = z.enum([
  "joined",
  "existing",
  "signed_in",
  "none",
] as const);

export const adminUserListStatusEnum = z.enum(["active", "suspended"]);

export const adminUserListPersonaFilterEnum = z.enum([
  "individual",
  "organisation",
  "none",
] as const);

const kycStatusEnum = z.enum(userKycStatuses);

export const adminUserListQuerySchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
    offset: z.coerce.number().int().min(0).max(10_000).optional().default(0),
    role: z.enum(userRoles).optional(),
    staffRole: z.enum(userStaffRoles).optional(),
    /** @deprecated Prefer `status=suspended`. Kept for bookmarked URLs. */
    suspended: z.enum(["1"]).optional(),
    status: adminUserListStatusEnum.optional(),
    emailVerified: adminUserListTriStateSchema.optional(),
    emailStatus: z.enum(userEmailStatuses).optional(),
    kycStatus: kycStatusEnum.optional(),
    /** Comma-separated KYC statuses; takes precedence over `kycStatus` when both sent. */
    kycStatuses: z
      .string()
      .trim()
      .max(80)
      .optional()
      .transform((raw) => {
        if (!raw) return undefined;
        const tokens = raw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const out: z.infer<typeof kycStatusEnum>[] = [];
        for (const t of tokens) {
          const p = kycStatusEnum.safeParse(t);
          if (p.success) out.push(p.data);
        }
        return out.length ? out : undefined;
      }),
    persona: adminUserListPersonaFilterEnum.optional(),
    deletionRequested: z.enum(["1"]).optional(),
    hasMobile: adminUserListTriStateSchema.optional(),
    createdFrom: adminUserListIsoDateSchema.optional(),
    createdTo: adminUserListIsoDateSchema.optional(),
    kycVerifiedFrom: adminUserListIsoDateSchema.optional(),
    kycVerifiedTo: adminUserListIsoDateSchema.optional(),
    laxAuctions: adminUserListLaxAuctionsFilterEnum.optional(),
    laxFirstFrom: adminUserListIsoDateSchema.optional(),
    laxFirstTo: adminUserListIsoDateSchema.optional(),
    sort: adminUserListSortEnum.optional().default("created_desc"),
  })
  .superRefine((data, ctx) => {
    const ranges: [string | undefined, string | undefined, string][] = [
      [data.createdFrom, data.createdTo, "created"],
      [data.kycVerifiedFrom, data.kycVerifiedTo, "kycVerified"],
      [data.laxFirstFrom, data.laxFirstTo, "laxFirst"],
    ];
    for (const [from, to, label] of ranges) {
      if (from && to && from > to) {
        ctx.addIssue({
          code: "custom",
          message: `${label}From must be on or before ${label}To`,
          path: [`${label}From`],
        });
      }
    }
    if (data.suspended === "1" && data.status === "active") {
      ctx.addIssue({
        code: "custom",
        message: "status=active conflicts with suspended=1",
        path: ["status"],
      });
    }
  });

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;

const LOOKUP_IDS_MAX = 50;
const LOOKUP_IDS_QUERY_MAX = LOOKUP_IDS_MAX * 192;

/** Batch lookup for admin tables (payments buyer labels, lot bids, etc.). */
export const adminUserIdsLookupQuerySchema = z.object({
  ids: z
    .string()
    .trim()
    .min(1)
    .max(LOOKUP_IDS_QUERY_MAX)
    .transform((raw) =>
      raw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    )
    // Account ids are opaque strings (the issuer's and seeded ones are not UUIDs), like `userIdParamSchema`.
    .pipe(z.array(z.string().min(1).max(191)).min(1).max(LOOKUP_IDS_MAX)),
});

export type AdminUserIdsLookupQuery = z.infer<typeof adminUserIdsLookupQuerySchema>;

/** A suspension names why, so the audit entry can answer it later. */
export const ADMIN_SUSPEND_REASON_MIN = 10;
export const ADMIN_SUSPEND_REASON_MAX = 500;
export const adminSuspendBodySchema = z.object({
  reason: z.string().trim().min(ADMIN_SUSPEND_REASON_MIN).max(ADMIN_SUSPEND_REASON_MAX),
});

/** A reason is required so the audit entry says why someone's sign-in protection was removed. */
export const ADMIN_TWO_FACTOR_RESET_REASON_MIN = 10;
export const adminResetTwoFactorBodySchema = z.object({
  reason: z.string().trim().min(ADMIN_TWO_FACTOR_RESET_REASON_MIN).max(500),
});

/** Why an account was moved to a new address, and what staff relied on to know who was asking. */
export const ADMIN_EMAIL_CHANGE_REASON_MIN = 10;
export const ADMIN_EMAIL_CHANGE_REFERENCE_MIN = 3;
export const ADMIN_EMAIL_CHANGE_REFERENCE_MAX = 100;
export const adminStaffEmailChangeBodySchema = z.object({
  newEmail: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  reason: z.string().trim().min(ADMIN_EMAIL_CHANGE_REASON_MIN).max(500),
  proof: z.discriminatedUnion("kind", [
    /** The caller's name and date of birth matched the verified KYC record. */
    z.object({ kind: z.literal("kyc_match"), kycSessionId: z.string().trim().min(1).max(191) }),
    /** A fresh ID check was done; the reference says where it can be found. */
    z.object({
      kind: z.literal("id_check"),
      reference: z
        .string()
        .trim()
        .min(ADMIN_EMAIL_CHANGE_REFERENCE_MIN, "Enter the reference of the ID check")
        .max(ADMIN_EMAIL_CHANGE_REFERENCE_MAX),
    }),
  ]),
});
export type AdminStaffEmailChangeBody = z.infer<typeof adminStaffEmailChangeBodySchema>;

/** Withdrawing a staff-started change that is waiting for its link: the reason is kept in the audit log. */
export const adminStaffEmailChangeCancelBodySchema = z.object({
  reason: z.string().trim().min(ADMIN_EMAIL_CHANGE_REASON_MIN).max(500),
});
export type AdminStaffEmailChangeCancelBody = z.infer<typeof adminStaffEmailChangeCancelBodySchema>;

/**
 * The verified details staff compare with what the caller says. Only the name and date of birth
 * leave the KYC record; ID numbers and documents stay where they are.
 */
export type AdminEmailChangeKycRecord = {
  sessionId: string;
  firstName: string;
  lastName: string;
  /** ISO date (YYYY-MM-DD). */
  dateOfBirth: string;
  verifiedAt: string | null;
};

export const adminBulkUsersBodySchema = z
  .object({
    ids: z.array(z.string().min(1).max(191)).min(1).max(50),
    op: z.enum(["suspend", "unsuspend"]),
    reason: z.string().trim().max(ADMIN_SUSPEND_REASON_MAX).optional(),
  })
  .refine(
    (body) => body.op !== "suspend" || (body.reason?.length ?? 0) >= ADMIN_SUSPEND_REASON_MIN,
    {
      path: ["reason"],
      message: `A reason of at least ${ADMIN_SUSPEND_REASON_MIN} characters is required to suspend`,
    },
  );
