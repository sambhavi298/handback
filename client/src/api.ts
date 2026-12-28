export type Role = "member" | "staff" | "admin";
export type User = { id: number; name: string; email: string; role: Role };
export type Option = { id: number; name: string; allowsPhotos?: boolean };
export type Photo = { card: string; full: string; width: number; height: number };
export type Item = {
  id: number;
  title: string;
  description: string;
  foundOn: string;
  status: "open" | "claimed" | "returned" | "archived";
  category: Option;
  place: Option;
  photos: Photo[];
};
export type OwnItem = Item & { hiddenDetail: string };
export type ClaimStatus = "waiting" | "approved" | "rejected" | "expired";
export type MyClaim = { id: number; proof: string; status: ClaimStatus; createdAt: string; pickupBy: string | null; item: Item };
export type DeskClaim = {
  id: number;
  proof: string;
  createdAt: string;
  claimant: User;
  item: OwnItem & { pickupBy: string | null };
};
export type Account = User & { isSuspended: boolean; createdAt: string };
export type AuditEntry = { id: number; action: string; target: string; createdAt: string; actor: { name: string } | null };
export type Page<T> = { items: T[]; nextCursor: number | null };
export type Session = { user: User | null; savedIds: number[] };

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

type Options = { method?: string; body?: unknown; signal?: AbortSignal; timeout?: number };

// Every call to the server goes through here, so every call has a time limit and a clear error.
export async function api<T>(path: string, { method = "GET", body, signal, timeout = 10_000 }: Options = {}): Promise<T> {
  const limit = AbortSignal.timeout(timeout);
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined || isForm ? {} : { "Content-Type": "application/json" },
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
  } catch (error) {
    if (signal?.aborted) throw error; // a newer search replaced this one
    throw new ApiError(0, limit.aborted ? "The server took too long to answer." : "We could not reach the server. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong. Please try again.", data.fields);
  return data;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
