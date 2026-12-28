import type { RequestHandler } from "express";
import type { Role } from "@prisma/client";
import { HttpError } from "./errors.ts";

// The one list of who can do what. Each role also gets everything the role before it can do.
const member = ["post item", "save item", "claim item", "see own activity"] as const;
const staff = [...member, "decide claims", "remove any item"] as const;
const admin = [...staff, "manage accounts", "manage lists", "read audit log"] as const;

export type Action = (typeof admin)[number];

const allowed: Record<Role, readonly Action[]> = { member, staff, admin };

export function can(role: Role, action: Action) {
  return allowed[role].includes(action);
}

// Put in front of every protected route.
export function requires(action: Action): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new HttpError(401, "Please log in first.");
    if (!can(req.user.role, action)) throw new HttpError(403, "Your account cannot do this.");
    next();
  };
}
