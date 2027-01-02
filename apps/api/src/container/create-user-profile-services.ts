import type { Database } from "@auction/db";
import type {
  ILaxAdminRoleReader,
  IUserInvitationRepository,
} from "@auction/persistence/interfaces";
import { DrizzleAccountOnboardingRepository } from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { CachedAccountOnboardingChecker } from "../infrastructure/cached-account-onboarding.checker.js";
import { type OrgModuleGate, createOrgModuleGate } from "../lib/org-module-gate.js";
import { createSubmissionsLegalEntityContext } from "../middleware/require-legal-entity-context.js";
import { AccountOnboardingService } from "../services/account-onboarding.service.js";
import { AddressService } from "../services/address.service.js";
import { AdminUserService } from "../services/admin-user.service.js";
import { ArtistWatchlistService } from "../services/artist-watchlist.service.js";
import type {
  IIdentityIssuerClient,
  IIdentityProfileClient,
  IIdentitySecurityClient,
  IIdentitySignInMethodsClient,
  IIdentitySubjectClient,
} from "../services/interfaces/identity-issuer-client.js";
import type { ISessionTerminator } from "../services/interfaces/session-terminator.js";
import { InvitationConsumptionService } from "../services/invitation-consumption.service.js";
import { InvitationService } from "../services/invitation.service.js";
import { InviterAuthority } from "../services/inviter-authority.js";
import type { EnsurePersonalLegalEntityService } from "../services/legal-entity/ensure-personal-legal-entity.service.js";
import { PersonalLegalEntityResolver } from "../services/legal-entity/personal-legal-entity-resolver.service.js";
import { ProfileService } from "../services/profile.service.js";
import { SavedSearchService } from "../services/saved-search.service.js";
import { StaffInvitationAcceptService } from "../services/staff-invitation-accept.service.js";
import { StaffRoleAssignmentService } from "../services/staff/staff-role-assignment.service.js";
import { UserDashboardReadService } from "../services/user-dashboard-read.service.js";
import { UserService } from "../services/user.service.js";
import { WatchlistService } from "../services/watchlist.service.js";
import { DrizzleAdminUserSuspender } from "./adapters/drizzle-admin-user-suspender.js";
import { DrizzleInvitationAcceptanceUnitOfWork } from "./adapters/drizzle-invitation-acceptance.unit-of-work.js";
import type { ContainerCatalogServices } from "./create-catalog-services.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerRepositories } from "./create-repositories.js";

export type ContainerUserProfileServices = {
  userService: UserService;
  personalLegalEntityResolver: PersonalLegalEntityResolver;
  requireSubmissionsLegalEntityContext: ReturnType<typeof createSubmissionsLegalEntityContext>;
  watchlistService: WatchlistService;
  userDashboardReadService: UserDashboardReadService;
  savedSearchService: SavedSearchService;
  artistWatchlistService: ArtistWatchlistService;
  profileService: ProfileService;
  addressService: AddressService;
  invitationService: InvitationService;
  invitationRepository: IUserInvitationRepository;
  staffInvitationAccept: StaffInvitationAcceptService;
  accountOnboardingService: AccountOnboardingService;
  accountOnboardingGate: CachedAccountOnboardingChecker;
  orgModuleGate: OrgModuleGate;
  adminUserService: AdminUserService;
};

export type CreateUserProfileServicesInput = {
  env: Env;
  db: Database;
  laxAdminRoles: Pick<ILaxAdminRoleReader, "holdingAnyCurrent">;
  identityIssuer: IIdentityIssuerClient &
    IIdentitySubjectClient &
    IIdentityProfileClient &
    IIdentitySecurityClient &
    IIdentitySignInMethodsClient;
  ensurePersonalLegalEntityService: EnsurePersonalLegalEntityService;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
  complianceMedia: ContainerComplianceMedia;
  catalog: ContainerCatalogServices;
  sessions: ISessionTerminator;
};

