import type { NavIcon, NavItem } from "@/components/dashboard-shell";
import { TOOLS } from "@/lib/file-assurance/tool-catalog";

const ICON: Record<string, NavIcon> = {
  "/provider/file-assurance": "audit",
  "/provider/tools/roadmap": "calendar",
  "/provider/tools/forms": "sparkle",
  "/provider/tools/referral": "referral",
  "/provider/tools/evidence": "shield",
  "/provider/tools/incident": "bolt",
  "/provider/tools/move-on": "home",
  "/provider/tools/policies": "badge",
};

/** Every tool as menu links; `group` folds them under one heading in the provider menu. */
export const toolNavItems = (group?: string): NavItem[] => [
  { group, href: "/provider/tools", label: "All tools", icon: "tools" },
  ...TOOLS.map((t) => ({ group, href: t.href, label: t.name, icon: ICON[t.href] ?? "audit" })),
];
