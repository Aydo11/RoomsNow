import "server-only";
import { db } from "../db";
import { readForm } from "./form-fill";
import { readTemplate } from "./read-uploads";

/**
 * "My forms": a provider's own blank Word forms, saved once for Form Filler
 * (the Dawson SD01–SD10 pack, Windrush WR-1–WR-23...). Blank forms only:
 * nothing about a resident is ever saved here.
 */

export const MAX_TEMPLATES = 80;
const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;

export type SavedForm = { id: string; name: string; size: number; createdAt: string };

export async function listTemplates(companyId: string): Promise<SavedForm[]> {
  const rows = await db.faFormTemplate.findMany({ where: { companyId }, select: { id: true, name: true, size: true, createdAt: true }, orderBy: { name: "asc" } });
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

/** Saves blank forms after the same checks as a one-off upload; a form with the same name is replaced. */
export async function saveTemplates(companyId: string, userId: string, files: File[]) {
  const saved: string[] = [];
  const problems: string[] = [];
  let count = await db.faFormTemplate.count({ where: { companyId } });
  for (const file of files.slice(0, 30)) {
    if (file.size > MAX_TEMPLATE_BYTES) {
      problems.push(`${file.name}: over 5MB, so it can't be saved. You can still upload it for one form.`);
      continue;
    }
    const t = await readTemplate(file);
    if ("error" in t) {
      problems.push(`${file.name}: ${t.error}`);
      continue;
    }
    try {
      if (!readForm(t.data).slots.length) throw new Error("no blanks");
    } catch {
      problems.push(`${t.name}: we couldn't find any blanks to fill in it.`);
      continue;
    }
    const name = t.name.replace(/\.docx$/i, "").slice(0, 120);
    const old = await db.faFormTemplate.findFirst({ where: { companyId, name }, select: { id: true } });
    if (!old && count >= MAX_TEMPLATES) {
      problems.push(`${name}: you have ${MAX_TEMPLATES} saved forms. Delete one first.`);
      continue;
    }
    const data = { companyId, name, data: t.data, size: t.data.length, createdById: userId };
    if (old) await db.faFormTemplate.update({ where: { id: old.id }, data });
    else {
      await db.faFormTemplate.create({ data });
      count++;
    }
    saved.push(name);
  }
  return { saved, problems };
}

export async function deleteTemplate(companyId: string, id: string, userId: string, manager: boolean) {
  const { count } = await db.faFormTemplate.deleteMany({ where: { id, companyId, ...(!manager && { createdById: userId }) } });
  return count > 0;
}

/**
 * The blank form for a fill or a download: a saved one (`templateId`, this
 * workspace only) or a one-off upload (`template`).
 */
export async function templateFrom(form: FormData, companyId: string): Promise<{ data: Buffer; name: string } | { error: string; status: number }> {
  const id = String(form.get("templateId") ?? "");
  if (!id) return readTemplate(form.get("template"));
  const t = await db.faFormTemplate.findFirst({ where: { id, companyId }, select: { name: true, data: true } });
  return t ? { data: Buffer.from(t.data), name: `${t.name}.docx` } : { error: "That saved form has been deleted. Pick another.", status: 404 };
}
