/**
 * Pro Services: paid extras for provider members (CRM, bespoke CRM builds,
 * websites and expert sessions). Copy drafted with ChatGPT; prices are
 * plus VAT and stored in pence.
 */

export type ProPrice = { label: string; price: string; detail: string; popular?: boolean; includes?: string[]; suits?: string;
  /** The full price when an offer is running, shown struck through. */
  was?: string };
export type ProService = {
  key: ProServiceKey;
  name: string;
  headline: string;
  helps: string;
  outcomes: string[];
  prices: ProPrice[];
  terms: string;
  nextSteps: string[];
};

export const PRO_SERVICE_KEYS = ["CRM", "BESPOKE_CRM", "WEBSITE", "EXPERT", "ENTERPRISE", "MANAGED", "VISIBILITY", "COMPLIANCE", "TRANSLATION"] as const;
export type ProServiceKey = (typeof PRO_SERVICE_KEYS)[number];
export const isProServiceKey = (v: unknown): v is ProServiceKey => typeof v === "string" && (PRO_SERVICE_KEYS as readonly string[]).includes(v);

export const PRO_SERVICES: Record<ProServiceKey, ProService> = {
  CRM: {
    key: "CRM",
    name: "Staff CRM",
    headline: "Run your staff, training, visits and timesheets in one place",
    helps: "Based on the staff system we use to run our own supported accommodation. Keep every staff record, DBS and training date in one place, plan property visits and tasks, and see hours worked without chasing spreadsheets.",
    outcomes: [
      "Staff records, right to work, DBS and training with reminders before anything expires.",
      "Plan property visits and tasks, assign them to staff and see what's overdue.",
      "Visits logged and timesheets totalled, ready for payroll and your evidence files.",
    ],
    prices: [
      { label: "Starter", price: "£59/month", detail: "Up to 5 properties and 5 staff. Staff records, DBS and training reminders, visits, tasks and timesheets." },
      { label: "Growth", price: "£119/month", detail: "Up to 20 properties and 15 staff. Adds supervision notes, team reports, bulk staff import and one onboarding call.", popular: true },
      { label: "Portfolio", price: "£229/month", detail: "Up to 50 properties and 35 staff. Adds two onboarding calls and priority support. Larger portfolios quoted." },
      { label: "Assisted onboarding", price: "£199 one-off", detail: "Optional. We import your staff and property records and set up your roles." },
    ],
    terms: "Monthly, no setup fee. Your records stay available to export if you change plan.",
    nextSteps: [
      "Reply with how many staff and properties you have.",
      "Tell us how you track staff, training and timesheets today, and whether you'd like assisted onboarding for £199 plus VAT.",
      "We'll confirm the plan, monthly cost and how to get started.",
    ],
  },
  BESPOKE_CRM: {
    key: "BESPOKE_CRM",
    name: "Bespoke CRM build",
    headline: "Configure a CRM around how your team works",
    helps: "If your supported accommodation or HMO business runs across several spreadsheets or systems, we can configure the RoomsNow Staff CRM around your day-to-day processes. For more complex needs, we'll agree which workflows, reports or integrations to build before work starts.",
    outcomes: [
      "Bring agreed workflows, such as property checks or task approvals, into one system.",
      "Give staff access based on their roles and agree which existing records to import.",
      "Know the full cost up front, with a written scope and acceptance checks.",
    ],
    prices: [
      { label: "Configured CRM", price: "From £1,000 + £250/month", detail: "Built on the RoomsNow Staff CRM. Your branded workspace, agreed roles, one standard import and up to two configured workflows. 3-month maintenance minimum.", popular: true },
      { label: "Custom CRM", price: "From £3,000 + £400/month", detail: "Agreed custom workflows, reports or integrations, with a written specification and acceptance tests. Major integrations quoted separately." },
    ],
    terms: "Build fee paid in three stages: 50% at kickoff, 30% when you approve the test version and 20% before go-live. Maintenance covers hosting, backups, security updates and fault fixes.",
    nextSteps: [
      "Reply with the processes you want to improve and the systems you use today.",
      "We'll agree the scope, timeline and what monthly maintenance covers.",
      "If you accept the quote, the build fee is paid in three stages: 50% at kickoff, 30% on approval of the test version and 20% before launch.",
    ],
  },
  WEBSITE: {
    key: "WEBSITE",
    name: "Website for your housing service",
    headline: "Give tenants and referrers a clear route to your service",
    helps: "A clear website helps people understand what accommodation you provide, where you operate and how to get in touch. For supported accommodation it can explain who your service is for and how referrals work; for HMOs it shows people how to enquire about a room.",
    outcomes: [
      "Explain your accommodation, locations and services on a mobile-friendly site.",
      "Give tenants, professionals and partner organisations a clear enquiry or referral route.",
      "Keep it up to date with hosting or managed care from the same team.",
    ],
    prices: [
      // Half-price website offer for RoomsNow providers.
      { label: "Single page", price: "£249.50", was: "£499", detail: "One well-built page with your services, areas and contact route." },
      { label: "Brochure site", price: "From £750", was: "£1,500", detail: "Around five pages: home, accommodation, who we support, about and contact.", popular: true },
      { label: "Business site", price: "From £1,500", was: "£3,000", detail: "More pages, referral routes and features agreed in a written scope." },
      { label: "Hosting", price: "£59/month", detail: "Hosting, security updates and backups." },
      { label: "Managed care", price: "£129/month", detail: "Hosting plus up to one hour of content edits each month." },
    ],
    terms: "50% to book and 50% before launch. The quote states what's included, such as copywriting, domain and photography.",
    nextSteps: [
      "Reply with your current website, if you have one, and what you want the new site to do.",
      "We'll confirm the pages, features, timeline and any ongoing costs in writing.",
      "If you accept the quote, pay 50% to book the work and 50% before launch.",
    ],
  },
  EXPERT: {
    key: "EXPERT",
    name: "Expert sessions",
    headline: "Speak 1:1 with a manager who runs housing like yours",
    helps: "RoomsNow managers have operated supported exempt accommodation and HMOs. Talk through setup, compliance, licensing readiness, Housing Benefit evidence, commissioning or safeguarding procedures, by WhatsApp call, video or message.",
    outcomes: [
      "Get advice the way that suits you: a one-off call, weekly catch-ups or a daily WhatsApp line.",
      "Leave every call with written action notes: priorities, who's responsible and follow-up.",
      "See each manager's hourly rate up front. Business members get 10% off.",
    ],
    prices: [
      {
        label: "One-off 1:1 consultation",
        price: "From £150",
        detail: "One 60-minute video or WhatsApp call on one main topic.",
        includes: ["60-minute video or WhatsApp call", "Written action notes within 2 working days", "Review of one document (up to 5 pages) sent 2 working days before"],
        suits: "Working through one issue or deciding what to do next.",
      },
      {
        label: "Weekly catch-ups",
        price: "£525/month",
        detail: "Four 45-minute calls a month with the same manager.",
        includes: ["4 × 45-minute video or WhatsApp calls a month", "Action notes after every call", "Up to 2 document reviews a month (5 pages each)", "Booking messages answered within 1 working day"],
        suits: "A setup, compliance or improvement plan you want to keep moving.",
        popular: true,
      },
      {
        label: "Daily WhatsApp advice",
        price: "£595/month",
        detail: "Written advice on WhatsApp, Monday to Friday, 9am to 5pm.",
        includes: ["One new question each working day", "Replies within 1 working day", "Key actions confirmed in writing, plus a weekly summary", "1 document review a month (5 pages)"],
        suits: "Managers who need quick answers between meetings.",
      },
      {
        label: "Mentoring plan",
        price: "£995/month",
        detail: "Weekly calls and the daily WhatsApp line with one manager.",
        includes: ["4 × 60-minute calls a month", "Daily WhatsApp advice line", "Action notes after every call", "Up to 4 document reviews a month", "Up to 2 named contacts"],
        suits: "Opening a new service or making several changes at once.",
      },
    ],
    terms: "Plans are monthly; unused calls and reviews end with the billing month. One-off sessions are paid at booking: cancel 48 hours or more before for a full refund, 24 to 48 hours for 50%, under 24 hours no refund. Calls aren't recorded. WhatsApp plans are for routine advice: use your safeguarding or emergency procedures for urgent concerns. Advice is guidance: decisions on licences, exempt status, benefit or contracts rest with the council or body concerned.",
    nextSteps: [
      "Reply with the topic, where you operate and which option suits you: one-off call, weekly catch-ups, daily WhatsApp advice or mentoring.",
      "We'll send suitable managers, available times and the total price.",
      "Pay to confirm and we'll set up your first call or WhatsApp line.",
    ],
  },
  ENTERPRISE: {
    key: "ENTERPRISE",
    name: "Enterprise account",
    headline: "No advert or staff limits, and a named account manager",
    helps: "For groups and larger providers who've outgrown Business. Your adverts and staff accounts are unlimited, a named RoomsNow account manager looks after you, and your adverts are matched to suitable referrals first.",
    outcomes: [
      "Unlimited live adverts and staff accounts, switched on as soon as you pay.",
      "A named account manager and a monthly review of your enquiries and referrals.",
      "Your adverts put forward first when referrers ask us for a match.",
    ],
    prices: [
      { label: "Enterprise", price: "£599/month", detail: "One company.", includes: ["Unlimited adverts and staff accounts", "Named account manager", "Priority referral matching", "Monthly performance review call", "Same-day support, Monday to Friday"], popular: true },
      { label: "Enterprise Group", price: "£899/month", detail: "Up to 5 companies in your group.", includes: ["Everything in Enterprise", "We set up and look after accounts for up to 5 companies", "One combined monthly report", "Quarterly planning session"] },
    ],
    terms: "Monthly, cancel any time. Works alongside a Professional or Business membership. Unlimited adverts and staff accounts stay on while the Enterprise plan is paid.",
    nextSteps: [
      "Reply with your company, or the companies in your group, and how many properties you run.",
      "We'll introduce your account manager and book your first review call.",
      "Subscribe online, or ask us to invoice you.",
    ],
  },
  MANAGED: {
    key: "MANAGED",
    name: "Managed adverts",
    headline: "We keep your adverts current and reply to enquiries for you",
    helps: "Fast replies and up-to-date adverts get the most referrals on RoomsNow, but they take time. Our team joins your account, keeps availability and photos current, answers enquiries and handles referrals the way you tell us to.",
    outcomes: [
      "Enquiries answered quickly, so your adverts rank as fast repliers.",
      "Availability, prices and photos kept up to date every week.",
      "Referrals screened against your eligibility rules and passed to you to decide.",
    ],
    prices: [
      { label: "Essentials", price: "£199/month", detail: "Up to 3 adverts.", includes: ["Weekly availability updates", "Enquiries answered within 1 working day", "Monthly summary email"] },
      { label: "Standard", price: "£399/month", detail: "Up to 12 adverts.", includes: ["Everything in Essentials", "Same-day replies, Monday to Friday", "Referrals screened and passed to you", "Monthly report and call"], popular: true },
      { label: "Portfolio", price: "£699/month", detail: "Up to 30 adverts.", includes: ["Everything in Standard", "Replies within 2 working hours", "Photo and description refresh each quarter", "Fortnightly call"] },
    ],
    terms: "Monthly, cancel any time. You add our team as a staff member on your account and stay in control: we never accept a referral or agree terms without your say-so. Replies are made Monday to Friday, 9am to 5pm.",
    nextSteps: [
      "Reply with how many adverts you have and how you want enquiries handled.",
      "Add our team to your account and tell us your eligibility rules.",
      "We take over the day-to-day and send you a monthly report.",
    ],
  },
  VISIBILITY: {
    key: "VISIBILITY",
    name: "Always-on visibility",
    headline: "Stay sponsored and boosted every month, without re-buying",
    helps: "Sponsored placement and boosts put your adverts in front of more people. These monthly plans keep them running automatically, so your adverts never drop out of the top spots between purchases.",
    outcomes: [
      "One advert stays sponsored for as long as the plan runs.",
      "30 boosts added to your account every month, ready to use.",
      "Everything switches on automatically when each payment goes through.",
    ],
    prices: [
      { label: "Monthly sponsorship", price: "£59/month per advert", detail: "Choose the advert when you subscribe. It stays sponsored, renewed every month." , popular: true },
      { label: "Monthly boosts", price: "£79/month", detail: "30 boosts added every month. Unused boosts carry over." },
    ],
    terms: "Monthly, cancel any time. Sponsorship runs for 31 days after each payment. Take out one sponsorship plan for each advert you want sponsored.",
    nextSteps: [
      "Pick the advert you want sponsored, or the boosts plan.",
      "Subscribe online. It switches on as soon as payment goes through.",
      "Cancel any time from your billing page.",
    ],
  },
  COMPLIANCE: {
    key: "COMPLIANCE",
    name: "Compliance support",
    headline: "Stay ready for licensing, inspections and council checks",
    helps: "Licensing, exempt accommodation evidence and council checks keep changing. A RoomsNow manager reviews your documents, keeps your certificates and policies on track, and helps you prepare before anyone visits.",
    outcomes: [
      "A monthly check-in on certificates, licences and policies that are due.",
      "Your documents reviewed, with clear notes on what to fix.",
      "Help preparing HMO licence applications and inspection evidence.",
    ],
    prices: [
      { label: "Compliance Essentials", price: "£299/month", detail: "For one or two services.", includes: ["Monthly 45-minute compliance call", "Up to 10 pages of documents reviewed a month", "Certificate and licence tracker checked monthly", "Updates when rules change"], popular: true },
      { label: "Compliance Plus", price: "£499/month", detail: "For growing portfolios.", includes: ["Everything in Essentials", "Up to 25 pages reviewed a month", "Remote mock inspection every quarter", "Policy pack updates"] },
      { label: "HMO licence application", price: "£495 one-off", detail: "We prepare your application pack and supporting documents for one property. The council's fee isn't included." },
    ],
    terms: "Monthly plans can be cancelled any time. Advice is guidance: decisions on licences, exempt status and enforcement rest with the council or body concerned. Council fees aren't included.",
    nextSteps: [
      "Reply with where you operate and what's coming up: a licence, an inspection or a review.",
      "We'll agree what to check first and book your first call.",
      "Subscribe or pay online, or ask us to invoice you.",
    ],
  },
  TRANSLATION: {
    key: "TRANSLATION",
    name: "Translation",
    headline: "Help residents understand their home, in their own language",
    helps: "Many residents read English as a second language. We translate welcome packs, house rules, notices and letters, and can join calls as an interpreter, so residents understand what's expected and what support is on offer.",
    outcomes: [
      "Welcome packs, house rules and notices residents can read.",
      "Interpreting on calls, so meetings and support sessions go further.",
      "Arabic, Tigrinya, Amharic, Farsi, Kurdish, Pashto, Somali, Urdu, Polish, Romanian and more on request.",
    ],
    prices: [
      { label: "By the hour", price: "£20/hour", detail: "Written translation or interpreting by phone or video. Buy 1 to 10 hours at a time.", popular: true },
      { label: "Welcome pack", price: "£100 one-off", detail: "Your welcome pack, house rules and key licence terms in one language (up to 5 hours)." },
      { label: "Monthly translation", price: "£150/month", detail: "Up to 8 hours a month for notices, letters and calls." },
    ],
    terms: "Translations help residents understand documents; they aren't certified legal translations, and the English version stays the binding one. Unused monthly hours end with the billing month. Remove anything residents haven't agreed to share before sending documents.",
    nextSteps: [
      "Reply with the language, what needs translating or interpreting, and roughly how long it is.",
      "We'll confirm the hours and when it'll be ready.",
      "Pay online by the hour, or take a pack or monthly plan.",
    ],
  },
};

