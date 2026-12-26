export const SHOP_API_ERROR_CODES = {
  VALIDATION: "shop.validation",
  NOT_FOUND: "shop.not_found",
  CONFLICT: "shop.conflict",
  INTERNAL: "shop.internal",
  OUT_OF_STOCK: "shop.out_of_stock",
  /** More of one edition than an order may hold; the limit is a rule, not a stock level. */
  QUANTITY_LIMIT: "shop.quantity_limit",
  BASKET_CONFLICT: "shop.basket_conflict",
  PRICE_CHANGED: "shop.price_changed",
  PAYMENT_FAILED: "shop.payment_failed",
  UNAUTHORIZED: "shop.unauthorized",
  FORBIDDEN: "shop.forbidden",
  STAFF_REQUIRED: "shop.staff_required",
  STEP_UP_REQUIRED: "shop.step_up_required",
  POLICY_NOT_CONFIGURED: "shop.policy_not_configured",
  AUTHORITY_INSUFFICIENT: "shop.authority_insufficient",
  EDITION_NOT_SELLABLE: "shop.edition_not_sellable",
  HOLD_CONFLICT: "shop.hold_conflict",
  PAYOUT_BLOCKED: "shop.payout_blocked",
  REFUND_FAILED: "shop.refund_failed",
  STAFF_FORBIDDEN: "shop.staff_forbidden",
  FEATURE_DISABLED: "shop.feature_disabled",
  IDEMPOTENCY_CONFLICT: "shop.idempotency_conflict",
  /** The field is Zoho's (the print catalogue master): change it in Zoho, it arrives here by itself. */
  MANAGED_IN_ZOHO: "shop.managed_in_zoho",
  RATE_LIMITED: "shop.rate_limited",
  /** A signed-in sender's account has no email on record, so their enquiry is not taken. */
  ACCOUNT_NOT_CONFIRMED: "shop.account_not_confirmed",
  /** The email at guest checkout belongs to a LAX account; the person signs in instead. */
  ACCOUNT_EXISTS: "shop.account_exists",
  /** The person has asked to delete their account, so they cannot take on a new order. */
  ACCOUNT_DELETION_PENDING: "shop.account_deletion_pending",
  /** A story needs a cover image before it is published or featured; the body names the field. */
  STORY_COVER_REQUIRED: "shop.story_cover_required",
  SAVED_VIEW_DUPLICATE: "shop.saved_view_duplicate",
  SAVED_VIEW_LIMIT: "shop.saved_view_limit",
  SAVED_VIEW_ORDER_CHANGED: "shop.saved_view_order_changed",
  /** A refund review was made on figures that have since changed; nothing was saved. */
  FIGURES_CHANGED: "shop.figures_changed",
} as const;

export type ShopApiErrorCode = (typeof SHOP_API_ERROR_CODES)[keyof typeof SHOP_API_ERROR_CODES];
