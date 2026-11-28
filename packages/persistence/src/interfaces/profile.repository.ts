export type ProfileUpdateInput = {
  name?: string | undefined;
  /** Bid's own copy of the person's legal first and last name (auction registration). */
  firstName?: string | undefined;
  lastName?: string | undefined;
  image?: string | null | undefined;
  mobile?: string | null | undefined;
  mobileCountry?: string | null | undefined;
};

export type UserAddressRow = {
  id: string;
  userId: string;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string | null;
  postalCode: string;
  country: string;
  addressType: "shipping" | "billing" | "both";
  isDefault: boolean;
  createdAt: Date;
};

export type CreateAddressInput = {
  label: string;
  line1: string;
  line2?: string | undefined;
  city: string;
  state?: string | undefined;
  postalCode: string;
  country: string;
  addressType?: "shipping" | "billing" | "both" | undefined;
  isDefault?: boolean | undefined;
};

export type UpdateAddressInput = Partial<CreateAddressInput> & {
  isDefault?: boolean | undefined;
};

export type ProfileMeRow = {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  mobile: string | null;
  mobileCountry: string | null;
  phoneNumber: string | null;
  phoneNumberVerified: boolean;
  image: string | null;
  role: string;
  staffRole: string | null;
  emailVerified: boolean;
  emailStatus: "ok" | "bounced" | "complained";
  emailStatusChangedAt: Date | null;
  /** Target address for an in-flight dual-confirm email change, if any. */
  pendingNewEmail: string | null;
  hasSeenActingContextTooltip: boolean;
  kycStatus: "unverified" | "pending" | "approved" | "rejected";
  signupPersona: "individual" | "organisation" | null;
  termsAcceptedAt?: Date | null;
  categoryInterestsOnboardingCompletedAt?: Date | null;
  /** When set, a self-serve deletion has been requested (GDPR). */
  deletionRequestedAt: Date | null;
  /** TOTP / backup-code 2FA enabled for this account (Better Auth). */
  twoFactorEnabled: boolean;
  suspended: boolean;
  /** LAX Account's time zone choice; the zone is the device's last reading while automatic. */
  timeZoneMode: "automatic" | "fixed";
  timeZone: string | null;
};

export interface IProfileReader {
  getProfile(userId: string): Promise<ProfileMeRow | null>;
}

export interface IProfileWriter {
  updateProfile(userId: string, input: ProfileUpdateInput): Promise<void>;
}

export interface IAddressRepository {
  listByUser(userId: string): Promise<UserAddressRow[]>;
  findByIdForUser(userId: string, addressId: string): Promise<UserAddressRow | null>;
  create(userId: string, input: CreateAddressInput): Promise<UserAddressRow>;
  update(
    userId: string,
    addressId: string,
    input: UpdateAddressInput,
  ): Promise<UserAddressRow | null>;
  delete(userId: string, addressId: string): Promise<boolean>;
  setDefault(userId: string, addressId: string): Promise<void>;
}
