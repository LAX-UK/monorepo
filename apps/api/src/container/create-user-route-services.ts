import type { IAttributionStore } from "@auction/marketing-events";
import type {
  ILotFulfilmentRepository,
  IPaymentGroupFactsReader,
  IRecordPeopleReader,
  ISourceOfFundsRepository,
  IWatchlistReminderRepository,
} from "@auction/persistence/interfaces";
import type {
  IBidPortfolioReader,
  ICategoryInterestsEligibilityReader,
  ICategoryInterestsRepository,
  INotificationPreferenceRepository,
} from "@auction/persistence/interfaces";
import type { LotReadPort, SaleLookupPort } from "../container/container-slices.js";
import type { Env } from "../env.js";
import type { CachedAccountOnboardingChecker } from "../infrastructure/cached-account-onboarding.checker.js";
import type { AccountOnboardingService } from "../services/account-onboarding.service.js";
import type { AddressService } from "../services/address.service.js";
import type { ISettlementComplianceAssessor } from "../services/aml/settlement-compliance.policy.js";
import { AmountsOwedService } from "../services/amounts-owed/amounts-owed.service.js";
import type { ArtistWatchlistService } from "../services/artist-watchlist.service.js";
import { AuctionsSignInService } from "../services/auctions-sign-in/auctions-sign-in.service.js";
import type { AtgSsoConfig } from "../services/auctions-sign-in/config.js";
import { ProfileAuctionsSignInAccounts } from "../services/auctions-sign-in/profile-accounts.adapter.js";
import type { IAuthAuditPublisher } from "../services/interfaces/auth-audit-publisher.js";
import type { IConditionReportService } from "../services/interfaces/condition-report.js";
import type { ILotViewerStateService } from "../services/interfaces/lot-viewer-state.js";
import type { IMarketingEventService } from "../services/interfaces/marketing-event-service.js";
import type { IMediaAssetEnricher } from "../services/interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "../services/interfaces/media-url-resolver.js";
import type { IPaymentBuyerService } from "../services/interfaces/payment-service.js";
import type { IPushSubscriptionRepository } from "../services/interfaces/push.js";
import type { UserRouteServices } from "../services/interfaces/user-routes/index.js";
import { LaxPortfolioHttpApplicationService } from "../services/lax-portfolio/lax-portfolio-http-application.service.js";
import type { IPersonalLegalEntityResolver } from "../services/legal-entity/personal-legal-entity-resolver.service.js";
import type { NotificationQueryService } from "../services/notification-query.service.js";
import type { INotificationAccountMuteService } from "../services/notifications/notification-account-mute.service.js";
import { StillToSendService } from "../services/payment-group/still-to-send.service.js";
import type { IPaymentEligibilityGate } from "../services/payment/payment-eligibility.gate.js";
import type { ProfileService } from "../services/profile.service.js";
import type { SavedSearchService } from "../services/saved-search.service.js";
import type { SessionRevocationService } from "../services/session-revocation.service.js";
import type { UiPreferenceService } from "../services/ui-preference.service.js";
import type { UserDashboardReadService } from "../services/user-dashboard-read.service.js";
import type { UserService } from "../services/user.service.js";
import { UserAccountOnboardingHttpApplicationService } from "../services/user/user-account-onboarding-http-application.service.js";
import { UserAuctionsSignInHttpApplicationService } from "../services/user/user-auctions-sign-in-http-application.service.js";
import { UserCategoryInterestsHttpApplicationService } from "../services/user/user-category-interests-http-application.service.js";
import { UserDashboardHttpApplicationService } from "../services/user/user-dashboard-http-application.service.js";
import { UserLotStatesHttpApplicationService } from "../services/user/user-lot-states-http-application.service.js";
import { UserNotificationsHttpApplicationService } from "../services/user/user-notifications-http-application.service.js";
import { UserPreferencesHttpApplicationService } from "../services/user/user-preferences-http-application.service.js";
import {
  UserProfileHttpApplicationService,
  type UserProfileHttpDeps,
} from "../services/user/user-profile-http-application.service.js";
import { UserPublicHttpApplicationService } from "../services/user/user-public-http-application.service.js";
import { UserSecurityHttpApplicationService } from "../services/user/user-security-http-application.service.js";
import { UserWatchlistHttpApplicationService } from "../services/user/user-watchlist-http-application.service.js";
import { WatchlistRemindersHttpService } from "../services/watchlist-reminders/watchlist-reminders-http.service.js";
import type { WatchlistService } from "../services/watchlist.service.js";

