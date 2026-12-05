import type { CredentialEmailSender, EmailSender } from "@auction/auth";
import type { IdentityDatabase } from "@auction/identity-db";
import { DrizzleIdentitySubjectRepository } from "../infrastructure/drizzle-identity-subject-repository.js";
import { DrizzleKnownDeviceStore } from "../infrastructure/drizzle-known-device.store.js";
import { DrizzleSecurityEffectOutboxRepository } from "../infrastructure/drizzle-security-effect-outbox.repository.js";
import { DrizzleTrustedDeviceRepository } from "../infrastructure/drizzle-trusted-device.repository.js";
import { DurableCredentialEmail } from "../services/durable-credential-email.js";
import {
  DurableSecurityEffects,
  type SecurityEffectPorts,
} from "../services/durable-security-effects.js";
import { SecurityNoticeService } from "../services/security-notice.service.js";
import type { SecurityEffectLogger } from "../services/settle-security-effect.js";

export function createSecurityNoticeService(options: {
  db: IdentityDatabase;
  email: EmailSender;
  secureAccountUrl: string;
  cancelDeletionUrl: string;
  dataExportUrl: string;
  log: SecurityEffectLogger;
}): SecurityNoticeService {
  return new SecurityNoticeService({
    subjects: new DrizzleIdentitySubjectRepository(options.db),
    email: options.email,
    devices: new DrizzleKnownDeviceStore(options.db),
    secureAccountUrl: options.secureAccountUrl,
    cancelDeletionUrl: options.cancelDeletionUrl,
    dataExportUrl: options.dataExportUrl,
    log: options.log,
  });
}

export function createDurableSecurityEffects(options: {
  db: IdentityDatabase;
  ports: Omit<SecurityEffectPorts, "trustedDevices">;
  log: SecurityEffectLogger;
}): DurableSecurityEffects {
  return new DurableSecurityEffects(
    new DrizzleSecurityEffectOutboxRepository(options.db),
    { ...options.ports, trustedDevices: new DrizzleTrustedDeviceRepository(options.db) },
    options.log,
  );
}

export function createDurableCredentialEmail(options: {
  db: IdentityDatabase;
  email: EmailSender;
  log: SecurityEffectLogger;
}): CredentialEmailSender {
  return new DurableCredentialEmail(
    options.email,
    new DrizzleSecurityEffectOutboxRepository(options.db),
    options.log,
  );
}
