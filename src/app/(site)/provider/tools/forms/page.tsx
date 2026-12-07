import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell } from "@/components/dashboard-shell";
import { ToolTabs } from "@/components/tool-tabs";
import { ToolIntro } from "@/components/tool-intro";
import { TOOL_GUIDES } from "@/lib/tool-guides";
import { FormFiller } from "@/components/form-filler";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { FORM_FILL_PRICE } from "@/lib/file-assurance/form-fill";
import { listTemplates } from "@/lib/file-assurance/form-templates";
import { faNav } from "../../file-assurance/nav";

export const metadata = { title: "Form Filler", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function FormFillerPage() {
  const fa = await requireFileAssurance("WORKER", "/provider/tools/forms");
  const [nav, wallet, saved] = await Promise.all([faNav(fa), fa.store.credits(londonDay()), listTemplates(fa.companyId)]);
  return (
    <DashboardShell title="Form Filler" subtitle="Upload one of your own blank forms and the resident's documents. Get the same form back, filled in, ready to check and sign." nav={nav} active="/provider/tools/forms">
      <ToolTabs active="/provider/tools/forms" />
      <ToolIntro guide={TOOL_GUIDES["forms"]} price={`${FORM_FILL_PRICE} credits a form`} />
      {!aiEnabled() && <p className="mb-5 rounded-card border border-line p-3 text-[13.5px] text-ink-soft">Form Filler isn&apos;t available yet: an Anthropic API key needs adding to the server.</p>}
      <section className="mb-5 rounded-card border border-line bg-paper-sunk/60 p-4 text-[13.5px] leading-relaxed text-ink-soft">
        <p className="font-semibold text-ink">Nothing about the resident is saved.</p>
        <p className="mt-1">Only your blank forms are kept, in My forms, if you choose to save them.</p>
        <p className="mt-1">The form and documents are virus-scanned, read in memory and deleted straight away. The details you type in step 2 never go to our AI supplier, Anthropic: they&apos;re put into the form on our server. No resident record is created.</p>
        <p className="mt-1">AI can be wrong. Check every answer against the documents before the form is signed or sent.</p>
      </section>
      <FormFiller price={FORM_FILL_PRICE} balance={fa.siteAdmin ? null : wallet.balance} worker={`${fa.user.firstName} ${fa.user.lastName}`.trim()} saved={saved} />
    </DashboardShell>
  );
}
