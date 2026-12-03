"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/rbac";
import { grantCredits } from "@/lib/file-assurance/credits-checkout";
import { GIFT_MAX } from "@/lib/file-assurance/credits";

const PAGE = "/admin/file-audit-credits";

const amountOf = (form: FormData) => {
  const n = Number(form.get("credits"));
  return Number.isInteger(n) && n >= 1 && n <= GIFT_MAX ? n : null;
};

/** Gives File Audit credits to one provider, or to every active provider, without a payment. */
export async function giveFaCreditsAction(form: FormData) {
  const actor = await requireAdmin();
  const credits = amountOf(form);
  const q = String(form.get("q") ?? "").slice(0, 100);
  const back = (status: string) => `${PAGE}?${new URLSearchParams({ ...(q ? { q } : {}), given: status })}`;
  if (!credits) redirect(back("invalid"));

  const all = form.get("scope") === "all";
  const companies = all
    ? await db.company.findMany({ where: { status: "ACTIVE" }, select: { id: true } })
    : await db.company.findMany({ where: { id: String(form.get("companyId") ?? "") }, select: { id: true } });
  if (!companies.length) redirect(back("none"));

  const batch = randomUUID();
  for (const c of companies) await grantCredits(c.id, credits, "admin_gift", `gift:${batch}:${c.id}`);
  await db.auditLog.create({
    data: { actorId: actor.id, action: "admin.fa_credits_given", targetType: all ? "AllProviders" : "Company", targetId: all ? null : companies[0].id, metadata: { credits, providers: companies.length, batch } },
  });
  revalidatePath(PAGE);
  redirect(back(`${credits}x${companies.length}`));
}
