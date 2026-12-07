import { db } from "@/lib/db";
import type { NavItem } from "@/components/dashboard-shell";

export async function providerNav(companyId: string): Promise<NavItem[]> {
  const [requests, referrals, sharedClients, viewingsToConfirm, reviewsToAnswer] = await Promise.all([
    db.accommodationRequest.count({
      where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } },
    }),
    db.referral.count({
      where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } },
    }),
    db.clientShare.count({ where: { companyId, revokedAt: null } }),
    db.viewing.count({ where: { listing: { companyId }, status: "PROPOSED" } }),
    db.residentReview.count({ where: { companyId, hiddenAt: null, providerReply: null } }),
  ]);

  const W = "Network", L = "Listings", E = "Enquiries", G = "Grow", C = "Compliance", A = "Account";
  return [
    { href: "/provider", label: "Dashboard", icon: "home" },
    { href: "/provider/tools", label: "Tools & audit", icon: "tools" },
    { href: "/provider/file-assurance", label: "File Audit", icon: "audit" },
    { href: "/provider/tools/roadmap", label: "Support Roadmap", icon: "calendar" },
    { href: "/provider/tools/forms", label: "Form Filler", icon: "sparkle" },
    { href: "/messages", label: "Messages", icon: "chat" },
    { group: L, href: "/provider/adverts", label: "My adverts", icon: "advert" },
    { group: L, href: "/provider/rooms", label: "Rooms", icon: "bed" },
    { group: L, href: "/provider/stories", label: "Stories", icon: "story" },
    { group: E, href: "/provider/requests", label: "Requests", badge: requests || undefined, icon: "inbox" },
    { group: E, href: "/provider/referrals", label: "Referrals", badge: referrals || undefined, icon: "referral" },
    { group: E, href: "/provider/viewings", label: "Viewings", badge: viewingsToConfirm || undefined, icon: "calendar" },
    { group: E, href: "/provider/clients", label: "Shared profiles", badge: sharedClients || undefined, icon: "share" },
    { group: E, href: "/provider/reviews", label: "Reviews", badge: reviewsToAnswer || undefined, icon: "star" },
    { group: W, href: "/people", label: "Find people", icon: "people" },
    { group: W, href: "/services", label: "Provider Services", icon: "tools" },
    { group: C, href: "/provider/accreditations", label: "Accreditations", icon: "badge" },
    { group: C, href: "/provider/licensing", label: "Licensing readiness", icon: "shield" },
    { group: G, href: "/provider/membership", label: "Membership", icon: "card" },
    { group: G, href: "/provider/pro-services", label: "Pro Services", icon: "sparkle" },
    { group: G, href: "/advertise/homepage", label: "Homepage spotlight", icon: "megaphone" },
    { group: G, href: "/fastest-providers", label: "Fastest-replying league", icon: "bolt" },
    { group: G, href: "/insights", label: "Area insights", icon: "chart" },
    { group: G, href: "/provider/invite", label: "Refer & earn", icon: "gift" },
    { group: A, href: "/provider/settings", label: "Company profile", icon: "settings" },
  ];
}
