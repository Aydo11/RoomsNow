import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";

export const toolInviteHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A pending, unexpired invitation to a provider's tools team, by the token in its link. */
export function findToolInvite(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return Promise.resolve(null);
  return db.toolMember.findFirst({
    where: { tokenHash: toolInviteHash(token), acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, email: true, companyId: true, invitedById: true, company: { select: { name: true } } },
  });
}
