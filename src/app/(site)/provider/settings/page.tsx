import { db } from "@/lib/db";
import { requireCompany } from "@/lib/rbac";
import { DashboardShell } from "@/components/dashboard-shell";
import { CompanyForm, VerificationForm } from "@/components/company-forms";
import { providerNav } from "../nav";
import { shortDate } from "@/lib/format";
import { SoundSetting } from "@/components/sound-setting";
import { AppSettings } from "@/components/app-install";
import { vapidPublicKey } from "@/lib/web-push";
import { WeeklySummarySetting } from "@/components/weekly-summary-setting";
import { planLimits } from "@/lib/billing";
import { whatsappAccess } from "@/lib/whatsapp-access";
import { InviteSupportWorkerForm } from "@/components/tool-team";
import { removeSupportWorkerAction } from "@/server/actions/tool-team";

export const metadata = { title: "Company profile" };
export const dynamic = "force-dynamic";

export default async function ProviderSettingsPage() {
  const { user, companyId } = await requireCompany();
  const canInvite = ["OWNER", "MANAGER"].includes(user.staffOf.find((s) => s.companyId === companyId)?.staffRole ?? "");
  const [nav, company, verification, limits] = await Promise.all([
    providerNav(companyId),
    db.company.findUniqueOrThrow({
      where: { id: companyId },
      include: {
        staff: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
        toolMembers: { orderBy: { createdAt: "asc" }, select: { id: true, email: true, acceptedAt: true, expiresAt: true, user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    db.verificationRequest.findFirst({
      where: { companyId },
      orderBy: { createdAt: "desc" },
    }),
    planLimits(companyId),
  ]);
  const whatsapp = whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company);

  const REMINDER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
  const insuranceExpiresAt = verification?.insuranceExpiresAt;
  const insuranceStatus: "ok" | "soon" | "expired" = !insuranceExpiresAt
    ? "ok"
    : insuranceExpiresAt.getTime() <= Date.now()
      ? "expired"
      : insuranceExpiresAt.getTime() <= Date.now() + REMINDER_WINDOW_MS
        ? "soon"
        : "ok";

  return (
    <DashboardShell
      title="Company profile"
      subtitle="This is what people see on your provider page."
      nav={nav}
      active="/provider/settings"
    >
      <CompanyForm
        whatsappAccess={whatsapp.reason}
        company={{
          name: company.name,
          pendingName: company.pendingName,
          tradingName: company.tradingName ?? "",
          registrationNumber: company.registrationNumber ?? "",
          email: company.email,
          phone: company.phone ?? "",
          whatsappEnabled: company.whatsappEnabled,
          whatsappNumber: company.whatsappNumber ? `+${company.whatsappNumber}` : "",
          website: company.website ?? "",
          addressLine1: company.addressLine1 ?? "",
          addressLine2: company.addressLine2 ?? "",
          city: company.city ?? "",
          postcode: company.postcode ?? "",
          orgType: company.orgType,
          about: company.about ?? "",
          operatingAreas: company.operatingAreas,
          supportTypes: company.supportTypes,
          logoUrl: company.logoUrl,
          bannerUrl: company.bannerUrl,
          socialLinks: Array.isArray(company.socialLinks)
            ? (company.socialLinks as { platform: string; url: string }[])
            : [],
        }}
      />

      <section id="verification" className="card mt-6 scroll-mt-24 p-6">
        <h2 className="text-[20px]">Provider due diligence and verification</h2>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-ink-soft">
          Submit evidence of your legal identity, insurance, governance and safeguarding arrangements.
          Our team records each check before adding a verified badge. The badge is a RoomsNow identity
          and evidence check, not a regulator&apos;s inspection, licence or endorsement.
        </p>

        {company.verification === "APPROVED" && insuranceStatus !== "ok" ? (
          <div className="mt-4">
            <p className="mb-4 rounded-[10px] bg-clay-light px-4 py-3 text-[14px] text-clay">
              {insuranceStatus === "expired"
                ? `The insurance evidence behind your verified badge expired on ${shortDate(verification!.insuranceExpiresAt!)}. Submit current evidence to keep the badge accurate.`
                : `The insurance evidence behind your verified badge expires on ${shortDate(verification!.insuranceExpiresAt!)}. Submit renewed evidence before then to keep it current.`}
            </p>
            <VerificationForm />
          </div>
        ) : company.verification === "APPROVED" ? (
          <p className="mt-3 text-[15px] text-pine-dark">
            Verified{company.verifiedAt ? ` on ${shortDate(company.verifiedAt)}` : ""}.
          </p>
        ) : verification?.status === "PENDING" ? (
          <p className="mt-3 text-[15px] text-ink-soft">
            Submitted {shortDate(verification.createdAt)} — waiting on our review.
          </p>
        ) : (
          <div className="mt-4">
            {verification?.status === "REJECTED" && verification.reviewNote && (
              <p className="mb-4 rounded-[10px] bg-clay-light px-4 py-3 text-[14px] text-clay">
                Last request wasn&apos;t approved: {verification.reviewNote}
              </p>
            )}
            <VerificationForm />
          </div>
        )}
      </section>

      <section id="team" className="card mt-6 scroll-mt-24 p-6">
        <h2 className="text-[20px]">Team</h2>
        <ul className="mt-3 divide-y divide-line">
          {company.staff.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="text-[15px]">
                  {member.user.firstName} {member.user.lastName}
                </p>
                <p className="text-[13px] text-ink-faint">{member.user.email}</p>
              </div>
              <span className="chip capitalize">{member.staffRole.toLowerCase()}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-6 text-[17px] font-semibold">Support workers</h3>
        <p className="mt-1 text-[13.5px] text-ink-soft">Support workers get their own login to Tools &amp; audit (File Audit and Support Roadmap) and use your credits. They see only the checks they run and their own actions. They can&apos;t see your adverts, enquiries, messages or billing, or buy credits.</p>
        {company.toolMembers.length > 0 && (
          <ul className="mt-3 divide-y divide-line">
            {company.toolMembers.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-[15px]">{m.user ? `${m.user.firstName} ${m.user.lastName}` : m.email}</p>
                  <p className="text-[13px] text-ink-faint">{m.user ? m.email : m.expiresAt < new Date() ? "Invitation expired" : `Invited, waiting for them to accept (until ${shortDate(m.expiresAt)})`}</p>
                </div>
                {canInvite && (
                  <form action={removeSupportWorkerAction}>
                    <input type="hidden" name="id" value={m.id} />
                    <button className="btn-ghost py-1.5 text-[13px]">{m.acceptedAt ? "Remove" : "Cancel invite"}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {canInvite ? <div className="mt-4"><InviteSupportWorkerForm /></div> : <p className="mt-3 text-[13px] text-ink-faint">Ask an owner or manager to invite support workers.</p>}
      </section>

      <WeeklySummarySetting initial={company.weeklySummary} email={company.email} />
      <AppSettings vapidKey={vapidPublicKey()} />
      <SoundSetting />
    </DashboardShell>
  );
}
