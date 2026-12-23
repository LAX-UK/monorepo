import {
  type EnvelopeCrypto,
  createEnvelopeCrypto,
  isEnvelopeSealed,
  parseAuthDekKey,
} from "@auction/identity-contracts";

export class BankSourceSealingError extends Error {
  constructor(readonly code: "key_missing" | "key_invalid" | "unreadable") {
    super(`bank_source_sealing_${code}`);
    this.name = "BankSourceSealingError";
  }
}

/**
 * Seals and opens a payment's sending account number with the AES-256-GCM envelope that already
 * protects Xero's, Zoho Books' and Identity's secrets (`createEnvelopeCrypto`, `v1:` prefix), the
 * same way `ZohoBooksTokenSealer` does. The key is its own (`BANK_SOURCE_DEK_KEY`): a key per kind
 * of secret, so one leaking does not open the other. A value that is not an envelope is refused
 * rather than returned as written, and no error carries the key or the plaintext.
 */
export class BankSourceSealer {
  private constructor(private readonly crypto: Pick<EnvelopeCrypto, "seal" | "open">) {}

  static fromKey(key: string | null | undefined): BankSourceSealer {
    const trimmed = key?.trim();
    if (!trimmed) throw new BankSourceSealingError("key_missing");
    try {
      return new BankSourceSealer(createEnvelopeCrypto(parseAuthDekKey(trimmed)));
    } catch {
      throw new BankSourceSealingError("key_invalid");
    }
  }

  seal(accountNumber: string): string {
    return this.crypto.seal(accountNumber);
  }

  open(sealed: string): string {
    if (!isEnvelopeSealed(sealed)) throw new BankSourceSealingError("unreadable");
    try {
      const opened = this.crypto.open(sealed);
      if (opened === "") throw new BankSourceSealingError("unreadable");
      return opened;
    } catch {
      throw new BankSourceSealingError("unreadable");
    }
  }
}
