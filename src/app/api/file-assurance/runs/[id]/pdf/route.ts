import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "@/lib/file-assurance/report-pdf";
import { compareRuns, type RunResult } from "@/lib/file-assurance/run";
import { accessOf } from "@/lib/file-assurance/credits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Builds a File Audit PDF on demand and streams it to the provider. The
 * PDF isn't stored anywhere on RoomsNow. Workers can only download their own
 * action plan.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const run = await fa.store.getRun(id);
  if (!run) return new Response("Not found", { status: 404 });
  // Workers get only their own action plan, unless they ran this check themselves.
  const limited = fa.role === "WORKER" && run.createdById !== fa.user.id;
  const result = run.result as unknown as RunResult;
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "summary";
  // Locked checks have no reports; worker and resident plans come with the action plan.
  const access = accessOf(result);
  if (access.locked || (kind !== "summary" && !access.plan)) return new Response("Unlock this check to download its reports.", { status: 402 });
  const date = new Date();
  const settings = await fa.store.settings();

  let pdf: Buffer | null = null;
  let fileName = "File Audit.pdf";
  if (kind === "worker") {
    const worker = url.searchParams.get("worker") ?? "";
    if (limited && settings.workerUsers[worker] !== fa.user.id) return new Response("Not found", { status: 404 });
    if (!result.residents.some((r) => r.worker === worker)) return new Response("Not found", { status: 404 });
    const out = workerPlanPdf(result, worker, { company: fa.companyName, date, replyTo: settings.replyTo, deadline: new Date(date.getTime() + 5 * 86_400_000) });
    [pdf, fileName] = [out.pdf, out.fileName];
  } else if (limited) {
    return new Response("Not found", { status: 404 });
  } else if (kind === "resident") {
    const ref = url.searchParams.get("ref") ?? "";
    pdf = residentPlanPdf(result, ref, { company: fa.companyName, date, signedOff: run.signedOffAt ? { by: "a manager", at: run.signedOffAt } : null });
    const r = result.residents.find((x) => x.ref === ref);
    fileName = `${r?.rating === "MAJOR" ? "MAJOR - " : ""}Resident plan - ${r?.initials ?? ref}.pdf`;
  } else {
    const prev = await fa.store.previousRun(run.createdAt);
    pdf = managerSummaryPdf(result, { company: fa.companyName, date, aiSummary: run.aiSummary, changes: prev ? compareRuns(prev.result as unknown as RunResult, result) : undefined });
    fileName = `File Audit summary ${date.toISOString().slice(0, 10)}.pdf`;
  }
  if (!pdf) return new Response("Not found", { status: 404 });
  await fa.store.audit(fa.user.id, "report.exported", { runId: id, kind, worker: url.searchParams.get("worker"), ref: url.searchParams.get("ref") });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\w .()-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