export function createUserProfileServices(
  input: CreateUserProfileServicesInput,
): ContainerUserProfileServices {
  const {
    env,
    db,
    identityIssuer,
    ensurePersonalLegalEntityService,
    infra,
    repos,
    platform,
    complianceMedia,
    catalog,
  } = input;
  const { emailService } = infra;
  const {
    userRepo,
    legalEntityRepository,
    watchlistRepo,
    lotRepo,
    artistWatchlistRepo,
    profileRepo,
    addressRepo,
    invitationRepository,
    adminUserReader,
    staffRoster,
    adminActivityReader,
    adminUserBidsReader,
    adminUserKycReader,
    savedSearchRepository,
  } = repos;
  const { impersonationSessionService, impersonationAuditService, cachedUserSuspensionChecker } =
    platform;
  const { marketingEventService, mediaUrlResolver, mediaAssetEnricher, imageCleanupService } =
    complianceMedia;
  const { dashboardQueryService, saleService, artistProfileService } = catalog;

  const userService = new UserService(userRepo, identityIssuer);
  const personalLegalEntityResolver = new PersonalLegalEntityResolver(
    legalEntityRepository,
    ensurePersonalLegalEntityService,
    userService,
  );
  const requireSubmissionsLegalEntityContext = createSubmissionsLegalEntityContext(
    legalEntityRepository,
    {
      impersonationSessions: impersonationSessionService,
      onImpersonationExpired: (input) => impersonationAuditService.recordSessionTimedOut(input),
      resolvePersonalEntity: (userId) => personalLegalEntityResolver.resolveForUser(userId),
    },
  );
  const watchlistService = new WatchlistService(
    watchlistRepo,
    lotRepo,
    platform.transactionRunner,
    marketingEventService,
  );
  const userDashboardReadService = new UserDashboardReadService(
    dashboardQueryService,
    watchlistService,
    mediaUrlResolver,
    saleService,
    mediaAssetEnricher,
    repos.bidInvoiceRepository,
    repos.publicLotResultReader,
    repos.atgLinkReader,
  );
  const savedSearchService = new SavedSearchService(savedSearchRepository);
  const artistWatchlistService = new ArtistWatchlistService(artistWatchlistRepo, {
    findById: async (id: string) => {
      const a = await artistProfileService.getById(id);
      return a ? { id: a.id } : null;
    },
  });
  const profileService = new ProfileService(
    profileRepo,
    {
      updateProfile: async (userId, update) => {
        if (update.name !== undefined || update.image !== undefined) {
          await identityIssuer.updateSubjectProfile(userId, {
            ...(update.name !== undefined ? { name: update.name } : {}),
            ...(update.image !== undefined ? { image: update.image } : {}),
          });
        }
        await profileRepo.updateProfile(userId, {
          ...(update.mobile !== undefined ? { mobile: update.mobile } : {}),
          ...(update.mobileCountry !== undefined ? { mobileCountry: update.mobileCountry } : {}),
        });
      },
    },
    imageCleanupService,
    identityIssuer,
  );
  const addressService = new AddressService(addressRepo);

  const inviterAuthority = new InviterAuthority(userRepo, staffRoster);
  const invitationService = new InvitationService(
    invitationRepository,
    userRepo,
    emailService,
    env.WEB_ORIGIN,
    inviterAuthority,
  );
  const staffRoleAssignments = new StaffRoleAssignmentService(staffRoster);
  const invitationConsumptionService = new InvitationConsumptionService(
    invitationRepository,
    new DrizzleInvitationAcceptanceUnitOfWork(db),
    inviterAuthority,
  );
  const staffInvitationAccept = new StaffInvitationAcceptService(
    userRepo,
    invitationConsumptionService,
  );

  const accountOnboardingRepository = new DrizzleAccountOnboardingRepository(db);
  const accountOnboardingService = new AccountOnboardingService(
    accountOnboardingRepository,
    invitationConsumptionService,
  );
  const accountOnboardingGate = new CachedAccountOnboardingChecker(
    accountOnboardingService,
    infra.cache,
  );

  const orgModuleGate = createOrgModuleGate(env.WEB_ORIGIN);

  const adminSuspender = new DrizzleAdminUserSuspender(db, input.sessions, {
    emailService,
    accountSuspendedSupportEmail: env.EMAIL_REPLY_TO?.trim() || "support@lax.bid",
  });
  const adminUserService = new AdminUserService(
    adminUserReader,
    staffRoleAssignments,
    adminSuspender,
    adminActivityReader,
    adminUserBidsReader,
    input.laxAdminRoles,
    adminUserKycReader,
    cachedUserSuspensionChecker,
    identityIssuer,
    identityIssuer,
  );

  return {
    userService,
    personalLegalEntityResolver,
    requireSubmissionsLegalEntityContext,
    watchlistService,
    userDashboardReadService,
    savedSearchService,
    artistWatchlistService,
    profileService,
    addressService,
    invitationService,
    invitationRepository,
    staffInvitationAccept,
    accountOnboardingService,
    accountOnboardingGate,
    orgModuleGate,
    adminUserService,
  };
}