/** What happens in an expert session, in order. */
export const SESSION_STEPS = [
  { title: "Tell us what you need", body: "Share your question and any agreed documents in advance, with resident details removed." },
  { title: "Talk it through", body: "Your manager asks how your service works now and where you're stuck." },
  { title: "Agree the next steps", body: "Work through the options and what needs checking with a council, regulator or specialist." },
  { title: "Get written action notes", body: "A short summary of priorities, who's responsible and any follow-up." },
];

/** Session lengths offered for expert time. A half day is 4 hours. */
export const SESSION_HOURS = [1, 2, 4] as const;
export const sessionLabel = (hours: number) => (hours === 4 ? "Half day (4 hours)" : hours === 1 ? "1 hour" : `${hours} hours`);
export const BUSINESS_SESSION_DISCOUNT = 0.1;

/** Price in pence for a session, with the Business member discount applied. */
export function sessionPrice(hourlyRate: number, hours: number, business = false) {
  const full = hourlyRate * hours;
  return business ? Math.round(full * (1 - BUSINESS_SESSION_DISCOUNT)) : full;
}

/** Pro Services are a perk of paid provider memberships. */
export const canUseProServices = (tier: string) => tier === "PROFESSIONAL" || tier === "BUSINESS";

export const EXPERT_PLANS = PRO_SERVICES.EXPERT.prices.map((p) => p.label);

