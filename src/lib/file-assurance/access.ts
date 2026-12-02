import "server-only";
import { notFound, redirect } from "next/navigation";
import { db } from "../db";
import { requireUser } from "../rbac";
import { getCurrentUser } from "../session";
import { hasAdminPermission } from "../admin-permissions";
import { ADMIN_WORKSPACE, faStore } from "./store";

/**
 * Who can use File Assurance: staff of a provider company, and nobody else.
 * Seekers, referrers and trades get a plain 404 so the module's existence
 * isn't revealed. Owners are provider admins, managers run audits, staff are
 * support workers who only see their own actions.
 */
export type FaRole = "ADMIN" | "MANAGER" | "WORKER";
const RANK: Record<FaRole, number> = { WORKER: 0, MANAGER: 1, ADMIN: 2 };

// Site admins with full access get one shared RoomsNow workspace of their own (no provider's data).

type FaUser = { role: string; adminPermissions: string[]; totpEnabledAt: Date | null; staffOf: { staffRole: string; companyId: string; company: { name: string } }[] };
function workspace(user: FaUser) {
  const membership = user.role === "PROVIDER" ? user.staffOf[0] : undefined;
  if (membership) {
    const role: FaRole = membership.staffRole === "OWNER" ? "ADMIN" : membership.staffRole === "MANAGER" ? "MANAGER" : "WORKER";
    return { role, companyId: membership.companyId, companyName: membership.company.name, siteAdmin: false };
  }
  if (hasAdminPermission(user)) return { role: "ADMIN" as FaRole, companyId: ADMIN_WORKSPACE, companyName: "RoomsNow", siteAdmin: true };
  return null;
}

export async function requireFileAssurance(min: FaRole = "WORKER", next = "/provider/file-assurance") {
  const user = await requireUser(next);
  const ws = workspace(user);
  if (!ws || RANK[ws.role] < RANK[min]) notFound();
  // Admins and managers see every resident's findings, so they need two-step login.
  if (ws.role !== "WORKER" && !user.totpEnabledAt) redirect("/security/two-step?required=1");
  return { user, ...ws, store: faStore(db, ws.companyId) };
}

/** For route handlers: the same rules, returning null instead of redirecting. */
export async function fileAssuranceForApi(min: FaRole = "MANAGER") {
  const user = await getCurrentUser();
  const ws = user ? workspace(user) : null;
  if (!user || !ws || RANK[ws.role] < RANK[min] || (ws.role !== "WORKER" && !user.totpEnabledAt)) return null;
  return { user, ...ws, store: faStore(db, ws.companyId) };
}
