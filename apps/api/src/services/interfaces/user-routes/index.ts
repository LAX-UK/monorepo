import type { MiddlewareHandler } from "hono";
import type { TwoFactorPolicyService } from "../../security/two-factor-policy.service.js";
import type { StaffInvitationAcceptService } from "../../staff-invitation-accept.service.js";
import type { IUserAccountOnboardingHttpApplicationService } from "./user-account-onboarding-http.js";
import type { IUserAuctionsSignInHttpApplicationService } from "./user-auctions-sign-in-http.js";
import type { IUserCategoryInterestsHttpApplicationService } from "./user-category-interests-http.js";
import type { IUserDashboardHttpApplicationService } from "./user-dashboard-http.js";
import type { IUserLaxPortfolioHttpApplicationService } from "./user-lax-portfolio-http.js";
import type { IUserLotStatesHttpApplicationService } from "./user-lot-states-http.js";
import type { IUserNotificationsHttpApplicationService } from "./user-notifications-http.js";
import type { IUserPreferencesHttpApplicationService } from "./user-preferences-http.js";
import type { IUserProfileHttpApplicationService } from "./user-profile-http.js";
import type { IUserPublicHttpApplicationService } from "./user-public-http.js";
import type { IUserSecurityHttpApplicationService } from "./user-security-http.js";
import type { IUserWatchlistHttpApplicationService } from "./user-watchlist-http.js";
import type { IUserWatchlistRemindersHttpApplicationService } from "./user-watchlist-reminders-http.js";

export type UserRouteServices = {
  categoryInterestsHttp: IUserCategoryInterestsHttpApplicationService;
  publicHttp: IUserPublicHttpApplicationService;
  dashboardHttp: IUserDashboardHttpApplicationService;
  laxPortfolioHttp: IUserLaxPortfolioHttpApplicationService;
  lotStatesHttp: IUserLotStatesHttpApplicationService;
  watchlistHttp: IUserWatchlistHttpApplicationService;
  /** Reminders and notes on the person's watched lots. */
  watchlistRemindersHttp: IUserWatchlistRemindersHttpApplicationService;
  notificationsHttp: IUserNotificationsHttpApplicationService;
  preferencesHttp: IUserPreferencesHttpApplicationService;
  profileHttp: IUserProfileHttpApplicationService;
  accountOnboardingHttp: IUserAccountOnboardingHttpApplicationService;
  /** LAX Auctions (white-label) sign-in; answers 404 while the feature is off. */
  auctionsSignInHttp: IUserAuctionsSignInHttpApplicationService;
  securityHttp: IUserSecurityHttpApplicationService;
  twoFactorRequirement: Pick<TwoFactorPolicyService, "readMyRequirement">;
  staffInvitationAccept: Pick<StaffInvitationAcceptService, "accept">;
  /**
   * Resolves the acting account from `X-Legal-Entity-Id` (the person's own account when absent)
   * and proves membership, for the account-scoped buying reads.
   */
  requireBuyingAccount: MiddlewareHandler;
};

export type {
  IUserCategoryInterestsHttpApplicationService,
  IUserDashboardHttpApplicationService,
  IUserLaxPortfolioHttpApplicationService,
  IUserLotStatesHttpApplicationService,
  IUserNotificationsHttpApplicationService,
  IUserPreferencesHttpApplicationService,
  IUserProfileHttpApplicationService,
  IUserPublicHttpApplicationService,
  IUserSecurityHttpApplicationService,
  IUserWatchlistHttpApplicationService,
};
