// Makes an existing account an admin: npm run make-admin -w server -- someone@example.com
import { writeAudit } from "../src/lib/audit.ts";
import { db } from "../src/lib/db.ts";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Give the email address of an account that has already signed up.");

const user = await db.user.findUnique({ where: { email } });
if (!user) throw new Error("No account has that email. Sign up on the site first.");
await db.$transaction(async (tx) => {
  await tx.user.update({ where: { id: user.id }, data: { role: "admin" } });
  await writeAudit(tx, null, "role changed", `account ${user.id}: ${user.role} to admin, from the command line`);
});
console.log(`${email} is now an admin.`);
await db.$disconnect();
