import bcrypt from 'bcryptjs';

/** bcrypt cost factor (NFR-SEC-1). */
export const BCRYPT_COST = 12;

export const hashPassword = (password: string, cost = BCRYPT_COST): Promise<string> =>
  bcrypt.hash(password, cost);

/**
 * A real hash of a fixed string, compared against when the login identifier matches no user.
 * Login then costs one bcrypt comparison either way, so response time doesn't reveal whether
 * an account exists (NFR-SEC-1). Built lazily so importing this module stays cheap.
 */
let dummyHash: Promise<string> | undefined;
const getDummyHash = (): Promise<string> =>
  (dummyHash ??= bcrypt.hash('keyclashr-no-such-user', BCRYPT_COST));

/** Compares in constant time (bcrypt). A `null` hash still runs a full comparison, then fails. */
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? (await getDummyHash()));
  return hash !== null && matches;
}
