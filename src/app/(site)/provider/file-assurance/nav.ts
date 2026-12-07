import type { NavItem } from "@/components/dashboard-shell";
import { adminNav } from "../../admin/nav";
import { providerNav } from "../nav";

/** Just the tools, for invited support workers and personal workspaces (no provider dashboard). */
const toolsNav: NavItem[] = [
  { href: "/provider/tools", label: "Tools & audit", icon: "tools" },
  { href: "/provider/file-assurance", label: "File Audit", icon: "audit" },
  { href: "/provider/tools/roadmap", label: "Support Roadmap", icon: "calendar" },
  { href: "/messages", label: "Messages", icon: "chat" },
];

/** Site admins see the admin menu here; provider staff see theirs; everyone else just the tools. */
export const faNav = async (fa: { siteAdmin: boolean; kind: string; companyId: string }): Promise<NavItem[]> =>
  fa.siteAdmin ? adminNav() : fa.kind === "provider" ? providerNav(fa.companyId) : toolsNav;
