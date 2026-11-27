import type { Database } from "@auction/db";
import { bidIdentityDirectory, bidUserProfile } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { writeBidUserProfile } from "../bid-user-profile-sync.js";
import type {
  IProfileReader,
  IProfileWriter,
  ProfileMeRow,
  ProfileUpdateInput,
} from "../interfaces/profile.repository.js";

export class DrizzleProfileRepository implements IProfileReader, IProfileWriter {
  constructor(private readonly db: Database) {}

  async getProfile(userId: string): Promise<ProfileMeRow | null> {
    const [row] = await this.db
      .select({
        id: bidIdentityDirectory.subjectId,
        email: bidIdentityDirectory.email,
        name: bidIdentityDirectory.name,
        firstName: bidUserProfile.firstName,
        lastName: bidUserProfile.lastName,
        mobile: bidUserProfile.mobile,
        mobileCountry: bidUserProfile.mobileCountry,
        phoneNumber: bidIdentityDirectory.phone,
        image: bidIdentityDirectory.image,
        role: bidUserProfile.role,
        staffRole: bidUserProfile.staffRole,
        emailVerified: bidIdentityDirectory.emailVerified,
        emailStatus: bidUserProfile.emailStatus,
        emailStatusChangedAt: bidUserProfile.emailStatusChangedAt,
        hasSeenActingContextTooltip: bidUserProfile.hasSeenActingContextTooltip,
        kycStatus: bidUserProfile.kycStatus,
        signupPersona: bidUserProfile.signupPersona,
        termsAcceptedAt: bidUserProfile.termsAcceptedAt,
        categoryInterestsOnboardingCompletedAt:
          bidUserProfile.categoryInterestsOnboardingCompletedAt,
        deletionRequestedAt: bidIdentityDirectory.deletionRequestedAt,
        suspendedAt: bidUserProfile.suspendedAt,
        timeZoneMode: bidIdentityDirectory.timeZoneMode,
        timeZone: bidIdentityDirectory.timeZone,
      })
      .from(bidIdentityDirectory)
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, bidIdentityDirectory.subjectId))
      .where(eq(bidIdentityDirectory.subjectId, userId))
      .limit(1);
    if (!row) return null;
    const persona =
      row.signupPersona === "individual" || row.signupPersona === "organisation"
        ? row.signupPersona
        : null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      firstName: row.firstName ?? null,
      lastName: row.lastName ?? null,
      mobile: row.mobile ?? null,
      mobileCountry: row.mobileCountry ?? null,
      phoneNumber: row.phoneNumber ?? null,
      phoneNumberVerified: false,
      image: row.image ?? null,
      role: row.role ?? "client",
      staffRole: row.staffRole ?? null,
      emailVerified: row.emailVerified,
      emailStatus: (row.emailStatus ?? "ok") as "ok" | "bounced" | "complained",
      emailStatusChangedAt: row.emailStatusChangedAt,
      pendingNewEmail: null,
      hasSeenActingContextTooltip: row.hasSeenActingContextTooltip ?? false,
      kycStatus: row.kycStatus ?? "unverified",
      signupPersona: persona,
      termsAcceptedAt: row.termsAcceptedAt ?? null,
      categoryInterestsOnboardingCompletedAt: row.categoryInterestsOnboardingCompletedAt ?? null,
      deletionRequestedAt: row.deletionRequestedAt ?? null,
      twoFactorEnabled: false,
      suspended: row.suspendedAt != null,
      timeZoneMode: row.timeZoneMode,
      timeZone: row.timeZone ?? null,
    };
  }

  async updateProfile(userId: string, input: ProfileUpdateInput): Promise<void> {
    const patch = {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
      ...(input.mobileCountry !== undefined ? { mobileCountry: input.mobileCountry } : {}),
    };
    if (Object.keys(patch).length > 0) {
      await this.db.transaction(async (tx) => {
        await writeBidUserProfile(tx, userId, patch);
      });
    }
  }
}