export const ENQUIRY_STATUSES = ["NEW", "CONTACTED", "WON", "LOST"] as const;
export const isEnquiryStatus = (v: unknown): v is (typeof ENQUIRY_STATUSES)[number] => typeof v === "string" && (ENQUIRY_STATUSES as readonly string[]).includes(v);

export const packSubject = (service: ProService, reference: string) => `${service.name}: your RoomsNow Pro Services pack [${reference}]`;

/* ---------- Calls and meetings ---------- */

export const MEETING_TYPES = { PHONE: "Phone or WhatsApp call", VIDEO: "Video call", IN_PERSON: "Meeting in person" } as const;
export type MeetingType = keyof typeof MEETING_TYPES;
export const isMeetingType = (v: unknown): v is MeetingType => typeof v === "string" && Object.hasOwn(MEETING_TYPES, v);
export const TIME_WINDOWS = ["Morning (9am to 12pm)", "Afternoon (12pm to 3pm)", "Late afternoon (3pm to 5pm)"] as const;

const DAY = 86_400_000;
const londonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);

/** "2026-11-18" + a time window → "Wed 18 Nov, Morning (9am to 12pm)". Weekdays from tomorrow up to 60 days ahead only. */
export function meetingWish(date: string, window: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(TIME_WINDOWS as readonly string[]).includes(window)) return null;
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  if (date <= londonDay(now) || date > londonDay(new Date(now.getTime() + 60 * DAY))) return null;
  if (day.getUTCDay() === 0 || day.getUTCDay() === 6) return null;
  const label = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(day);
  return `${label}, ${window}`;
}

