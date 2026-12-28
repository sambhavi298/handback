import argon2 from "argon2";

// The OWASP minimum: 19 MiB of memory, 2 rounds, 1 thread.
const options = { type: argon2.argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => argon2.hash(password, options);

// Checked when the email is unknown, so the reply takes as long as for a real account.
const decoy = await hashPassword("no account has this password");

export async function checkPassword(hash: string | undefined, password: string) {
  const matches = await argon2.verify(hash ?? decoy, password);
  return hash !== undefined && matches;
}
