import "server-only";
import { notFound } from "next/navigation";
import { db } from "../db";
import { requireUser } from "../rbac";
import { getCurrentUser } from "../session";
import { hasAdminPermission } from "../admin-permissions";
import { ADMIN_WORKSPACE, faStore } from "./store";

/**
 * Who uses Tools & audit, and whose credits they spend:
 * - provider staff use their company's workspace (owners are ADMIN, managers MANAGER, staff WORKER);
 * - support workers a provider invited (ToolMember) use that company's workspace as WORKER;
 * - site admins share one RoomsNow workspace, free;
 * - anyone else signed in gets a personal workspace with their own credits.
 * Workers run tools and see only the checks they ran; they can't buy credits or change settings.
 */
export type FaRole = "ADMIN" | "MANAGER" | "WORKER";
export type FaKind = "provider" | "team" | "admin" | "personal";
const RANK: Record<FaRole, number> = { WORKER: 0, MANAGER: 1, ADMIN: 2 };

/** Personal workspaces are keyed by user so they never collide with a company id. */
export const personalWorkspace = (userId: string) => `user:${userId}`;

type FaUser = { id: string; firstName: string; lastName: string; role: string; adminPermissions: string[]; totpEnabledAt: Date | null; staffOf: { staffRole: string; companyId: string; company: { name: string } }[] };
async function workspace(user: FaUser): Promise<{ role: FaRole; kind: FaKind; companyId: string; companyName: string; siteAdmin: boolean }> {
  const membership = user.role === "PROVIDER" ? user.staffOf[0] : undefined;
  if (membership) {
    const role: FaRole = membership.staffRole === "OWNER" ? "ADMIN" : membership.staffRole === "MANAGER" ? "MANAGER" : "WORKER";
    return { role, kind: "provider", companyId: membership.companyId, companyName: membership.company.name, siteAdmin: false };
  }
  if (hasAdminPermission(user)) return { role: "ADMIN", kind: "admin", companyId: ADMIN_WORKSPACE, companyName: "RoomsNow", siteAdmin: true };
  const team = await toolTeamOf(user.id);
  if (team) return { role: "WORKER", kind: "team", companyId: team.companyId, companyName: team.company.name, siteAdmin: false };
  return { role: "ADMIN", kind: "personal", companyId: personalWorkspace(user.id), companyName: `${user.firstName} ${user.lastName}`.trim() || "My workspace", siteAdmin: false };
}

/** The provider team a support worker joined, if any (the earliest, if several). */
export function toolTeamOf(userId: string) {
  return db.toolMember.findFirst({ where: { userId, acceptedAt: { not: null } }, orderBy: { acceptedAt: "asc" }, select: { companyId: true, company: { select: { name: true } } } });
}

const withStore = <T extends { companyId: string; role: FaRole; kind: FaKind }>(ws: T) => ({
  ...ws,
  store: faStore(db, ws.companyId),
});

export async function requireFileAssurance(min: FaRole = "WORKER", next = "/provider/file-assurance") {
  const user = await requireUser(next);
  const ws = await workspace(user);
  if (RANK[ws.role] < RANK[min]) notFound();
  return { user, ...withStore(ws) };
}

/** Workers only see the checks they ran themselves. */
export const canSeeRun = (fa: { role: FaRole; user: { id: string } }, run: { createdById: string }) => fa.role !== "WORKER" || run.createdById === fa.user.id;

/** For route handlers: the same rules, returning null instead of redirecting. */
export async function fileAssuranceForApi(min: FaRole = "MANAGER") {
  const user = await getCurrentUser();
  if (!user) return null;
  const ws = await workspace(user);
  if (RANK[ws.role] < RANK[min]) return null;
  return { user, ...withStore(ws) };
}
