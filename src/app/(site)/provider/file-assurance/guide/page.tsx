import Link from "next/link";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { FREE_MAX_FILES, MAX_PRICE, TIERS } from "@/lib/file-assurance/credits";
import { DashboardShell } from "@/components/dashboard-shell";
import { FaPrivacyNote, FaTabs } from "@/components/file-assurance-ui";
import { faNav } from "../nav";

export const metadata = { title: "How to use File Audit", robots: { index: false } };

type Step = { title: string; body: string[]; tip?: string };

const STEPS: Step[] = [
  {
    title: "Get the records together",
    body: [
      "Export each resident's support notes and STAR / risk assessment from your records system (RMS exports work as they are), and gather their Word or PDF documents: support plan, needs assessment, licence, referral form, intro pack, exit form.",
      "Put each resident's files in a folder named after them, and each house in its own folder, then zip the lot. Or name each file with the resident's name, e.g. \"John Smith risk assessment.docx\".",
    ],
    tip: "Example: 82 Cherry Orchard Road › John Smith › support notes.csv, risk assessment.docx, licence.pdf",
  },
  {
    title: "Drop the files into the machine",
    body: [
      "On the Overview tab, drag the files or the zip onto the hopper, or tap it to choose them. Scans and photos are read automatically.",
      "The machine weighs the batch: it lists the residents it found with a file count for each, and any file it couldn't match to anyone.",
    ],
    tip: "Check the list. If someone appears twice under different spellings, rename the files to match and drop them in again, otherwise they're checked and charged twice. Unmatched files aren't checked.",
  },
  {
    title: "Pick how deep",
    body: [
      `${TIERS.OVERSIGHT.label}: ${TIERS.OVERSIGHT.blurb} Good for a quick weekly check.`,
      `${TIERS.MILD.label.replace(" audit", "")}: ${TIERS.MILD.blurb}`,
      `${TIERS.INTENSE.label.replace(" audit", "")}: ${TIERS.INTENSE.blurb} Use this before records go to a council, housing association or Housing Benefit.`,
      "The exact price in credits shows on each option before you run, and it's what you pay.",
    ],
  },
  {
    title: "Add the action plan (optional)",
    body: [
      "Switch on the action plan to get a next step for every finding, a PDF plan for each resident and each support worker, and tasks on the Actions tab with due dates.",
    ],
  },
  {
    title: "Add the request details (optional)",
    body: [
      "Open \"Request details\" and fill in who asked for the records, the request date, the due date and the claim period. The machine then flags anything written after the request and any gaps in the claim period.",
    ],
  },
  {
    title: "Pull the lever",
    body: [
      "The machine scans for viruses, reads the files, runs the checks and, for Mild and Intense, reads the notes in depth. The screen shows what it's doing and a timer. In-depth checks take 1 to 4 minutes; keep the page open.",
      "If you don't have enough credits, the check is saved as locked: you still see how many files are MAJOR, HIGH, MEDIUM and OK, and you can unlock it or buy credits.",
    ],
  },
  {
    title: "Read the report",
    body: [
      "Open the report from the ticket. Each resident gets a rating (MAJOR, HIGH, MEDIUM or OK), the findings with dates, and on Intense a full review of their notes and risk assessment.",
      "Download the manager summary, each resident's plan and each support worker's plan as PDFs, email workers their tasks, or save everything to Google Drive or OneDrive.",
    ],
    tip: "Never change or re-date existing records. Anything late is added as a new LATE ENTRY note, and gaps are explained in a dated manager note.",
  },
  {
    title: "Work through the actions",
    body: [
      "The Actions tab groups tasks by support worker. Open a worker to see their residents, what to do, and their plan PDF. Record what was done and mark each task done.",
      "Run the check again once the actions are done: the next summary shows what changed since the last one.",
    ],
  },
  {
    title: "Find past reports",
    body: ["The Files tab keeps every report by date or by resident, with a search box."],
  },
];

export default async function GuidePage() {
  const fa = await requireFileAssurance("WORKER");
  const nav = await faNav(fa);
  return (
    <DashboardShell title="How to use File Audit" subtitle="Check your residents' records before anyone else does, step by step." nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/guide" />
      <ol className="grid max-w-3xl gap-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="card flex gap-4 p-5">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-pine text-[15px] font-bold text-white">{i + 1}</span>
            <div className="min-w-0 space-y-2">
              <h2 className="text-[17px] font-semibold">{s.title}</h2>
              {s.body.map((p) => <p key={p} className="text-[14.5px] leading-relaxed text-ink-soft">{p}</p>)}
              {s.tip && <p className="rounded-[10px] bg-pine-light/60 px-3 py-2 text-[13.5px] text-pine-dark">{s.tip}</p>}
            </div>
          </li>
        ))}
      </ol>

      <section className="card mt-6 max-w-3xl p-5">
        <h2 className="text-[17px] font-semibold">Credits and free checks</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14.5px] text-ink-soft">
          <li>The price depends on what&apos;s in the files: residents, notes, risk entries, documents and words.</li>
          <li>One resident's whole file never costs more than {MAX_PRICE} credits, however many years it covers.</li>
          <li>Every day you can run 2 free Mild or 2 free Oversight checks of up to {FREE_MAX_FILES} files each, without the action plan. Intense is never free.</li>
          <li>Credits don&apos;t expire. <Link href="/provider/file-assurance/credits" className="font-semibold text-pine-dark underline">See prices and buy credits</Link>.</li>
        </ul>
      </section>

      <div className="mt-6 max-w-3xl"><FaPrivacyNote /></div>

      <p className="mt-6"><Link href="/provider/file-assurance" className="btn-primary">Go to the audit machine</Link></p>
    </DashboardShell>
  );
}