export type CreateUserRouteServicesInput = {
  env: Pick<Env, "WEB_ORIGIN" | "LAX_BID_LEGAL_NAME">;
  bidPortfolioReader: IBidPortfolioReader;
  categoryInterestsEligibilityReader: ICategoryInterestsEligibilityReader;
  categoryInterestsRepository: ICategoryInterestsRepository;
  accountOnboardingService: AccountOnboardingService;
  accountOnboardingGate: CachedAccountOnboardingChecker;
  marketingEventService: IMarketingEventService;
  attributionStore: IAttributionStore;
  marketingAttributionEnabled: boolean;
  userService: UserService;
  mediaUrlResolver: IMediaUrlResolver;
  identityTimeZone: UserProfileHttpDeps["identityTimeZone"];
  conditionReportService: IConditionReportService;
  userDashboardReadService: UserDashboardReadService;
  lotService: LotReadPort;
  paymentBuyerService: IPaymentBuyerService;
  mediaAssetEnricher: IMediaAssetEnricher;
  saleService: SaleLookupPort;
  watchlistService: WatchlistService;
  artistWatchlistService: ArtistWatchlistService;
  savedSearchService: SavedSearchService;
  notificationQueryService: NotificationQueryService;
  notificationAccountMuteService: INotificationAccountMuteService;
  vapidPublicKey: string | null;
  pushSubscriptionRepository: IPushSubscriptionRepository;
  notificationPreferenceRepository: INotificationPreferenceRepository;
  uiPreferenceService: UiPreferenceService;
  profileService: ProfileService;
  addressService: AddressService;
  sessionRevocation: SessionRevocationService;
  authAuditPublisher: IAuthAuditPublisher;
  twoFactorRequirement: UserRouteServices["twoFactorRequirement"];
  staffInvitationAccept: UserRouteServices["staffInvitationAccept"];
  watchlistReminders: IWatchlistReminderRepository;
  requireBuyingAccount: UserRouteServices["requireBuyingAccount"];
  recordPeople: IRecordPeopleReader;
  lotFulfilmentRepository: Pick<ILotFulfilmentRepository, "statusesForLots">;
  paymentGroupFacts: IPaymentGroupFactsReader;
  personalLegalEntityResolver: IPersonalLegalEntityResolver;
  lotViewerState: ILotViewerStateService;
  /** The account rule and compliance checks the Pay page plan applies to an organisation. */
  paymentEligibility: IPaymentEligibilityGate;
  sourceOfFundsRepository: Pick<ISourceOfFundsRepository, "findPendingForUser">;
  settlementCompliance: ISettlementComplianceAssessor | null;
  /** LAX Auctions sign-in settings; null while the feature is off. */
  auctionsSignIn: AtgSsoConfig | null;
};

