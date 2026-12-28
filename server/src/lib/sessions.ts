import { createHash, randomBytes } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import type { Role } from "@prisma/client";
import { db } from "./db.ts";

export type CurrentUser = { id: number; name: string; email: string; role: Role };

declare global {
  namespace Express {
    interface Request {
      user?: CurrentUser;
    }
  }
}

const COOKIE = "__Host-session";
const WEEK = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function readToken(req: Request) {
  const cookies = (req.headers.cookie ?? "").split(";").map((cookie) => cookie.trim());
  return cookies.find((cookie) => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

// The browser gets the token. The database only gets its hash,
// so a leaked database cannot be used to log in as anyone.
export async function startSession(res: Response, userId: number) {
  const token = newToken();
  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + WEEK) },
  });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: WEEK });
}

export async function endSession(req: Request, res: Response) {
  const token = readToken(req);
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  res.clearCookie(COOKIE, cookieOptions);
}

// Reads the account from the database on every request,
// so a changed role or a suspension takes effect at once.
export const loadUser: RequestHandler = async (req, _res, next) => {
  const token = readToken(req);
  if (token) {
    const session = await db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (session && session.expiresAt > new Date() && !session.user.isSuspended) {
      const { id, name, email, role } = session.user;
      req.user = { id, name, email, role };
    }
  }
  next();
};
