import "server-only";
import { notFound, redirect } from "next/navigation";
import { db } from "../db";
import { requireUser } from "../rbac";
import { getCurrentUser } from "../session";
import { faStore } from "./store";

/**
 * Who can use File Assurance: staff of a provider company, and nobody else.
 * Seekers, referrers and trades get a plain 404 so the module's existence
 * isn't revealed. Owners are provider admins, managers run audits, staff are
 * support workers who only see their own actions.
 */
export type FaRole = "ADMIN" | "MANAGER" | "WORKER";
const RANK: Record<FaRole, number> = { WORKER: 0, MANAGER: 1, ADMIN: 2 };

export async function requireFileAssurance(min: FaRole = "WORKER", next = "/provider/file-assurance") {
  const user = await requireUser(next);
  const membership = user.role === "PROVIDER" ? user.staffOf[0] : undefined;
  if (!membership) notFound();
  const role: FaRole = membership.staffRole === "OWNER" ? "ADMIN" : membership.staffRole === "MANAGER" ? "MANAGER" : "WORKER";
  if (RANK[role] < RANK[min]) notFound();
  // Admins and managers see every resident's findings, so they need two-step login.
  if (role !== "WORKER" && !user.totpEnabledAt) redirect("/security/two-step?required=1");
  return { user, role, companyId: membership.companyId, companyName: membership.company.name, store: faStore(db, membership.companyId) };
}

/** For route handlers: the same rules, returning null instead of redirecting. */
export async function fileAssuranceForApi(min: FaRole = "MANAGER") {
  const user = await getCurrentUser();
  const membership = user?.role === "PROVIDER" ? user.staffOf[0] : undefined;
  if (!user || !membership) return null;
  const role: FaRole = membership.staffRole === "OWNER" ? "ADMIN" : membership.staffRole === "MANAGER" ? "MANAGER" : "WORKER";
  if (RANK[role] < RANK[min] || (role !== "WORKER" && !user.totpEnabledAt)) return null;
  return { user, role, companyId: membership.companyId, companyName: membership.company.name, store: faStore(db, membership.companyId) };
}
