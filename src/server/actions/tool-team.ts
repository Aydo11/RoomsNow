"use server";

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCompany, requireUser } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { notify, sendEmail } from "@/lib/notify";
import { escapeHtml, renderEmail } from "@/lib/email-template";
import { callerIp, LIMITS, rateLimit } from "@/lib/rate-limit";
import { createSession } from "@/lib/session";
import { findToolInvite, toolInviteHash } from "@/lib/tool-team";
import { email as emailSchema, password as passwordSchema, fieldErrors, type FormState } from "@/lib/validation";

/**
 * Support workers a provider invites to Tools & audit. They get their own login
 * and spend the provider's credits, but they're not company staff: no listings,
 * billing, enquiries or messages (see ToolMember in schema.prisma).
 */
const INVITE_DAYS = 14;
const APP_URL = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Owners and managers of the company can invite and remove support workers. */
async function requireTeamManager() {
  const { user, companyId } = await requireCompany();
  const role = user.staffOf.find((s) => s.companyId === companyId)?.staffRole;
  if (role !== "OWNER" && role !== "MANAGER") return null;
  return { user, companyId, companyName: user.staffOf.find((s) => s.companyId === companyId)!.company.name };
}

export async function inviteSupportWorkerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const team = await requireTeamManager();
  if (!team) return { ok: false, errors: { form: "Only owners and managers can invite support workers." } };
  const limit = await rateLimit(`tool-invite:${team.user.id}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limit.ok) return { ok: false, errors: { form: "You've sent a lot of invitations. Try again in an hour." } };
  const parsed = z.object({ email: emailSchema }).safeParse({ email: form.get("email") });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  const email = parsed.data.email.toLowerCase();

  const existing = await db.toolMember.findUnique({ where: { companyId_email: { companyId: team.companyId, email } }, select: { acceptedAt: true } });
  if (existing?.acceptedAt) return { ok: false, errors: { email: "They're already in your team." } };

  const token = randomBytes(32).toString("hex");
  const data = { tokenHash: toolInviteHash(token), invitedById: team.user.id, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) };
  // A fresh invitation replaces an earlier pending one to the same address.
  await db.toolMember.upsert({ where: { companyId_email: { companyId: team.companyId, email } }, create: { companyId: team.companyId, email, ...data }, update: data });

  const link = `${APP_URL()}/tools/join/${token}`;
  const inviter = `${team.user.firstName} ${team.user.lastName}`;
  try {
    await sendEmail({
      to: email,
      subject: `${inviter} invited you to use ${team.companyName}'s RoomsNow tools`,
      text: `${inviter} has invited you to use File Audit and Support Roadmap on RoomsNow with ${team.companyName}'s credits. Accept here (valid for ${INVITE_DAYS} days): ${link}`,
      html: renderEmail({
        preheader: `Use ${team.companyName}'s RoomsNow tools.`,
        heading: `Join ${escapeHtml(team.companyName)}'s tools`,
        bodyHtml: `${escapeHtml(inviter)} has invited you to use <strong>File Audit</strong> and <strong>Support Roadmap</strong> on RoomsNow. You'll have your own login and use ${escapeHtml(team.companyName)}'s credits.`,
        ctaLabel: "Accept invitation",
        ctaUrl: link,
        note: `This invitation expires in ${INVITE_DAYS} days. If you weren't expecting it, you can ignore this email.`,
      }),
    });
  } catch (error) {
    console.error("Tool team invitation email failed:", error);
  }
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (user) await notify({ userId: user.id, type: "SYSTEM", title: `You've been invited to use ${team.companyName}'s tools`, body: `${inviter} invited you to Tools & audit.`, href: `/tools/join/${token}` }).catch(() => undefined);
  await audit({ actorId: team.user.id, action: "tool_team.invited", targetType: "Company", targetId: team.companyId });
  revalidatePath("/provider/settings");
  return { ok: true, message: `Invitation sent to ${email}. You can also copy the link below and send it yourself.`, link };
}

/** Removes a support worker or cancels their invitation. Their past checks stay with the company. */
export async function removeSupportWorkerAction(form: FormData) {
  const team = await requireTeamManager();
  if (!team) return;
  const id = String(form.get("id") ?? "").slice(0, 40);
  const { count } = await db.toolMember.deleteMany({ where: { id, companyId: team.companyId } });
  if (count) await audit({ actorId: team.user.id, action: "tool_team.removed", targetType: "Company", targetId: team.companyId });
  revalidatePath("/provider/settings");
}

async function accept(inviteId: string, userId: string) {
  await db.toolMember.update({ where: { id: inviteId }, data: { userId, acceptedAt: new Date() } });
}

/** A signed-in user accepts an invitation sent to their email. */
export async function acceptToolInviteAction(token: string) {
  const user = await requireUser(`/tools/join/${token}`);
  const invite = await findToolInvite(token);
  if (!invite) return { ok: false, message: "This invitation has expired or has already been used." };
  if (user.email.toLowerCase() !== invite.email.toLowerCase()) return { ok: false, message: `This invitation was sent to ${invite.email}. Sign in with that account to accept it.` };
  if (user.staffOf.length) return { ok: false, message: "You already run a provider account, so your tools use your own company's credits. Ask them to invite a different email." };
  await accept(invite.id, user.id);
  await audit({ actorId: user.id, action: "tool_team.joined", targetType: "Company", targetId: invite.companyId });
  await notify({ userId: invite.invitedById, type: "SYSTEM", title: `${user.firstName} ${user.lastName} joined your tools team`, href: "/provider/settings#team" }).catch(() => undefined);
  redirect("/provider/tools?joined=1");
}

const joinInput = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(80),
  lastName: z.string().trim().min(1, "Enter your last name.").max(80),
  password: passwordSchema,
  terms: z.literal("on", { errorMap: () => ({ message: "Please accept the terms to continue." }) }),
});

/** Someone new creates their own account straight from the invitation. */
export async function joinToolsWithNewAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const throttle = await rateLimit(`register:${await callerIp()}`, LIMITS.register);
  if (!throttle.ok) return { ok: false, errors: { form: "Too many accounts created from here. Try again later." } };
  const invite = await findToolInvite(String(form.get("token") ?? ""));
  if (!invite) return { ok: false, errors: { form: "This invitation has expired or has already been used." } };
  const parsed = joinInput.safeParse({ firstName: form.get("firstName"), lastName: form.get("lastName"), password: form.get("password"), terms: form.get("terms") ?? "" });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  if (await db.user.findUnique({ where: { email: invite.email } })) return { ok: false, errors: { form: "An account already uses this email. Sign in to accept the invitation." } };
  const d = parsed.data;
  // The invitation link went to this inbox, so the email is already verified.
  const created = await db.user.create({
    data: {
      email: invite.email,
      passwordHash: await bcrypt.hash(d.password, 12),
      role: "PROVIDER",
      firstName: d.firstName,
      lastName: d.lastName,
      emailVerified: new Date(),
      emailVerificationRequired: false,
    },
  });
  await accept(invite.id, created.id);
  await audit({ actorId: created.id, action: "user.registered", targetType: "User", targetId: created.id, metadata: { via: "tool_team_invite" } });
  await notify({ userId: invite.invitedById, type: "SYSTEM", title: `${d.firstName} ${d.lastName} joined your tools team`, href: "/provider/settings#team" }).catch(() => undefined);
  await createSession(created.id, created.role, created.tokenVersion);
  redirect("/provider/tools?joined=1");
}
