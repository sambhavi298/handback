import { Router } from "express";
import { z } from "zod";
import { config } from "../config.ts";
import { db, isDuplicate } from "../lib/db.ts";
import { sendEmail } from "../lib/email.ts";
import { HttpError } from "../lib/errors.ts";
import { email, password, text } from "../lib/input.ts";
import { checkPassword, hashPassword } from "../lib/passwords.ts";
import { addressOf, limits, resetLimit, useLimit } from "../lib/rate-limit.ts";
import { redis } from "../lib/redis.ts";
import { endSession, hashToken, newToken, startSession } from "../lib/sessions.ts";

export const authRoutes = Router();

const RESET_SECONDS = 30 * 60;
const resetKey = (token: string) => `reset:${hashToken(token)}`;

authRoutes.post("/signup", async (req, res) => {
  const input = z.object({ name: text("Name", 1, 80), email, password }).parse(req.body);
  await useLimit(limits.signup, addressOf(req));
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await db.user.create({ data: { name: input.name, email: input.email, passwordHash } });
    await startSession(res, user.id);
    res.status(201).json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (error) {
    if (isDuplicate(error)) {
      throw new HttpError(409, "That email already has an account.", { email: "Log in or reset your password." });
    }
    throw error;
  }
});

authRoutes.post("/login", async (req, res) => {
  const input = z.object({ email, password: z.string().max(128) }).parse(req.body);
  const who = `${input.email}:${addressOf(req)}`;
  // Counted before the check, so many guesses sent at once cannot slip past.
  // A correct password clears the count, so only failures add up.
  await useLimit(limits.login, who);
  const user = await db.user.findUnique({ where: { email: input.email } });
  const correct = await checkPassword(user?.passwordHash, input.password);
  if (!user || !correct) throw new HttpError(401, "That email and password do not match.");
  if (user.isSuspended) throw new HttpError(403, "This account is suspended. Please visit the desk.");
  await resetLimit(limits.login, who);
  await startSession(res, user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

authRoutes.post("/logout", async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

// Always gives the same reply, so it cannot be used to find out who has an account.
authRoutes.post("/forgot", async (req, res) => {
  const input = z.object({ email }).parse(req.body);
  await useLimit(limits.reset, `${input.email}:${addressOf(req)}`);
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (user && !user.isSuspended) {
    const token = newToken();
    await redis.set(resetKey(token), user.id, "EX", RESET_SECONDS).catch(() => {
      throw new HttpError(503, "We could not send a reset link just now. Please try again.");
    });
    sendEmail({
      to: user.email,
      subject: "Reset your Handback password",
      text: `Hello ${user.name},\n\nChoose a new password here. The link works once and lasts 30 minutes:\n${config.PUBLIC_URL}/reset#${token}\n\nIf you did not ask for this, you can ignore this email.`,
    });
  }
  res.json({ message: "If that email has an account, a reset link is on its way." });
});

authRoutes.post("/reset", async (req, res) => {
  const input = z.object({ token: z.string().min(1).max(100), password }).parse(req.body);
  // GETDEL reads and removes the link in one step, so it works only once.
  const userId = await redis.getdel(resetKey(input.token)).catch(() => {
    throw new HttpError(503, "We could not reset your password just now. Please try again.");
  });
  if (!userId) throw new HttpError(400, "This link has expired or was already used. Ask for a new one.");
  const passwordHash = await hashPassword(input.password);
  // Logs the account out everywhere, in case someone else was using it.
  await db.$transaction([
    db.user.update({ where: { id: Number(userId) }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: Number(userId) } }),
  ]);
  res.json({ message: "Your password is changed. You can log in now." });
});
