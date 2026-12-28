import type { Tx } from "./db.ts";

// Always called inside the same transaction as the change it describes:
// either both are saved or neither is.
export function writeAudit(tx: Tx, actorId: number | null, action: string, target: string) {
  return tx.auditLog.create({ data: { actorId, action, target } });
}
