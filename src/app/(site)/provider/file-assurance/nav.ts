import { adminNav } from "../../admin/nav";
import { providerNav } from "../nav";

/** Site admins see the admin menu here; provider staff see theirs. */
export const faNav = (fa: { siteAdmin: boolean; companyId: string }) => (fa.siteAdmin ? adminNav() : providerNav(fa.companyId));