/** A UK wall-clock time from a datetime-local input ("2026-11-18T10:30") as a real instant, allowing for BST. */
export function londonTime(local: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return undefined;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // London is UTC or UTC+1; find the offset that maps back to the same wall-clock time.
  for (const offset of [0, 60]) {
    const guess = new Date(asUtc - offset * 60_000);
    const shown = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(guess);
    if (shown === `${m[3]}/${m[2]}/${m[1]}, ${m[4]}:${m[5]}`) return guess;
  }
  return undefined;
}

export const ukMeetingTime = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(d);

/** "Add to Google Calendar" link for a confirmed meeting. */
export function calendarLink(title: string, start: Date, minutes: number, details: string) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(start.getTime() + minutes * 60_000);
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(start)}/${stamp(end)}`, details, ctz: "Europe/London" });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Demo video storyboards (written with ChatGPT). The animation for each scene lives in components/pro-demo.tsx. */
export const DEMO_STORIES: Record<ProServiceKey, { title: string; endTitle: string; endLine: string; captions: string[] }> = {
  CRM: { title: "Staff CRM", endTitle: "RoomsNow Staff CRM", endLine: "Staff, training, visits and timesheets", captions: ["See your whole team at a glance", "Spot DBS and training coming due", "Plan visits and assign tasks", "Log the visit, timesheet done"] },
  BESPOKE_CRM: { title: "Bespoke CRM build", endTitle: "Bespoke CRM", endLine: "Built around your workflows", captions: ["Start with your existing checklist", "Turn each row into a task", "Send completed checks for approval", "See what still needs action"] },
  WEBSITE: { title: "Website for your housing service", endTitle: "Provider websites", endLine: "Give referrers a clear route", captions: ["Show what accommodation you offer", "Explain who can make a referral", "Give enquiries a clear route", "See the enquiry come through"] },
  EXPERT: { title: "Expert sessions", endTitle: "RoomsNow Expert Sessions", endLine: "Calls, advice and catch-ups", captions: ["Talk through a question on WhatsApp", "Work through a checklist on video", "Send a question between sessions", "Review progress at your weekly catch-up"] },
  ENTERPRISE: { title: "Enterprise account", endTitle: "RoomsNow Enterprise", endLine: "No limits, one account manager", captions: ["Add as many adverts as you need", "Meet your account manager", "Get matched to referrals first", "Review the month together"] },
  MANAGED: { title: "Managed adverts", endTitle: "Managed adverts", endLine: "We reply, you decide", captions: ["An enquiry comes in", "We reply the same day", "Availability kept up to date", "Your monthly report"] },
  VISIBILITY: { title: "Always-on visibility", endTitle: "Always-on visibility", endLine: "Sponsored and boosted every month", captions: ["Pick the advert to sponsor", "It stays at the top of search", "30 boosts land every month", "Renewed automatically"] },
  COMPLIANCE: { title: "Compliance support", endTitle: "Compliance support", endLine: "Ready before anyone visits", captions: ["See what's due this month", "Get your documents reviewed", "Prepare for the inspection", "Track every certificate"] },
  TRANSLATION: { title: "Translation", endTitle: "RoomsNow Translation", endLine: "Every resident understands", captions: ["Send the document to translate", "Choose the language", "Get it back ready to share", "Book an interpreter for a call"] },
};
export const DEMO_SLUG: Record<ProServiceKey, string> = { CRM: "crm", BESPOKE_CRM: "bespoke-crm", WEBSITE: "website", EXPERT: "expert-sessions", ENTERPRISE: "enterprise", MANAGED: "managed-adverts", VISIBILITY: "visibility", COMPLIANCE: "compliance", TRANSLATION: "translation" };

export const ADVICE_FORMATS = [
  { label: "WhatsApp calls", body: "Talk it through from your phone, wherever you are." },
  { label: "1:1 video sessions", body: "Share your screen and work through documents together." },
  { label: "Daily WhatsApp advice", body: "Message a question on any working day and get a written reply." },
  { label: "Weekly catch-ups", body: "A regular slot with the same manager to keep your plan moving." },
];

export const HOW_IT_WORKS_STEPS = [
  { title: "Enquire", body: "Pick a service and tell us a little about your business." },
  { title: "Get your pack", body: "Prices, what's included and next steps land in your inbox straight away, with a detailed PDF guide attached." },
  { title: "Reply to agree", body: "Ask questions on the same email thread. We confirm scope and price in writing." },
  { title: "We get started", body: "Pay the agreed deposit or first month and we set things up." },
];

/** Where the PDF guide for a service (or "all") can be downloaded. */
export const packPdfPath = (key: ProServiceKey | "ALL") => `/pro-services/guide/${key === "ALL" ? "all" : DEMO_SLUG[key]}`;

/* ---------- Buying online ---------- */

/**
 * Everything in Pro Services that can be paid for by card. Monthly items are
 * Stripe subscriptions; the rest are one-off payments. Builds and websites are
 * paid as the 50% booking deposit on the starting price, as the terms say;
 * anything bigger is quoted and invoiced. Amounts are pence, plus VAT.
 */
export type ProBuyable = {
  key: string;
  service: ProServiceKey;
  label: string;
  amount: number;
  mode: "subscription" | "payment";
  note: string;
  /** Monthly sponsorship: the buyer picks which advert it applies to. */
  needsListing?: boolean;
};

export const PRO_BUYABLES: ProBuyable[] = [
  { key: "crm_starter", service: "CRM", label: "Staff CRM Starter", amount: 5900, mode: "subscription", note: "Up to 5 properties and 5 staff" },
  { key: "crm_growth", service: "CRM", label: "Staff CRM Growth", amount: 11900, mode: "subscription", note: "Up to 20 properties and 15 staff" },
  { key: "crm_portfolio", service: "CRM", label: "Staff CRM Portfolio", amount: 22900, mode: "subscription", note: "Up to 50 properties and 35 staff" },
  { key: "crm_onboarding", service: "CRM", label: "Assisted onboarding", amount: 19900, mode: "payment", note: "We import your staff and property records" },
  { key: "bespoke_configured_deposit", service: "BESPOKE_CRM", label: "Configured CRM: kick-off deposit", amount: 50000, mode: "payment", note: "50% of the £1,000 starting price" },
  { key: "bespoke_configured_care", service: "BESPOKE_CRM", label: "Configured CRM maintenance", amount: 25000, mode: "subscription", note: "Hosting, backups, updates and fixes" },
  { key: "bespoke_custom_deposit", service: "BESPOKE_CRM", label: "Custom CRM: kick-off deposit", amount: 300000, mode: "payment", note: "First payment on the agreed build fee" },
  { key: "bespoke_custom_care", service: "BESPOKE_CRM", label: "Custom CRM maintenance", amount: 40000, mode: "subscription", note: "Hosting, backups, updates and fixes" },
  { key: "web_single_deposit", service: "WEBSITE", label: "Single page website: booking deposit", amount: 12475, mode: "payment", note: "50% of £249.50 (half price, was £499)" },
  { key: "web_brochure_deposit", service: "WEBSITE", label: "Brochure site: booking deposit", amount: 37500, mode: "payment", note: "50% of the £750 starting price (half price)" },
  { key: "web_business_deposit", service: "WEBSITE", label: "Business site: booking deposit", amount: 75000, mode: "payment", note: "50% of the £1,500 starting price (half price)" },
  { key: "web_hosting", service: "WEBSITE", label: "Website hosting", amount: 5900, mode: "subscription", note: "Hosting, security updates and backups" },
  { key: "web_managed", service: "WEBSITE", label: "Website managed care", amount: 12900, mode: "subscription", note: "Hosting plus up to an hour of edits a month" },
  { key: "expert_weekly", service: "EXPERT", label: "Weekly catch-ups", amount: 52500, mode: "subscription", note: "Four 45-minute calls a month" },
  { key: "expert_daily", service: "EXPERT", label: "Daily WhatsApp advice", amount: 59500, mode: "subscription", note: "Written advice Monday to Friday" },
  { key: "expert_mentoring", service: "EXPERT", label: "Mentoring plan", amount: 99500, mode: "subscription", note: "Weekly calls plus the daily WhatsApp line" },
  { key: "enterprise_account", service: "ENTERPRISE", label: "Enterprise", amount: 59900, mode: "subscription", note: "Unlimited adverts and staff, named account manager" },
  { key: "enterprise_group", service: "ENTERPRISE", label: "Enterprise Group", amount: 89900, mode: "subscription", note: "Enterprise for up to 5 companies" },
  { key: "managed_essentials", service: "MANAGED", label: "Managed adverts Essentials", amount: 19900, mode: "subscription", note: "Up to 3 adverts" },
  { key: "managed_standard", service: "MANAGED", label: "Managed adverts Standard", amount: 39900, mode: "subscription", note: "Up to 12 adverts, same-day replies" },
  { key: "managed_portfolio", service: "MANAGED", label: "Managed adverts Portfolio", amount: 69900, mode: "subscription", note: "Up to 30 adverts, replies within 2 hours" },
  { key: "visibility_sponsor", service: "VISIBILITY", label: "Monthly sponsorship", amount: 5900, mode: "subscription", note: "One advert kept sponsored every month", needsListing: true },
  { key: "visibility_boosts", service: "VISIBILITY", label: "Monthly boosts", amount: 7900, mode: "subscription", note: "30 boosts added every month" },
  { key: "compliance_essentials", service: "COMPLIANCE", label: "Compliance Essentials", amount: 29900, mode: "subscription", note: "Monthly call and document reviews" },
  { key: "compliance_plus", service: "COMPLIANCE", label: "Compliance Plus", amount: 49900, mode: "subscription", note: "Adds quarterly mock inspections" },
  { key: "compliance_licence", service: "COMPLIANCE", label: "HMO licence application", amount: 49500, mode: "payment", note: "Application pack for one property" },
  { key: "translation_pack", service: "TRANSLATION", label: "Welcome pack translation", amount: 10000, mode: "payment", note: "Welcome pack and house rules, one language" },
  { key: "translation_monthly", service: "TRANSLATION", label: "Monthly translation", amount: 15000, mode: "subscription", note: "Up to 8 hours a month" },
];

/** What a paid invoice for these items switches on (see the billing webhook). */
export const ENTERPRISE_ITEMS = ["enterprise_account", "enterprise_group"];
export const MONTHLY_BOOST_CREDITS = 30;
export const MONTHLY_SPONSOR_DAYS = 31;

/** Translation bought by the hour. */
export const TRANSLATION_HOURLY_RATE = 2000;

export const proBuyable = (key: string) => PRO_BUYABLES.find((b) => b.key === key);

/** Expert time bought by the hour. Without a chosen manager the standard rate applies. */
export const STANDARD_HOURLY_RATE = 15000;
export const MAX_HOURS_PER_PURCHASE = 10;

/** Pence per hour for a purchase of expert time, with the Business discount. */
export function hourlyCharge(hourlyRate: number, business: boolean) {
  return business ? Math.round(hourlyRate * (1 - BUSINESS_SESSION_DISCOUNT)) : hourlyRate;
}