export function createUserRouteServices(input: CreateUserRouteServicesInput): UserRouteServices {
  const amountsOwed = new AmountsOwedService({
    lotService: input.lotService,
    saleService: input.saleService,
    paymentBuyerService: input.paymentBuyerService,
    fulfilments: input.lotFulfilmentRepository,
    stillToSend: new StillToSendService(input.paymentGroupFacts),
    personalAccount: {
      idFor: async (userId) => (await input.personalLegalEntityResolver.resolveForUser(userId)).id,
    },
    // Only the payer own check yields a documents blocker (a check on another member, or on the
    // organisation, reads as a review), and that check is this person case: the lookup is theirs.
    documentRequests: {
      isOpenFor: async (userId) => {
        const open = await input.sourceOfFundsRepository.findPendingForUser(userId);
        return open?.documentsRequestedAt != null && open.documentsSubmittedAt == null;
      },
    },
    organisationChecks: {
      eligibility: input.paymentEligibility,
      compliance: input.settlementCompliance,
    },
  });
  return {
    categoryInterestsHttp: new UserCategoryInterestsHttpApplicationService(
      input.categoryInterestsRepository,
      input.categoryInterestsEligibilityReader,
    ),
    publicHttp: new UserPublicHttpApplicationService({
      userService: input.userService,
      mediaUrlResolver: input.mediaUrlResolver,
    }),
    dashboardHttp: new UserDashboardHttpApplicationService({
      conditionReportService: input.conditionReportService,
      userDashboardReadService: input.userDashboardReadService,
      lotService: input.lotService,
      paymentBuyerService: input.paymentBuyerService,
      mediaUrlResolver: input.mediaUrlResolver,
      mediaAssetEnricher: input.mediaAssetEnricher,
      saleService: input.saleService,
      recordPeople: input.recordPeople,
      amountsOwed,
    }),
    lotStatesHttp: new UserLotStatesHttpApplicationService(input.lotViewerState),
    laxPortfolioHttp: new LaxPortfolioHttpApplicationService({
      reader: input.bidPortfolioReader,
      amountsOwed,
      mediaUrlResolver: input.mediaUrlResolver,
      webOrigin: input.env.WEB_ORIGIN,
      legalName: input.env.LAX_BID_LEGAL_NAME,
    }),
    watchlistHttp: new UserWatchlistHttpApplicationService({
      watchlistService: input.watchlistService,
      userDashboardReadService: input.userDashboardReadService,
      lotService: input.lotService,
      marketingEventService: input.marketingEventService,
      attributionStore: input.attributionStore,
      marketingAttributionEnabled: input.marketingAttributionEnabled,
      artistWatchlistService: input.artistWatchlistService,
      savedSearchService: input.savedSearchService,
    }),
    notificationsHttp: new UserNotificationsHttpApplicationService(
      input.notificationQueryService,
      input.notificationAccountMuteService,
    ),
    preferencesHttp: new UserPreferencesHttpApplicationService({
      vapidPublicKey: input.vapidPublicKey,
      pushSubscriptionRepository: input.pushSubscriptionRepository,
      notificationPreferenceRepository: input.notificationPreferenceRepository,
      uiPreferenceService: input.uiPreferenceService,
    }),
    profileHttp: new UserProfileHttpApplicationService({
      profileService: input.profileService,
      addressService: input.addressService,
      uiPreferenceService: input.uiPreferenceService,
      mediaUrlResolver: input.mediaUrlResolver,
      identityTimeZone: input.identityTimeZone,
    }),
    auctionsSignInHttp: new UserAuctionsSignInHttpApplicationService(
      input.auctionsSignIn
        ? new AuctionsSignInService({
            config: input.auctionsSignIn,
            accounts: new ProfileAuctionsSignInAccounts(input.profileService),
            details: new ProfileAuctionsSignInAccounts(input.profileService),
          })
        : null,
    ),
    accountOnboardingHttp: new UserAccountOnboardingHttpApplicationService({
      onboarding: input.accountOnboardingService,
      onboardingGate: input.accountOnboardingGate,
      profileService: input.profileService,
      webOrigin: input.env.WEB_ORIGIN,
      marketingEventService: input.marketingEventService,
      attributionStore: input.attributionStore,
      marketingAttributionEnabled: input.marketingAttributionEnabled,
    }),
    securityHttp: new UserSecurityHttpApplicationService({
      sessionRevocation: input.sessionRevocation,
      authAuditPublisher: input.authAuditPublisher,
      userService: input.userService,
      attributionStore: input.attributionStore,
    }),
    twoFactorRequirement: input.twoFactorRequirement,
    staffInvitationAccept: input.staffInvitationAccept,
    watchlistRemindersHttp: new WatchlistRemindersHttpService(input.watchlistReminders),
    requireBuyingAccount: input.requireBuyingAccount,
  };
}
