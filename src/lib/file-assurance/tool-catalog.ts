import { FREE_DAILY, MAX_PRICE } from "./credits";
import { ROADMAP_PRICE } from "./roadmap";
import { FORM_FILL_PRICE } from "./form-fill";
import { DOC_TOOLS } from "./doc-tools";

/**
 * Every Tools & audit tool in one list, grouped into three jobs, so the hub,
 * the public /tools page, the tool switcher and the menus all agree.
 */
export type ToolCategory = "check" | "write" | "plan";
export type ToolEntry = { href: string; name: string; tag: string; blurb: string; price: string; icon: string; category: ToolCategory };

export const TOOL_CATEGORIES: { id: ToolCategory; name: string; blurb: string }[] = [
  { id: "check", name: "Check & audit", blurb: "Catch the gaps before a council, reviewer or referrer does." },
  { id: "write", name: "Write & fill", blurb: "Turn rough notes and documents into finished paperwork." },
  { id: "plan", name: "Plan support", blurb: "Plan each week's sessions and the road to move-on." },
];

const DOC: Record<string, { icon: string; category: ToolCategory; per: string }> = {
  referral: { icon: "M9 11l2 2 4-4M4 4h16v12H8l-4 4z", category: "check", per: "resident" },
  evidence: { icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4", category: "write", per: "resident" },
  incident: { icon: "M12 3l9 16H3zM12 10v4M12 17h.01", category: "write", per: "report" },
  "move-on": { icon: "M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10M17 4l3 3", category: "plan", per: "resident" },
  policies: { icon: "M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h3", category: "check", per: "check" },
};

export const TOOLS: ToolEntry[] = [
  {
    href: "/provider/file-assurance",
    name: "File Audit",
    tag: "Audit machine",
    blurb: "Check support notes, risk assessments and support plans the way a council or Housing Benefit reviewer would. Get a rating for every resident and an action plan for each worker.",
    price: `${FREE_DAILY.OVERSIGHT} free a day, then up to ${MAX_PRICE} credits a resident`,
    icon: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 14l2 2 4-4",
    category: "check",
  },
  {
    href: "/provider/tools/roadmap",
    name: "Support Roadmap",
    tag: "Roadmap machine",
    blurb: "Turn a resident's risk assessment and support plan into weekly session guides: what to do, what to say, what to watch for, and a session note that passes File Audit.",
    price: `${ROADMAP_PRICE[4]} to ${ROADMAP_PRICE[12]} credits by length, half price to update`,
    icon: "M4 20c4-1 4-6 8-7s4-6 8-7M4 20h3M17 6h3M9 13h.01M15 9h.01",
    category: "plan",
  },
  {
    href: "/provider/tools/forms",
    name: "Form Filler",
    tag: "Form machine",
    blurb: "Upload one of your own blank Word forms and the resident's documents. Get the same form back filled in, ready to check and sign.",
    price: `${FORM_FILL_PRICE} credits a form`,
    icon: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
    category: "write",
  },
  ...DOC_TOOLS.map((t) => ({
    href: `/provider/tools/${t.slug}`,
    name: t.name,
    tag: t.tag,
    blurb: t.blurb,
    price: `${t.price} credits a ${DOC[t.slug]?.per ?? "check"}`,
    icon: DOC[t.slug]?.icon ?? "M5 4h14v16H5z",
    category: DOC[t.slug]?.category ?? "check",
  })),
];

export const toolsIn = (category: ToolCategory) => TOOLS.filter((t) => t.category === category);
