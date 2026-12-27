import "server-only";
import { brand } from "@/brand.config";
import { WELCOME_SERVICES, WELCOME_STEPS, WELCOME_TIP } from "./welcome-content";
import { BOOST_PACKAGES } from "./boost-packages";
import { SPONSOR_PACKAGES } from "./sponsor-packages";
import { SPOTLIGHT_PACKAGES } from "./spotlight";
import { WHATSAPP_ADDON_LABEL } from "./whatsapp-access";
import { PRO_BUYABLES } from "./pro-services";

/**
 * Shared visual shell for every transactional email RoomsNow sends
 * (verification, password reset, admin invites, and every system
 * notification that also emails — advert status, verification,
 * membership, referrals). Table-based layout with inline styles for
 * compatibility with clients that ignore <style> blocks (Outlook desktop
 * chief among them). Shares the same branded card, hero and button system
 * as our welcome and marketing emails.
 */
const COLORS = {
  pine: "#1666AA",
  pineDark: "#0F4F87",
  ink: "#171F2E",
  inkSoft: "#445064",
  inkFaint: "#758196",
  paper: "#F6F8FB",
  card: "#FFFFFF",
  line: "#D9E2EC",
};

/**
 * Absolute URL to the PNG wordmark used in email headers. A flattened PNG
 * (not the site's SVG) because Outlook desktop and several other clients
 * don't render inline SVG reliably; hosted rather than embedded as a data
 * URI because Outlook desktop also drops those, and a hosted image survives
 * a "show images" click the way a data URI can't.
 */
const APP_URL = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LOGO_URL = `${/^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk"}/brand/roomsnow-logo-email.png`;
const RESEND_UNSUBSCRIBE_URL = "{{{RESEND_UNSUBSCRIBE_URL}}}";

function marketingUnsubscribeHtml(reason: string) {
  return `<p style="margin:12px 0 0; font-size:11px; line-height:1.6; color:${COLORS.inkFaint};">
                    ${reason} You can <a href="${RESEND_UNSUBSCRIBE_URL}" style="color:${COLORS.inkFaint}; text-decoration:underline;">unsubscribe from RoomsNow marketing emails</a> at any time.
                  </p>`;
}

/** Email-header logo — same markup wherever a template shows the wordmark. */
function logoImgHtml() {
  return `<img src="${LOGO_URL}" width="139" height="28" alt="${brand.name}" style="display:block; max-width:100%; border:0; outline:none; text-decoration:none; color:${COLORS.ink}; font-family:Arial,Helvetica,sans-serif; font-size:20px; font-weight:bold;" />`;
}

/** Escapes text pulled from user/company-supplied data before it goes into an HTML email. */
export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Splits admin-typed plain text into paragraphs (blank line = new paragraph,
 * single newline = line break within one), escaping first so nothing in a
 * provider mailshot body can inject markup.
 */
function paragraphsHtml(text: string, color: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 14px; font-size:15px; line-height:1.65; color:${color};">${escapeHtml(block).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:${COLORS.pine};">${u}</a>`).replace(/\n/g, "<br />")}</p>`,
    )
    .join("");
}

export function renderEmail(params: {
  /** Hidden preview text shown next to the subject line in most inboxes. */
  preheader: string;
  heading: string;
  /** Body copy as HTML (plain text is fine — no need for <p> wrapping). Escape any user-supplied values first. */
  bodyHtml: string;
  /** Omit both to render a plain notice with no button (e.g. "your password was changed"). */
  ctaLabel?: string;
  ctaUrl?: string;
  /** Small muted note under the link, e.g. an expiry or ignore-this notice. */
  note?: string;
}) {
  const { preheader, heading, bodyHtml, ctaLabel, ctaUrl, note } = params;
  const hasCta = Boolean(ctaLabel && ctaUrl);
  const url = escapeHtml(ctaUrl ?? "");
  const rows = [
    mkRow(`<div style="font-size:16px; line-height:26px; color:${COLORS.inkSoft}; overflow-wrap:anywhere;">${bodyHtml}</div>`, 32),
    hasCta ? mkRow(mkButton(escapeHtml(ctaLabel!), url), 26) : "",
    note ? mkRow(mkTintNote(note), 24) : "",
    hasCta ? mkRow(`<p style="margin:0; font-size:12px; line-height:20px; color:${COLORS.inkFaint};">If the button doesn't work, copy this link into your browser:</p><p style="margin:6px 0 0; font-size:12px; line-height:20px; overflow-wrap:anywhere; word-break:break-all;"><a href="${url}" style="color:${COLORS.pine}; text-decoration:underline; word-break:break-all;">${url}</a></p>`, 24) : "",
  ].join("");
  return marketingDocument({
    preheader: escapeHtml(preheader),
    badge: "Account &amp; activity",
    heroEyebrow: "Your RoomsNow update",
    heroTitle: heading,
    rows,
  });
}

/**
 * Shared building blocks for the two wider marketing emails: the pre-launch
 * provider invitation and the provider mailshot. They use the same table-based,
 * inline-style approach as renderEmail, so Outlook desktop keeps the layout.
 * The <style> block only adds phone-width stacking, which clients that support
 * it (Apple Mail, the Gmail apps) will apply. Clients that ignore it still get
 * a clean 600px card.
 */
const MKT = {
  heroText: "#E8F2FC",
  heroMuted: "#BFDDF7",
  offerMuted: "#D6E8F8",
  offerLabel: "#9CC9F2",
  tint: "#E8F2FC",
  tintLine: "#CFE1F2",
  surfaceLine: "#DCE5EF",
  hairline: "#E4EAF1",
  serif: "Georgia, 'Times New Roman', serif",
  sans: "Arial, Helvetica, sans-serif",
};

function marketingDocument(params: {
  preheader: string;
  /** Small label in the logo bar, e.g. "Provider invitation". */
  badge: string;
  /** Pill above the hero headline. Already-safe HTML. */
  heroEyebrow?: string;
  /** Already-safe HTML. */
  heroTitle: string;
  /** Already-safe HTML. */
  heroIntro?: string;
  /** Pre-built <tr> rows shown instead of the logo bar and hero, for a campaign with its own look. */
  masthead?: string;
  /** Pre-built <tr> rows for the body of the card. */
  rows: string;
  /** Why the recipient is getting this, shown with the unsubscribe link. Omit for a one-to-one (non-marketing) email, which has no unsubscribe link. */
  footerReason?: string;
}) {
  const { preheader, badge, heroEyebrow, heroTitle, heroIntro, masthead, rows, footerReason } = params;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${brand.name}</title>
    <style>
      @media only screen and (max-width: 620px) {
        .mk-container { width: 100% !important; }
        .mk-px { padding-left: 22px !important; padding-right: 22px !important; }
        .mk-stack { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
        .mk-gap { padding-top: 12px !important; }
        .mk-offer-fig { display: block !important; width: auto !important; padding: 24px 24px 12px 24px !important; }
        .mk-offer-text { display: block !important; width: auto !important; padding: 0 24px 24px 24px !important; }
        .mk-h1 { font-size: 27px !important; line-height: 34px !important; }
        .mk-badge { display: none !important; }
        .mk-outer { padding:16px 8px !important; }
        .mk-btn { padding-left:24px !important; padding-right:24px !important; }
      }
    </style>
  </head>
  <body style="margin:0; padding:0; background-color:${COLORS.paper};">
    <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:${COLORS.paper};">${preheader}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.paper};">
      <tr>
        <td align="center" class="mk-outer" style="padding:28px 12px;">
          <table role="presentation" class="mk-container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%; max-width:600px; background-color:${COLORS.card}; border:1px solid ${COLORS.line}; border-radius:14px; overflow:hidden; font-family:${MKT.sans}; color:${COLORS.ink};">
            ${masthead ?? `<tr>
              <td class="mk-px" style="padding:22px 40px; background-color:${COLORS.card};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle">${logoImgHtml()}</td>
                    <td class="mk-badge" align="right" valign="middle">
                      <span style="display:inline-block; padding:5px 12px; font-size:11px; font-weight:bold; letter-spacing:1.2px; text-transform:uppercase; color:${COLORS.pineDark}; background-color:${MKT.tint}; border-radius:999px;">${badge}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="mk-px" style="background-color:${COLORS.pine}; padding:38px 40px 42px;">
                ${
                  heroEyebrow
                    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border:2px solid #FFFFFF; border-radius:999px; padding:7px 16px; font-size:11px; font-weight:bold; letter-spacing:1.6px; text-transform:uppercase; color:#FFFFFF;">${heroEyebrow}</td></tr></table>`
                    : ""
                }
                <h1 class="mk-h1" style="margin:${heroEyebrow ? "22px" : "0"} 0 0; font-family:${MKT.serif}; font-size:32px; line-height:39px; font-weight:normal; overflow-wrap:anywhere; color:#FFFFFF;">${heroTitle}</h1>
                ${heroIntro ? `<p style="margin:16px 0 0; font-size:16px; line-height:25px; color:${MKT.heroText};">${heroIntro}</p>` : ""}
              </td>
            </tr>`}
            ${rows}
            <tr>
              <td class="mk-px" style="background-color:${COLORS.paper}; border-top:1px solid ${MKT.hairline}; padding:22px 40px;">
                <p style="margin:0; font-size:12px; line-height:19px; color:${COLORS.inkFaint};">
                  ${brand.name} &middot; ${brand.tagline}<br />
                  Questions? Email <a href="mailto:${brand.supportEmail}" style="color:${COLORS.inkFaint};">${brand.supportEmail}</a>
                </p>
                ${footerReason ? marketingUnsubscribeHtml(footerReason) : ""}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** A body row. `top` is the space above it in px. */
function mkRow(inner: string, top = 28) {
  return `<tr>
              <td class="mk-px" style="padding:${top}px 40px 0;">
                ${inner}
              </td>
            </tr>`;
}

function mkParagraph(html: string, first = false) {
  return `<p style="margin:${first ? "0" : "14px"} 0 0; font-size:15px; line-height:24px; color:${COLORS.inkSoft};">${html}</p>`;
}

/** Small uppercase label, then a serif section title. */
function mkSectionHeading(eyebrow: string, title: string) {
  return `<p style="margin:0; font-size:11px; font-weight:bold; letter-spacing:1.4px; text-transform:uppercase; color:${COLORS.pine};">${eyebrow}</p>
                <h2 style="margin:8px 0 0; font-family:${MKT.serif}; font-size:24px; line-height:31px; font-weight:normal; color:${COLORS.ink};">${title}</h2>`;
}

/** Two-by-two grid of feature cards that stacks to one column on phones. */
function mkFeatureGrid(items: { icon: string; title: string; text: string }[]) {
  const card = (item: { icon: string; title: string; text: string }) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.paper}; border:1px solid ${MKT.surfaceLine}; border-radius:12px;">
                        <tr><td style="padding:18px;">
                          <p style="margin:0; font-size:20px; line-height:22px; color:${COLORS.pine};">${item.icon}</p>
                          <p style="margin:10px 0 0; font-size:15px; font-weight:bold; color:${COLORS.ink};">${item.title}</p>
                          <p style="margin:6px 0 0; font-size:14px; line-height:21px; color:${COLORS.inkSoft};">${item.text}</p>
                        </td></tr>
                      </table>`;
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 2) {
    const top = i === 0 ? 0 : 12;
    const right = items[i + 1];
    rows.push(`<tr>
                    <td class="mk-stack" width="50%" valign="top" style="padding:${top}px 6px 0 0;">${card(items[i])}</td>
                    <td class="mk-stack mk-gap" width="50%" valign="top" style="padding:${top}px 0 0 6px;">${right ? card(right) : "&nbsp;"}</td>
                  </tr>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join("")}</table>`;
}

/** Deep-blue offer panel with a big figure on the left. */
function mkOfferPanel(params: { figure: string; figureLabel: string; title: string; text: string }) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.pineDark}; border-radius:12px;">
                  <tr>
                    <td class="mk-offer-fig" valign="middle" width="130" style="padding:24px 0 24px 24px;">
                      <p style="margin:0; font-family:${MKT.serif}; font-size:46px; line-height:46px; color:#FFFFFF;">${params.figure}</p>
                      <p style="margin:4px 0 0; font-size:12px; font-weight:bold; letter-spacing:1.2px; text-transform:uppercase; color:${MKT.offerLabel};">${params.figureLabel}</p>
                    </td>
                    <td class="mk-offer-text" valign="middle" style="padding:24px 24px 24px 12px;">
                      <p style="margin:0; font-size:17px; line-height:23px; font-weight:bold; color:#FFFFFF;">${params.title}</p>
                      <p style="margin:6px 0 0; font-size:14px; line-height:22px; color:${MKT.offerMuted};">${params.text}</p>
                    </td>
                  </tr>
                </table>`;
}

/** Light-blue note box. */
function mkTintNote(html: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MKT.tint}; border:1px solid ${MKT.tintLine}; border-radius:12px;">
                  <tr><td style="padding:18px 22px; font-size:14px; line-height:22px; color:${COLORS.pineDark};">${html}</td></tr>
                </table>`;
}

/** Centred button (with a VML version so Outlook desktop keeps the rounded fill). */
function mkButton(label: string, url: string) {
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
                  <tr>
                    <td align="center" bgcolor="${COLORS.pine}" style="border-radius:10px; background-color:${COLORS.pine};">
                      <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${url}" style="height:50px;v-text-anchor:middle;width:300px;" arcsize="20%" stroke="f" fillcolor="${COLORS.pine}"><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center></v:roundrect><![endif]-->
                      <!--[if !mso]><!--><a href="${url}" style="display:inline-block; padding:16px 34px; font-family:${MKT.sans}; font-size:16px; font-weight:bold; color:#FFFFFF; text-decoration:none; border-radius:10px;">${label} &rarr;</a><!--<![endif]-->
                    </td>
                  </tr>
                </table>`;
}

/** Centred white button for dark panels. `url` and `label` must already be safe HTML. */
function mkWhiteButton(label: string, url: string) {
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr><td align="center" bgcolor="#FFFFFF" style="border-radius:10px; background-color:#FFFFFF; mso-padding-alt:16px 38px;"><a class="mk-btn" href="${url}" style="display:inline-block; padding:16px 38px; font-size:16px; font-weight:bold; color:${COLORS.pineDark}; text-decoration:none; border-radius:10px;">${label} &rarr;</a></td></tr></table>`;
}

/**
 * The RoomsNow campaign look: an animated night street, then a dark header with
 * a two-tone headline, matching the Auditwell email. Used by every mailshot.
 * Files live in public/email. Each GIF opens on its finished picture, because
 * Outlook desktop only shows the first frame, and has a still .jpg for people
 * who ask for less motion.
 */
const NIGHT = "#061222";
const NIGHT_SKY = "#8FC7F5";
const NIGHT_TEXT = "#D3E1F0";
const NIGHT_FONT = "'Plus Jakarta Sans', Arial, Helvetica, sans-serif";
const EMAIL_FILES = `${/^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk"}/email`;
/** Swaps the standard serif headings and blue panels for the campaign font and night blue. */
const NIGHT_THEME: [string, string][] = [
  ["font-weight:normal", "font-weight:bold"],
  [`font-family:${MKT.sans}`, `font-family:${NIGHT_FONT}`],
  [`font-family:${MKT.serif};`, `font-family:${NIGHT_FONT}; font-weight:bold; letter-spacing:-0.5px;`],
  [`background-color:${COLORS.pineDark}`, `background-color:${NIGHT}`],
  [`solid ${COLORS.pineDark}`, `solid ${NIGHT}`],
];
// Kept apart from the layout styles: an email app that rejects this block still stacks on phones.
const NIGHT_STYLES = `<style>
      @font-face { font-family:'Plus Jakarta Sans'; font-style:normal; font-weight:400 800; src:url('${EMAIL_FILES}/jakarta.woff2') format('woff2'); }
      @keyframes mk-rise { from { opacity:0; transform:translateY(14px); } }
      @media (prefers-reduced-motion: no-preference) {
        .mk-rise { animation:mk-rise .7s cubic-bezier(.22,1,.36,1) backwards; }
        .mk-rise-2 { animation-delay:.12s; }
        .mk-rise-3 { animation-delay:.24s; }
      }
      .mk-btn:hover { opacity:.88; }
    </style>
    <!--[if mso]><style>* { font-family:Arial, sans-serif !important; }</style><![endif]-->`;

/** An animated picture from public/email, with its still version for reduced motion. */
function mkMotion(name: string, alt: string, width: number, style = "") {
  return `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${EMAIL_FILES}/${name}.jpg" /><img src="${EMAIL_FILES}/${name}.gif" width="${width}" alt="${alt}" style="display:block; width:100%; height:auto; border:0; ${style}" /></picture>`;
}

/** An animated product picture inside the body of an email. */
function mkDemo(name: "web" | "audit" | "boost", alt: string, url: string) {
  return `<a href="${url}" style="text-decoration:none;">${mkMotion(name, alt, 520, `border-radius:14px; font-family:${MKT.sans}; font-size:14px; color:${COLORS.inkSoft};`)}</a>`;
}

/** Dark closing panel with a white button. All values must already be safe HTML. */
function mkNightPanel(params: { title: string; text: string; label: string; url: string; after?: string }) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${NIGHT}" style="background-color:${NIGHT}; border-radius:14px;"><tr><td align="center" style="padding:32px 26px; text-align:center;">
                  <p style="margin:0; font-size:25px; line-height:31px; font-weight:bold; letter-spacing:-0.5px; color:#FFFFFF;">${params.title}</p>
                  <p style="margin:10px 0 22px; font-size:15px; line-height:23px; color:${NIGHT_TEXT};">${params.text}</p>
                  ${mkWhiteButton(params.label, params.url)}
                  ${params.after ? `<p style="margin:18px 0 0; font-size:13px; line-height:20px; color:${NIGHT_TEXT};">${params.after}</p>` : ""}
                </td></tr></table>`;
}

/** marketingDocument in the campaign look. All values must already be safe HTML. */
function nightDocument(params: {
  preheader: string;
  scene: "street" | "above" | "walk" | "hill";
  title: string;
  /** Second headline line, in light blue. */
  accent?: string;
  intro?: string;
  button?: { label: string; url: string };
  rows: string;
  footerReason?: string;
}) {
  const { preheader, scene, title, accent, intro, button, rows, footerReason } = params;
  const masthead = `<tr>
              <td bgcolor="${NIGHT}" style="background-color:${NIGHT}; padding:0;">
                <a href="${APP_URL}" style="color:#FFFFFF; text-decoration:none;">${mkMotion(scene, brand.name, 600, `font-family:${MKT.sans}; font-size:28px; font-weight:bold; text-align:center; color:#FFFFFF;`)}</a>
              </td>
            </tr>
            <tr>
              <td class="mk-px" align="center" bgcolor="${NIGHT}" style="background-color:${NIGHT}; padding:18px 40px 40px; text-align:center;">
                <h1 class="mk-h1 mk-rise" style="margin:0; font-size:36px; line-height:43px; font-weight:bold; letter-spacing:-0.5px; overflow-wrap:anywhere; color:#FFFFFF;">${title}${accent ? `<br /><span style="color:${NIGHT_SKY};">${accent}</span>` : ""}</h1>
                ${intro ? `<p class="mk-rise mk-rise-2" style="margin:16px 0 0; font-size:17px; line-height:26px; color:${NIGHT_TEXT};">${intro}</p>` : ""}
                ${button ? `<div class="mk-rise mk-rise-3" style="padding-top:26px;">${mkWhiteButton(button.label, button.url)}</div>` : ""}
              </td>
            </tr>`;
  const html = marketingDocument({ preheader, badge: "", heroTitle: "", masthead, rows, footerReason });
  return NIGHT_THEME.reduce((out, [from, to]) => out.replaceAll(from, to), html).replace("</head>", `  ${NIGHT_STYLES}\n  </head>`);
}

/** Splits a typed subject such as "Big news: rooms wanted" into the two headline lines. */
function splitHeadline(heading: string) {
  const match = heading.trim().match(/^(.{3,60}?)(?:\s+[\u2014\u2013-]\s+|:\s+)(.+)$/);
  if (!match) return { title: escapeHtml(heading.trim()) };
  return { title: escapeHtml(match[1]), accent: escapeHtml(match[2].charAt(0).toUpperCase() + match[2].slice(1)) };
}

const PROVIDER_FEATURES = [
  { icon: "home", title: "Advertise any type of home", text: "HMOs and supported, transitional and adult social care accommodation." },
  { icon: "calendar", title: "Show live availability", text: "Room-level availability, photos, video and eligibility information." },
  { icon: "mail", title: "Enquiries and referrals", text: "Direct enquiries and professional referrals arrive in one dashboard." },
  { icon: "shield", title: "Build trust", text: "Due-diligence verification and approved accreditations on your profile." },
];
const withArt = <T extends { icon: string }>(items: T[]) => items.map((item) => ({ ...item, icon: artIcon(item.icon) }));

const PROMO_STEPS = [
  { title: "Open your Membership page", text: "Sign in to RoomsNow and go to Membership." },
  { title: "Choose a plan", text: "Pick the one that fits how many adverts you need." },
  { title: "Enter your code at checkout", text: "Your offer is applied before you pay." },
];

/**
 * The pre-launch provider invitation (see sendPreLaunchInvite in
 * server/actions/marketing.ts). It's deliberately separate from renderEmail:
 * that shape (one heading, one button, about 480px) suits a transactional
 * notice, not a multi-section sales email.
 */
export function renderPreLaunchInviteEmail(params: {
  /** First name only, from our own outreach list rather than user input. Escaped anyway. */
  recipientName?: string;
  /** Whoever is sending this batch. Set from the admin form, so it can change per batch. */
  senderName: string;
  ctaUrl: string;
}) {
  const { recipientName, senderName, ctaUrl } = params;
  const greeting = recipientName ? `Hi ${escapeHtml(recipientName)},` : "Hi,";
  const sender = escapeHtml(senderName);
  const url = escapeHtml(ctaUrl);
  const rows = [
    mkRow(
      [
        `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">${greeting}</p>`,
        mkParagraph(
          `I&apos;m ${sender}. I built ${brand.name} after seeing suitable rooms sit empty while referrers and people looking for accommodation struggled to find accurate, up-to-date vacancies.`,
        ),
        mkParagraph(
          `People and professional referrers can search by location, accommodation type and support need, instead of relying on outdated lists and repeated phone calls.`,
        ),
      ].join(""),
      34,
    ),
    mkRow(mkSectionHeading("What providers can do", "One place for your vacancies and referrals"), 34),
    mkRow(
      mkFeatureGrid(withArt(PROVIDER_FEATURES)),
      16,
    ),
    mkRow(
      mkParagraph(
        `It only takes a few minutes to create your provider profile and first advert. There&apos;s no promise of a placement, but keeping accurate vacancies visible gives the right referrers and applicants a clearer route to contact you.`,
        true,
      ) +
        mkParagraph(
          `We&apos;re inviting a limited group of providers to list before wider outreach begins, so we can improve the service around real vacancies and genuine referral workflows.`,
        ),
    ),
    mkRow(mkSectionHeading("Founding-provider offer", "Three months of Professional, on us"), 34),
    mkRow(
      mkOfferPanel({
        figure: "3",
        figureLabel: "months free",
        title: "Professional membership, free for 3 months",
        text: "Worth &pound;147. Publish up to 6 live adverts, each with as many rooms as you need, manage room availability, receive enquiries and referrals, view advert analytics and use one promoted slot. No card needed and no obligation to continue afterwards.",
      }),
      18,
    ),
    mkRow(
      mkTintNote(
        `<strong>To claim your 3 free months:</strong> create a provider account, then reply to this email. We&apos;ll switch on Professional for three months without asking for payment details.`,
      ),
      14,
    ),
    mkRow(
      mkNightPanel({
        title: "List your available rooms",
        text: "Create your provider profile and first advert in a few minutes.",
        label: "Get started",
        url,
        after: `If the button doesn&apos;t work, copy this link:<br /><a href="${url}" style="color:${NIGHT_SKY}; word-break:break-all;">${url}</a>`,
      }),
      34,
    ),
    mkRow(
      `<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${sender}</strong></p>
                <p style="margin:16px 0 0; font-size:13px; line-height:20px; color:${COLORS.inkFaint}; font-style:italic;">
                  P.S. If ${brand.name} isn&apos;t relevant to your organisation, you can unsubscribe below. If it is, I&apos;d genuinely value your feedback on what would make vacancy and referral management more useful for your team.
                </p>`,
      30,
    ),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return nightDocument({
    preheader:
      "Put your available rooms in front of people and professional referrers, with 3 months of Professional free.",
    scene: "above",
    title: "Make your available rooms",
    accent: "easier to find",
    intro: `${brand.name} gives providers one place to publish live availability and receive relevant enquiries and referrals.`,
    button: { label: "List your available rooms", url },
    rows,
    footerReason:
      "You are receiving this provider invitation because your organisation may offer accommodation relevant to RoomsNow users.",
  });
}

/** Plain-text fallback for renderPreLaunchInviteEmail, for email clients that don't render HTML. */
export function renderPreLaunchInviteText(params: { recipientName?: string; senderName: string; ctaUrl: string }) {
  const { recipientName, senderName, ctaUrl } = params;
  const greeting = recipientName ? `Hi ${recipientName},` : "Hi,";
  return `FILL YOUR VOIDS NOW

${greeting}

I'm ${senderName}. I built ${brand.name} after seeing suitable rooms sit empty while referrers and people looking for accommodation struggled to find accurate, up-to-date vacancies.

${brand.name} gives providers one place to publish live availability and receive relevant enquiries. People and professional referrers can search by location, accommodation type and support need instead of relying on outdated lists and repeated phone calls.

WHAT PROVIDERS CAN DO
- Advertise HMOs, supported, transitional and adult social care accommodation
- Show room-level availability, photos, video and eligibility information
- Receive direct enquiries and professional referrals in one dashboard
- Build trust with due-diligence verification and approved accreditations

It takes only a few minutes to create your provider profile and first advert. There is no promise of a placement — but keeping accurate vacancies visible gives the right referrers and applicants a clearer route to contact you.

We are inviting a limited group of providers to list before wider outreach begins, so we can improve the service around real vacancies and genuine referral workflows.

FOUNDING-PROVIDER OFFER
3 months of Professional, free — worth £147. Publish up to 6 live adverts, each with as many rooms as you need, manage room availability, receive enquiries and referrals, view advert analytics and use one promoted slot. No card is needed and there is no obligation to continue afterwards.

List your available rooms: ${ctaUrl}

To claim your 3 free months, create a provider account and reply to this email. We'll switch on Professional for three months without asking for payment details.

${senderName}

P.S. If RoomsNow is not relevant to your organisation, you can unsubscribe below. If it is, I'd genuinely value your feedback on what would make vacancy and referral management more useful for your team.

---
${brand.name} · ${brand.tagline}
Questions? Email ${brand.supportEmail}

You are receiving this provider invitation because your organisation may offer accommodation relevant to RoomsNow users.
Unsubscribe from RoomsNow marketing emails: ${RESEND_UNSUBSCRIBE_URL}`;
}

/**
 * The provider mailshot (see sendProviderMailshot in
 * server/actions/provider-mailshot.ts). Unlike renderPreLaunchInviteEmail, it
 * goes to providers who already have an account. Both of its kinds share this
 * layout: a promo-code send adds the offer panel with the code, and a news or
 * update send leaves it out. The subject and body are typed by an admin for
 * each send, so everything they supply is escaped before it reaches the HTML.
 */
export function renderProviderMailshotEmail(params: {
  kind: "PROMO" | "NEWS" | "CUSTOM" | "AUDIT";
  recipientName?: string;
  senderName: string;
  heading: string;
  bodyText: string;
  promoCode?: string;
  promoBlurb?: string;
  ctaLabel: string;
  ctaUrl: string;
}) {
  const { kind, recipientName, senderName, heading, bodyText, promoCode, promoBlurb, ctaLabel, ctaUrl } = params;
  const greeting = recipientName ? `Hi ${escapeHtml(recipientName)},` : "Hi,";
  const sender = escapeHtml(senderName);
  const label = escapeHtml(ctaLabel);
  const url = escapeHtml(ctaUrl);
  const promoBlock =
    kind === "PROMO" && promoCode
      ? mkRow(
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.pineDark}; border-radius:12px;">
                  <tr>
                    <td align="center" style="padding:26px 24px;">
                      <p style="margin:0; font-size:11px; font-weight:bold; letter-spacing:1.4px; text-transform:uppercase; color:${MKT.offerLabel};">Your code</p>
                      ${promoBlurb ? `<p style="margin:10px 0 0; font-size:15px; line-height:23px; color:${MKT.offerMuted};">${escapeHtml(promoBlurb)}</p>` : ""}
                      <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 0;">
                        <tr>
                          <td style="padding:12px 26px; background-color:#FFFFFF; border:2px dashed ${MKT.offerLabel}; border-radius:10px; font-family:'Courier New', Courier, monospace; font-size:22px; font-weight:bold; letter-spacing:2px; color:${COLORS.pineDark};">${escapeHtml(promoCode)}</td>
                        </tr>
                      </table>
                      <p style="margin:12px 0 0; font-size:12px; line-height:18px; color:${MKT.offerMuted};">Enter it at checkout when you choose a plan from your Membership page.</p>
                    </td>
                  </tr>
                </table>`,
          22,
        )
      : "";

  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">${greeting}</p>
                <div style="margin-top:14px;">${paragraphsHtml(bodyText, COLORS.inkSoft)}</div>`,
      34,
    ),
    promoBlock,
    kind === "PROMO" ? mkRow(mkSectionHeading("How to use it", "Three steps to your offer"), 36) + mkRow(mkSteps(PROMO_STEPS), 18) : "",
    kind === "NEWS" ? mkRow(mkSectionHeading("What you can do", "One place for your vacancies and referrals"), 30) + mkRow(mkFeatureGrid(withArt(PROVIDER_FEATURES)), 18) : "",
    kind === "NEWS"
      ? mkRow(mkNightPanel({ title: "Got an empty room?", text: "Put the light on. List it where referrers and people looking for a room are searching.", label, url }), 34)
      : mkRow(mkButton(label, url), 28),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${sender}</strong></p>`, 30),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ]
    .filter(Boolean)
    .join("\n            ");

  return nightDocument({
    preheader: escapeHtml(heading),
    scene: kind === "NEWS" ? "street" : "walk",
    ...splitHeadline(heading),
    button: kind === "CUSTOM" ? undefined : { label, url },
    rows,
    footerReason: "You are receiving this because your organisation has a RoomsNow provider account.",
  });
}

/** Plain-text fallback for renderProviderMailshotEmail. */
export function renderProviderMailshotText(params: {
  kind?: "PROMO" | "NEWS" | "CUSTOM" | "AUDIT";
  recipientName?: string;
  senderName: string;
  bodyText: string;
  promoCode?: string;
  promoBlurb?: string;
  ctaLabel: string;
  ctaUrl: string;
}) {
  const { recipientName, senderName, bodyText, promoCode, promoBlurb, ctaLabel, ctaUrl } = params;
  const greeting = recipientName ? `Hi ${recipientName},` : "Hi,";
  const lines = [greeting, "", bodyText.trim()];
  if (promoCode) {
    lines.push("", promoBlurb || "Your code:", `CODE: ${promoCode}`, "", "HOW TO USE IT", ...PROMO_STEPS.map((step, i) => `${i + 1}. ${step.title}. ${step.text}`));
  }
  if (params.kind === "NEWS") lines.push("", "WHAT YOU CAN DO", ...PROVIDER_FEATURES.map((item) => `- ${item.title}: ${item.text}`));
  lines.push(
    "",
    `${ctaLabel}: ${ctaUrl}`,
    "",
    senderName,
    "",
    "---",
    `${brand.name} · ${brand.tagline}`,
    `Questions? Email ${brand.supportEmail}`,
    "",
    "You are receiving this because your organisation has a RoomsNow provider account.",
    `Unsubscribe from RoomsNow marketing emails: ${RESEND_UNSUBSCRIBE_URL}`,
  );
  return lines.join("\n");
}

/** Three side-by-side price cards (stack on phones); the middle one can be highlighted. */
function mkPriceCards(items: { label: string; price: string; was?: string; detail: string; popular?: boolean }[]) {
  const cell = (item: (typeof items)[number], index: number) => {
    const hot = Boolean(item.popular);
    return `<td class="mk-stack${index ? " mk-gap" : ""}" width="${Math.floor(100 / items.length)}%" valign="top" style="padding:0 ${index === items.length - 1 ? 0 : 6}px 0 ${index === 0 ? 0 : 6}px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${hot ? COLORS.pineDark : COLORS.paper}; border:1px solid ${hot ? COLORS.pineDark : MKT.surfaceLine}; border-radius:12px;">
                        <tr><td style="padding:18px 16px;">
                          ${hot ? `<p style="margin:0 0 8px; font-size:10px; font-weight:bold; letter-spacing:1.2px; text-transform:uppercase; color:${MKT.offerLabel};">Most popular</p>` : ""}
                          <p style="margin:0; font-size:13px; font-weight:bold; color:${hot ? "#FFFFFF" : COLORS.ink};">${item.label}</p>
                          <p style="margin:6px 0 0; font-family:${MKT.serif}; font-size:24px; line-height:28px; color:${hot ? "#FFFFFF" : COLORS.pineDark};">${item.price}</p>
                          ${item.was ? `<p style="margin:4px 0 0; font-size:12px; color:${hot ? MKT.offerMuted : COLORS.inkFaint};"><span style="text-decoration:line-through;">${item.was}</span> &nbsp;<strong style="color:${hot ? "#FFFFFF" : COLORS.pine};">50% off</strong></p>` : ""}
                          <p style="margin:8px 0 0; font-size:13px; line-height:19px; color:${hot ? MKT.offerMuted : COLORS.inkSoft};">${item.detail}</p>
                        </td></tr>
                      </table>
                    </td>`;
  };
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${items.map(cell).join("")}</tr></table>`;
}

const WEBSITE_PACKAGES = [
  { label: "Single page", price: "&pound;249.50", was: "&pound;499", detail: "One well-built page: your services, the areas you cover and how to get in touch." },
  { label: "Brochure site", price: "From &pound;750", was: "&pound;1,500", detail: "Around five pages: home, accommodation, who you support, about and contact.", popular: true },
  { label: "Business site", price: "From &pound;1,500", was: "&pound;3,000", detail: "More pages, referral routes and features agreed in a written scope." },
];

/**
 * Pro Services: websites. A ready-made provider campaign (the "Websites" tab
 * on /admin/provider-mailshot) promoting website builds for housing
 * providers. The intro paragraph comes from the admin form so it can be
 * tweaked per send; the rest is fixed, in the same layout as the other
 * marketing emails. Prices match PRO_SERVICES.WEBSITE in lib/pro-services.ts.
 */
export function renderProWebsitesEmail(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const sender = escapeHtml(params.senderName);
  const label = escapeHtml(params.ctaLabel);
  const url = escapeHtml(params.ctaUrl);
  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">Hi {{{FIRST_NAME|there}}},</p>
                <div style="margin-top:14px;">${paragraphsHtml(params.intro, COLORS.inkSoft)}</div>`,
      34,
    ),
    mkRow(mkDemo("web", "A provider website being built: homes, eligibility and a Make a referral button", url), 24),
    mkRow(mkSectionHeading("Why it matters", "What a good website does for your service"), 34),
    mkRow(
      mkFeatureGrid(withArt([
        { icon: "check", title: "Look credible to commissioners", text: "Councils, probation and support teams check you online before they refer. A clear, professional site answers their questions first." },
        { icon: "mail", title: "A proper referral route", text: "A simple referral or enquiry form that comes straight to you, so professionals don't have to chase a phone number." },
        { icon: "user", title: "Explain who you support", text: "Set out your eligibility, support levels, areas and Housing Benefit position, so you get referrals that actually fit." },
        { icon: "search", title: "Get found on Google", text: "Built to load fast on phones and to be found when people search for accommodation in your area." },
        { icon: "home", title: "Show your homes properly", text: "Photos, room types and your RoomsNow adverts linked in, so people see live availability." },
        { icon: "shield", title: "Looked after for you", text: "Optional hosting and managed care: security updates, backups and small edits each month." },
      ])),
      16,
    ),
    mkRow(
      mkOfferPanel({
        figure: "50%",
        figureLabel: "off builds",
        title: "Half-price websites for RoomsNow providers",
        text: "Every website build is half price: a single page for &pound;249.50, a brochure site from &pound;750 and a business site from &pound;1,500.",
      }),
      30,
    ),
    mkRow(mkSectionHeading("Packages", "Half price, agreed in writing"), 34),
    mkRow(mkPriceCards(WEBSITE_PACKAGES), 16),
    mkRow(
      mkParagraph(
        `Keep it running with <strong>hosting at &pound;59/month</strong> (security updates and backups) or <strong>managed care at &pound;129/month</strong> (hosting plus up to an hour of edits each month). You pay 50% to book and 50% before launch, and your quote says exactly what&apos;s included, such as copywriting, domain and photography.`,
        true,
      ),
      18,
    ),
    mkRow(mkSectionHeading("How it works", "From first call to live site"), 34),
    mkRow(
      mkSteps([
        { title: "Tell us what you need", text: "Share your current site, if you have one, and what you want the new one to do. A short call is free." },
        { title: "Get a written quote", text: "We confirm the pages, features, timeline and any ongoing costs before you pay anything." },
        { title: "We build, you approve", text: "Book with a 50% deposit. You review the site before it goes live, then pay the balance." },
      ]),
      16,
    ),
    mkRow(
      mkNightPanel({
        title: "Get your website at half price",
        text: "Prefer to talk first? Reply to this email with your organisation name and the best time to call, and we&apos;ll get back to you within one working day.",
        label,
        url,
        after: "Available to Professional and Business members. You can pay a deposit online or ask for a free call first.",
      }),
      34,
    ),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${sender}</strong></p>`, 30),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return nightDocument({
    preheader: "Half-price websites for housing providers: clear referral routes, built for commissioners and phones, from £249.50.",
    scene: "hill",
    title: "Do you need a professional website?",
    accent: "Now half price.",
    button: { label, url },
    intro: `${brand.name} now builds websites for supported accommodation and HMO providers, so referrers can see what you offer and contact you in one step.`,
    rows,
    footerReason: "You are receiving this because your organisation has a RoomsNow provider account.",
  });
}

const ART_URL = `${/^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk"}/email-art`;
const artIcon = (name: string) => `<img src="${ART_URL}/icon-${name}.png" width="44" height="44" alt="" style="display:block; border:0; width:44px; height:44px;" />`;

/** A full-width picture row (PNG, with a text fallback if images are blocked). */
function mkPicture(src: string, alt: string, href?: string) {
  const img = `<img src="${src}" width="520" alt="${alt}" style="display:block; width:100%; max-width:520px; height:auto; border:0; border-radius:12px; font-family:${MKT.sans}; font-size:14px; color:${COLORS.inkSoft};" />`;
  return href ? `<a href="${href}" style="text-decoration:none;">${img}</a>` : img;
}

/** One row per sample PDF, with a document icon. */
function mkLinkList(items: { label: string; note: string; url: string }[]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items
    .map(
      (item, i) => `<tr><td style="padding-top:${i ? 10 : 0}px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${MKT.surfaceLine}; border-radius:12px;">
                    <tr>
                      <td width="56" valign="middle" style="padding:12px 0 12px 14px;"><a href="${item.url}">${artIcon("file")}</a></td>
                      <td valign="middle" style="padding:12px 14px;">
                        <a href="${item.url}" style="font-size:15px; font-weight:bold; color:${COLORS.pineDark}; text-decoration:none;">${item.label} &rarr;</a>
                        <p style="margin:3px 0 0; font-size:13px; line-height:19px; color:${COLORS.inkSoft};">${item.note}</p>
                      </td>
                    </tr>
                  </table>
                </td></tr>`,
    )
    .join("")}</table>`;
}

const FILE_AUDIT_SAMPLES = (base: string) => [
  { label: "Manager summary", note: "Every resident rated MAJOR, HIGH, MEDIUM or OK, with the issues that repeat across files.", url: `${base}/samples/file-audit-sample-summary.pdf` },
  { label: "Resident action plan", note: "Document check, findings, a risk-by-risk review and dated actions for one resident.", url: `${base}/samples/file-audit-sample-resident-plan.pdf` },
  { label: "Support worker action plan", note: "Each worker's residents and tasks, with tick boxes and a deadline.", url: `${base}/samples/file-audit-sample-worker-plan.pdf` },
];

/**
 * File Audit campaign for registered providers: picture, what it checks
 * (with icons), how it works, sample reports, the free daily checks, privacy.
 * `intro` is the admin's own opening paragraph(s).
 */
export function renderFileAuditEmail(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const sender = escapeHtml(params.senderName);
  const base = /^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk";
  const label = escapeHtml(params.ctaLabel);
  const url = escapeHtml(params.ctaUrl);
  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">Hi {{{FIRST_NAME|there}}},</p>
                <div style="margin-top:14px;">${paragraphsHtml(params.intro, COLORS.inkSoft)}</div>`,
      28,
    ),
    mkRow(mkDemo("audit", "A sample File Audit report: four made-up residents rated MAJOR, HIGH, MEDIUM and OK", url), 24),
    mkRow(mkSectionHeading("What it checks", "What a reviewer would pick up"), 30),
    mkRow(
      mkFeatureGrid([
        { icon: artIcon("clock"), title: "Late and batch-written notes", text: "Notes typed up after the session, after a records request, or several in one sitting." },
        { icon: artIcon("shield"), title: "Risk assessments", text: "Missing, late or overdue reviews, and risks in the notes that the risk assessment doesn't reflect." },
        { icon: artIcon("heart"), title: "Disclosures followed up", text: "Low mood, self-neglect or safeguarding concerns with no referral or risk update." },
        { icon: artIcon("calendar"), title: "Gaps in support", text: "Weeks with no sessions, no face-to-face contact, or dates that don't add up." },
        { icon: artIcon("user"), title: "Who gave the support", text: "Shared logins, blank workers and notes that don't say who delivered the session." },
        { icon: artIcon("list"), title: "An action plan to fix it", text: "A dated next step for every finding, a plan per resident and one per support worker." },
      ]),
      16,
    ),
    mkRow(mkSectionHeading("How it works", "Three steps, a few minutes"), 34),
    mkRow(
      mkSteps([
        { title: "Drop the files in", text: "Support notes, risk assessments, support plans and licences: PDF, Word, Excel, scans or one zip of a whole house." },
        { title: "See the price, then run", text: "The machine lists the residents it found and shows the exact price in credits before you start." },
        { title: "Get the reports and actions", text: "A manager summary, a plan per resident and per worker, and tasks you can tick off." },
      ]),
      16,
    ),
    mkRow(mkSectionHeading("See for yourself", "Sample reports"), 34),
    mkRow(mkLinkList(FILE_AUDIT_SAMPLES(base)), 16),
    mkRow(mkParagraph("Made-up residents and staff, in the real report format.", true), 10),
    mkRow(
      mkNightPanel({
        title: "Try it today at no cost",
        text: "Each day you can run 2 Mild or 2 Oversight checks free, up to 3 files each. After that you pay for what&apos;s in your files, and one resident&apos;s whole file never costs more than &pound;25.",
        label,
        url,
      }),
      34,
    ),
    mkRow(
      mkTintNote(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="top" width="56" style="padding-right:12px;">${artIcon("lock")}</td><td valign="top"><strong>Your files are never stored or shared.</strong> They&apos;re virus-scanned, read and deleted as soon as the check finishes. Names are removed before any AI review, and only your organisation sees the results. File Audit flags things for a manager to look into; it isn&apos;t legal advice.</td></tr></table>`),
      26,
    ),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${sender}</strong></p>`, 30),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return nightDocument({
    preheader: "Check support notes, risk assessments and documents before you send them. Free checks every day.",
    scene: "street",
    title: "Ready for the next records request?",
    accent: "Check your files first.",
    button: { label, url },
    intro: "File Audit checks your residents&apos; records the way a council or housing association reviewer would, and tells you exactly what to fix.",
    rows,
    footerReason: "You are receiving this because your organisation has a RoomsNow provider account.",
  });
}

/** Plain-text fallback for renderFileAuditEmail. */
export function renderFileAuditText(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const base = /^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk";
  return [
    "READY FOR THE NEXT RECORDS REQUEST? FILE AUDIT ON ROOMSNOW",
    "",
    "Hi {{{FIRST_NAME|there}}},",
    "",
    params.intro.trim(),
    "",
    "WHAT IT CHECKS",
    "- Late and batch-written notes",
    "- Risk assessments: missing, late, overdue, or not matching the notes",
    "- Disclosures with no referral or risk update",
    "- Gaps in support and dates that don't add up",
    "- Who gave the support: shared logins and unnamed workers",
    "- An action plan: a dated step for every finding, per resident and per worker",
    "",
    "HOW IT WORKS",
    "1. Drop the files in (PDF, Word, Excel, scans or a zip).",
    "2. See the residents found and the exact price, then run.",
    "3. Get the reports and the action plans.",
    "",
    "SAMPLE REPORTS (made-up residents, real format)",
    ...FILE_AUDIT_SAMPLES(base).map((x) => `- ${x.label}: ${x.url}`),
    "",
    "FREE EVERY DAY: 2 Mild or 2 Oversight checks, up to 3 files each. One resident's whole file never costs more than £25.",
    "",
    `${params.ctaLabel}: ${params.ctaUrl}`,
    "",
    "Your files are never stored or shared. They're read and deleted as soon as the check finishes, names are removed before any AI review, and only your organisation sees the results.",
    "",
    "Kind regards,",
    params.senderName,
  ].join("\n");
}

/** Auditwell's own site and sales contact; the video's last screen shows the same details. */
const AUDITWELL_SITE = "https://auditwell.co.uk";
const AUDITWELL_PHONE = "07542 473868";
const AUDITWELL_VIDEO = `${/^https:\/\//.test(APP_URL) ? APP_URL : "https://www.roomsnow.co.uk"}/auditwell`;
/** Auditwell's colours in place of RoomsNow's. */
const AUDITWELL_THEME: [string, string][] = [
  [COLORS.pine, "#0B6583"],
  [COLORS.pineDark, "#094F67"],
  [COLORS.ink, "#08242F"],
];
const AUDITWELL_DARK = "#061A21";
const AUDITWELL_STATS = [
  { figure: "£6.2m", text: "of Housing Benefit five pilot councils estimated they stopped being paid in error, 2020 to 2021." },
  { figure: "1,285", text: "claims in those pilots where the council decided the housing didn't meet the definition." },
  { figure: "£108m", text: "gap in 2021-22 between what councils paid for supported housing and what the government gave back." },
];
const AUDITWELL_SOURCES = [
  { label: "Government evaluation of the pilots, 2022", url: "https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/1068653/Evaluation_of_the_supported_housing_oversight_pilots.pdf" },
  { label: "National Audit Office, 2023", url: "https://www.nao.org.uk/wp-content/uploads/2023/05/investigation-into-supported-housing-summary.pdf" },
];
const AUDITWELL_CHECKS = [
  { icon: "page", title: "Missing pages", text: "The licence, needs assessment, support plan or review that should be on file and isn't." },
  { icon: "sign", title: "Missing signatures", text: "Forms and agreements nobody signed or dated." },
  { icon: "clock", title: "Out-of-date records", text: "Plans and risk assessments that are overdue a review." },
  { icon: "note", title: "Support nobody can see", text: "Visits not written down, copied notes, and risks with no follow-up." },
];
const AUDITWELL_APPEALS = [
  { title: "Know where each file stands", text: "See what your evidence shows, and what it doesn't, before you reply to the council." },
  { title: "Put your case on solid records", text: "Signed licences, outcome-based plans, regular reviews and dated notes help show the support was real." },
  { title: "Fix gaps the honest way", text: "Add new, dated entries from today. Never rewrite or backdate an old record." },
];
const AUDITWELL_STEPS = [
  { title: "Add your files", text: "Bring in the paperwork you already have." },
  { title: "See what needs attention", text: "Each audit shows where the gaps are and what to do about them." },
  { title: "Your team decides", text: "The software suggests. A person checks every audit and signs it off." },
];
const AUDITWELL_LINKS = [
  { label: "See how Auditwell works", url: `${AUDITWELL_SITE}/#how` },
  { label: "Read the rules in plain English", url: `${AUDITWELL_SITE}/whitepaper.html` },
  { label: "Ask us a question", url: `${AUDITWELL_SITE}/#contact` },
];
const AUDITWELL_DEADLINE = "You usually have one month from the date on the decision letter to ask the council to look again, or to appeal. That's little time to rebuild a file.";
const AUDITWELL_DEMO = "We'll show you a full audit on made-up files and answer your questions.";
const AUDITWELL_SMALL_PRINT = "Auditwell can't promise that a claim will be paid, that money won't be asked for back, or that an appeal will succeed. The council or tribunal decides. This email is general information, not legal advice.";

/** Auditwell (audit CRM) campaign in Auditwell's own look: clawbacks, appeals, how it works, book a demo. */
export function renderAuditwellEmail(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const label = escapeHtml(params.ctaLabel);
  const url = escapeHtml(params.ctaUrl);
  const tel = `<a href="tel:${AUDITWELL_PHONE.replace(" ", "")}" style="color:#FFFFFF; font-weight:bold;">${AUDITWELL_PHONE}</a>`;
  const whiteButton = mkWhiteButton(label, url);

  const masthead = `<tr>
              <td bgcolor="${AUDITWELL_DARK}" style="background-color:${AUDITWELL_DARK}; padding:0;">
                <a href="${AUDITWELL_SITE}" style="color:#FFFFFF; text-decoration:none;"><img src="${AUDITWELL_VIDEO}/auditwell-hero.jpg" width="600" alt="Auditwell" style="display:block; width:100%; height:auto; border:0; font-family:${MKT.sans}; font-size:28px; font-weight:bold; color:#FFFFFF;" /></a>
              </td>
            </tr>
            <tr>
              <td class="mk-px" align="center" bgcolor="${AUDITWELL_DARK}" style="background-color:${AUDITWELL_DARK}; padding:14px 40px 40px; text-align:center;">
                <h1 class="mk-h1" style="margin:0; font-family:${MKT.sans}; font-size:36px; line-height:42px; font-weight:bold; letter-spacing:-0.5px; color:#FFFFFF;">Help prevent clawbacks.<br /><span style="color:#8FD6EA;">Help win appeals.</span></h1>
                <p style="margin:16px 0 26px; font-size:17px; line-height:26px; color:#D5E6EC;">Know what's missing from your support files before the council asks.</p>
                ${whiteButton}
                <p style="margin:18px 0 0; font-size:14px; line-height:20px;"><a href="${AUDITWELL_SITE}" style="color:#8FD6EA;">auditwell.co.uk</a></p>
              </td>
            </tr>`;

  const stats = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${AUDITWELL_STATS.map(
    (s, i) => `<td class="mk-stack${i ? " mk-gap" : ""}" width="33%" valign="top" style="padding:0 ${i === 2 ? 0 : 6}px 0 ${i ? 6 : 0}px;">
                    <p style="margin:0; font-size:32px; line-height:36px; font-weight:bold; letter-spacing:-0.5px; color:${COLORS.pine};">${s.figure}</p>
                    <p style="margin:6px 0 0; font-size:13px; line-height:19px; color:${COLORS.inkSoft};">${s.text}</p>
                  </td>`,
  ).join("")}</tr></table>
                <p style="margin:14px 0 0; font-size:12px; line-height:18px; color:${COLORS.inkFaint};">Sources: ${AUDITWELL_SOURCES.map((s) => `<a href="${s.url}" style="color:${COLORS.inkFaint};">${s.label}</a>`).join("; ")}.</p>`;

  const links = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${AUDITWELL_LINKS.map(
    (l) => `<tr><td style="padding:14px 0; border-top:1px solid ${MKT.surfaceLine};"><a href="${l.url}" style="font-size:15px; font-weight:bold; color:${COLORS.pine}; text-decoration:none;">${l.label} &rarr;</a></td></tr>`,
  ).join("")}</table>`;

  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">Hi {{{FIRST_NAME|there}}},</p>
                <div style="margin-top:14px;">${paragraphsHtml(params.intro, COLORS.inkSoft)}</div>`,
      34,
    ),
    mkRow(mkSectionHeading("Why it matters now", "Councils are looking harder at files"), 36),
    mkRow(stats, 18),
    mkRow(mkSectionHeading("Help prevent clawbacks", "Find the gaps while you can still fix them"), 40),
    mkRow(mkFeatureGrid(AUDITWELL_CHECKS.map((c) => ({ ...c, icon: `<img src="${AUDITWELL_VIDEO}/icon-${c.icon}.png" width="44" height="44" alt="" style="display:block; border:0; width:44px; height:44px;" />` }))), 16),
    mkRow(mkSectionHeading("Help win appeals", "Go in with evidence, not a scramble"), 40),
    mkRow(mkParagraph(AUDITWELL_DEADLINE, true), 12),
    mkRow(mkSteps(AUDITWELL_APPEALS), 18),
    mkRow(mkButton(label, url), 32),
    mkRow(mkSectionHeading("See it in action", "Auditwell in one minute"), 40),
    mkRow(mkPicture(`${AUDITWELL_VIDEO}/auditwell-video.jpg`, "Watch the 1-minute Auditwell video", `${AUDITWELL_VIDEO}/auditwell-promo.mp4`), 16),
    mkRow(mkSectionHeading("How it works", "Three steps, and a person signs off"), 40),
    mkRow(mkSteps(AUDITWELL_STEPS), 16),
    mkRow(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${AUDITWELL_DARK}" style="background-color:${AUDITWELL_DARK}; border-radius:14px;"><tr><td align="center" style="padding:32px 26px; text-align:center;">
                  <p style="margin:0; font-size:25px; line-height:31px; font-weight:bold; color:#FFFFFF;">Book your demo</p>
                  <p style="margin:10px 0 22px; font-size:15px; line-height:23px; color:#D5E6EC;">${AUDITWELL_DEMO}</p>
                  ${whiteButton}
                  <p style="margin:18px 0 0; font-size:14px; line-height:21px; color:#D5E6EC;">Or reply to this email, or call ${tel}</p>
                </td></tr></table>`,
      40,
    ),
    mkRow(mkSectionHeading("Find out more", "On auditwell.co.uk"), 36),
    mkRow(links, 14),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${escapeHtml(params.senderName)}</strong><br />Auditwell by RoomsNow</p>`, 22),
    mkRow(`<p style="margin:0; font-size:12px; line-height:19px; color:${COLORS.inkFaint};">${AUDITWELL_SMALL_PRINT}</p>`, 24),
    `<tr><td style="padding:30px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  const html = marketingDocument({
    preheader: "Know what's missing from your support files before the council asks. Book a demo at auditwell.co.uk.",
    badge: "Auditwell",
    heroTitle: "",
    masthead,
    rows,
    footerReason: "You are receiving this because your organisation has a RoomsNow provider account.",
  });
  return AUDITWELL_THEME.reduce((out, [from, to]) => out.replaceAll(from, to), html);
}

/** Plain-text fallback for renderAuditwellEmail. */
export function renderAuditwellText(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const steps = (items: { title: string; text: string }[]) => items.map((s, i) => `${i + 1}. ${s.title}. ${s.text}`);
  return [
    "HELP PREVENT CLAWBACKS. HELP WIN APPEALS.",
    "Auditwell, from RoomsNow: auditwell.co.uk",
    "",
    "Hi {{{FIRST_NAME|there}}},",
    "",
    params.intro.trim(),
    "",
    `${params.ctaLabel}: ${params.ctaUrl}`,
    "",
    "COUNCILS ARE LOOKING HARDER AT FILES",
    ...AUDITWELL_STATS.map((s) => `- ${s.figure} ${s.text}`),
    ...AUDITWELL_SOURCES.map((s) => `Source: ${s.label}, ${s.url}`),
    "",
    "HELP PREVENT CLAWBACKS: FIND THE GAPS WHILE YOU CAN STILL FIX THEM",
    ...AUDITWELL_CHECKS.map((c) => `- ${c.title}: ${c.text}`),
    "",
    "HELP WIN APPEALS: GO IN WITH EVIDENCE, NOT A SCRAMBLE",
    AUDITWELL_DEADLINE,
    ...steps(AUDITWELL_APPEALS),
    "",
    `Watch the 1-minute video: ${AUDITWELL_VIDEO}/auditwell-promo.mp4`,
    "",
    "HOW IT WORKS",
    ...steps(AUDITWELL_STEPS),
    "",
    "BOOK YOUR DEMO",
    `${AUDITWELL_DEMO} ${params.ctaUrl}`,
    `Or reply to this email, or call ${AUDITWELL_PHONE}.`,
    "",
    "FIND OUT MORE",
    ...AUDITWELL_LINKS.map((l) => `- ${l.label}: ${l.url}`),
    "",
    "Kind regards,",
    params.senderName,
    "Auditwell by RoomsNow",
    "",
    AUDITWELL_SMALL_PRINT,
    "",
    "---",
    "You are receiving this because your organisation has a RoomsNow provider account.",
    `Unsubscribe from RoomsNow marketing emails: ${RESEND_UNSUBSCRIBE_URL}`,
  ].join("\n");
}

/** Plain-text fallback for renderProWebsitesEmail. */
export function renderProWebsitesText(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  return `DO YOU NEED A PROFESSIONAL WEBSITE? HALF-PRICE WEBSITES FOR ROOMSNOW PROVIDERS

Hi {{{FIRST_NAME|there}}},

${params.intro.trim()}

WHAT A GOOD WEBSITE DOES FOR YOUR SERVICE
- Look credible to commissioners: councils, probation and support teams check you online before they refer.
- A proper referral route: an enquiry or referral form that comes straight to you.
- Explain who you support: eligibility, support levels, areas and Housing Benefit position.
- Get found on Google: fast on phones and built to be found in local searches.
- Show your homes properly: photos, room types and your RoomsNow adverts linked in.
- Looked after for you: optional hosting and managed care.

PACKAGES (HALF PRICE)
- Single page: £249.50 (was £499)
- Brochure site (around five pages): from £750 (was £1,500)
- Business site: from £1,500 (was £3,000)
Hosting £59/month or managed care £129/month. 50% to book, 50% before launch. Your written quote says exactly what's included.

HOW IT WORKS
1. Tell us what you need. A short call is free.
2. Get a written quote before you pay anything.
3. We build, you approve, then it goes live.

${params.ctaLabel}: ${params.ctaUrl}
Available to Professional and Business members. Prefer to talk first? Reply to this email.

Kind regards,
${params.senderName}

---
${brand.name} · ${brand.tagline}
Questions? Email ${brand.supportEmail}

You are receiving this because your organisation has a RoomsNow provider account.
Unsubscribe from RoomsNow marketing emails: ${RESEND_UNSUBSCRIBE_URL}`;
}

// ---------------------------------------------------------------- people looking


/** Numbered steps: how RoomsNow connects someone with the right room. */
function mkSteps(steps: { title: string; text: string }[]) {
  return steps
    .map(
      (step, index) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:${index === 0 ? 0 : 14}px;">
                  <tr>
                    <td valign="top" width="44" style="padding-right:14px;">
                      <div style="width:34px; height:34px; border-radius:17px; background-color:${MKT.tint}; border:1px solid ${MKT.tintLine}; text-align:center; font-family:${MKT.serif}; font-size:17px; line-height:34px; color:${COLORS.pineDark};">${index + 1}</div>
                    </td>
                    <td valign="top">
                      <p style="margin:4px 0 0; font-size:15px; font-weight:bold; color:${COLORS.ink};">${escapeHtml(step.title)}</p>
                      <p style="margin:4px 0 0; font-size:14px; line-height:21px; color:${COLORS.inkSoft};">${escapeHtml(step.text)}</p>
                    </td>
                  </tr>
                </table>`,
    )
    .join("");
}

/**
 * "About RoomsNow" for people looking for a room. One design, two uses:
 * - `welcome`: sent automatically when someone confirms their email address.
 * - `broadcast`: the admin mailshot to everyone already registered (Resend
 *   fills in {{{FIRST_NAME}}} and the unsubscribe link).
 */
export function renderSeekerAboutEmail(params: {
  mode: "welcome" | "broadcast";
  appUrl: string;
  /** Used for the welcome email. Broadcasts use Resend's first-name merge tag. */
  firstName?: string;
  /** Optional personal note from the sender, shown under the greeting. Plain text. */
  note?: string;
  senderName?: string;
}) {
  const { mode, appUrl, firstName, note, senderName } = params;
  const link = (path: string) => `${appUrl}${path}`;
  const greeting =
    mode === "broadcast" ? "Hi {{{FIRST_NAME|there}}}," : firstName ? `Hi ${escapeHtml(firstName)},` : "Hi,";
  const opening =
    mode === "welcome"
      ? "Thank you for joining RoomsNow. Looking for somewhere to live can be stressful, and we're really glad you're here. This email explains who we are, what we offer and how we'll help you find the right room."
      : "Thank you for being part of RoomsNow. We wanted to share who we are, everything RoomsNow offers and how we help people like you find the right room.";

  const services = WELCOME_SERVICES.map((service) => ({
    icon: artIcon(service.icon),
    title: escapeHtml(service.title),
    text: `${escapeHtml(service.body)}<br /><a href="${link(service.href)}" style="display:inline-block; margin-top:6px; font-weight:bold; color:${COLORS.pine}; text-decoration:none;">${escapeHtml(service.cta)} &rarr;</a>`,
  }));

  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">${greeting}</p>
                ${mkParagraph(opening)}
                ${note ? `<div style="margin-top:14px;">${paragraphsHtml(note, COLORS.inkSoft)}</div>` : ""}`,
      34,
    ),
    mkRow(
      `${mkSectionHeading("About us", "Who we are")}
                ${mkParagraph("RoomsNow is a UK website for HMO rooms, supported accommodation and move-on housing. We bring together people looking for a room, the providers who have rooms, and the support workers, councils and agencies who help people find a home, so the right person finds the right room, faster.")}
                ${mkParagraph("Every advert shows real availability, rent, the support on offer and who the room is for, in plain English. Providers can be checked and vetted, and you talk to them directly.")}`,
    ),
    mkRow(
      mkOfferPanel({
        figure: "&pound;0",
        figureLabel: "Always free",
        title: "Free for people looking for a room",
        text: "You never pay to search, message providers, request a room or get alerts.",
      }),
      24,
    ),
    mkRow(`${mkSectionHeading("How it works", "How we connect you with the right room")}<div style="margin-top:18px;">${mkSteps(WELCOME_STEPS)}</div>`),
    mkRow(`${mkSectionHeading("What we offer", "Everything RoomsNow can do for you")}<div style="margin-top:18px;">${mkFeatureGrid(services)}</div>`),
    mkRow(
      mkTintNote(
        `<strong>Tip: ${escapeHtml(WELCOME_TIP.title.toLowerCase())}.</strong> ${WELCOME_TIP.points.map(escapeHtml).join(" ")}`,
      ),
      24,
    ),
    mkRow(
      mkNightPanel({
        title: "Ready to look?",
        text: "Search rooms by area, support need and move-in date.",
        label: "Find a room",
        url: link("/search"),
        after: `or <a href="${link("/eligibility")}" style="color:${NIGHT_SKY};">check what fits you in two minutes</a>`,
      }),
      30,
    ),
    mkRow(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FBEFE9; border-radius:12px;">
                  <tr><td style="padding:16px 20px; font-size:13.5px; line-height:21px; color:${COLORS.inkSoft};">
                    <strong style="color:#A45512;">Need help right now?</strong> Call <strong style="color:${COLORS.ink};">999</strong> in an emergency, <strong style="color:${COLORS.ink};">111</strong> for urgent mental health help, or Samaritans free on <strong style="color:${COLORS.ink};">116 123</strong>, day or night.
                    <a href="${link("/support-services")}" style="color:#A45512; font-weight:bold;">More support services</a>
                  </td></tr>
                </table>`,
      26,
    ),
    mkRow(
      `<p style="margin:0; font-size:15px; line-height:23px; color:${COLORS.ink};">Thank you again for choosing RoomsNow. We're here to help you find a place to call home.</p>
                <p style="margin:14px 0 0; font-size:15px; line-height:22px; color:${COLORS.ink};">Warm regards,<br /><strong>${senderName ? `${escapeHtml(senderName)} and the RoomsNow team` : "The RoomsNow team"}</strong></p>`,
      26,
    ),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return nightDocument({
    preheader:
      mode === "welcome"
        ? "Thank you for joining. Here's who we are and how we'll help you find the right room."
        : "Who we are, what we offer, and how we help you find the right room.",
    scene: "hill",
    title: "Find the right room,",
    accent: "with the right support",
    button: { label: "Find a room", url: link("/search") },
    intro:
      mode === "welcome"
        ? "Thank you for joining. RoomsNow is free for anyone looking for a room."
        : "Thank you for being part of RoomsNow. Here's how we help you find a place to call home.",
    rows,
    footerReason: mode === "broadcast" ? "You are receiving this because you have a RoomsNow account." : undefined,
  });
}

/** Plain-text version of renderSeekerAboutEmail. */
export function renderSeekerAboutText(params: { mode: "welcome" | "broadcast"; appUrl: string; firstName?: string; note?: string; senderName?: string }) {
  const { mode, appUrl, firstName, note, senderName } = params;
  const lines = [
    mode === "broadcast" ? "Hi {{{FIRST_NAME|there}}}," : `Hi ${firstName ?? ""},`.replace(" ,", ","),
    "",
    mode === "welcome" ? "Thank you for joining RoomsNow. We're really glad you're here." : "Thank you for being part of RoomsNow.",
  ];
  if (note) lines.push("", note.trim());
  lines.push(
    "",
    "WHO WE ARE",
    "RoomsNow is a UK website for HMO rooms, supported accommodation and move-on housing. We bring together people looking for a room, providers, and the support workers, councils and agencies who help, so the right person finds the right room, faster.",
    "",
    "It's free for people looking for a room. You never pay to search, message providers, request a room or get alerts.",
    "",
    "HOW WE CONNECT YOU WITH THE RIGHT ROOM",
    ...WELCOME_STEPS.map((step, index) => `${index + 1}. ${step.title}: ${step.text}`),
    "",
    "WHAT WE OFFER",
    ...WELCOME_SERVICES.map((service) => `- ${service.title}: ${service.body} ${appUrl}${service.href}`),
    "",
    `TIP: ${WELCOME_TIP.points.join(" ")}`,
    "",
    `Find a room: ${appUrl}/search`,
    "",
    "Need help right now? 999 in an emergency, 111 for urgent mental health help, Samaritans 116 123 (free, 24/7).",
    "",
    "Warm regards,",
    senderName ? `${senderName} and the RoomsNow team` : "The RoomsNow team",
    "",
    "---",
    `${brand.name} · ${brand.tagline}`,
    `Questions? Email ${brand.supportEmail}`,
  );
  if (mode === "broadcast") {
    lines.push("", "You are receiving this because you have a RoomsNow account.", `Unsubscribe from RoomsNow marketing emails: ${RESEND_UNSUBSCRIBE_URL}`);
  }
  return lines.join("\n");
}
// ---------------------------------------------------------------- membership ending

export type MembershipExpiryEmail = {
  firstName?: string;
  planName: string;
  endsOn: string;
  /** "in 7 days", "tomorrow"... */
  endsIn: string;
  /** What stops when the plan ends, already plain text. */
  losing: string[];
  renewUrl: string;
  advertsUrl: string;
};

/** The six things that decide how many good referrals a provider gets. */
export const REFERRAL_CHECKLIST = [
  { icon: "&#9719;", title: "Reply within a day", text: "Fast repliers rank higher in search. Leave someone waiting 14 days and your adverts show \u201cmay be slow to reply\u201d." },
  { icon: "&#10003;", title: "Keep availability current", text: "Mark rooms let as soon as they fill and add new vacancies the day they come up. Referrers trust adverts that are up to date." },
  { icon: "&#9998;", title: "Say who you support", text: "Fill in support needs, eligibility, support hours and your Housing Benefit position, so you get referrals that fit." },
  { icon: "&#8962;", title: "Add real photos", text: "Bright photos of the room, kitchen and bathroom. Adverts with several photos get more enquiries." },
  { icon: "&#9733;", title: "Get verified", text: "The verified badge shows referrers you\u2019ve passed our identity and document checks." },
  { icon: "&#9993;", title: "Answer referrals properly", text: "Accept or decline each referral with a short reason. Referrers come back to providers who close the loop." },
];

export function renderMembershipExpiryEmail(params: MembershipExpiryEmail) {
  const plan = escapeHtml(params.planName);
  const rows = [
    mkRow(
      `<p style="margin:0; font-size:16px; line-height:26px; color:${COLORS.ink};">Hi ${escapeHtml(params.firstName || "there")},</p>` +
        mkParagraph(`Your <strong>${plan}</strong> membership ends <strong>${escapeHtml(params.endsIn)}</strong>, on ${escapeHtml(params.endsOn)}. Renew now and nothing changes for the people and referrers looking at your adverts.`),
      34,
    ),
    params.losing.length
      ? mkRow(
          mkTintNote(
            `<strong>If it ends, you lose:</strong><br />` + params.losing.map((item) => `&bull; ${escapeHtml(item)}`).join("<br />"),
          ),
          22,
        )
      : "",
    `<tr>
              <td class="mk-px" align="center" style="padding:28px 40px 0;">
                ${mkButton("Renew my membership", escapeHtml(params.renewUrl))}
              </td>
            </tr>`,
    mkRow(mkSectionHeading("Keep the referrals coming", "What gets providers the best referrals"), 38),
    mkRow(mkFeatureGrid(REFERRAL_CHECKLIST), 16),
    mkRow(
      mkParagraph(
        `It takes about ten minutes to <a href="${escapeHtml(params.advertsUrl)}" style="color:${COLORS.pine}; font-weight:bold;">check your adverts</a> against this list. Questions about your plan? Just reply to this email.`,
        true,
      ),
      24,
    ),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>The ${brand.name} team</strong></p>`, 28),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return marketingDocument({
    preheader: escapeHtml(`Your ${params.planName} membership ends ${params.endsIn}. Renew to keep your adverts working for you.`),
    badge: "Membership",
    heroEyebrow: "Membership ending",
    heroTitle: `Your ${plan} membership ends ${escapeHtml(params.endsIn)}`,
    heroIntro: "Renew to keep your adverts working for you, and use the checklist below to get more of the right referrals.",
    rows,
  });
}

export function renderMembershipExpiryText(params: MembershipExpiryEmail) {
  const strip = (html: string) => html.replace(/&#?\w+;/g, "").replace(/<[^>]+>/g, "").trim();
  return [
    `Hi ${params.firstName || "there"},`,
    `Your ${params.planName} membership ends ${params.endsIn}, on ${params.endsOn}. Renew now and nothing changes for the people and referrers looking at your adverts.`,
    params.losing.length ? `If it ends, you lose:\n${params.losing.map((item) => `- ${item}`).join("\n")}` : "",
    `Renew my membership: ${params.renewUrl}`,
    `WHAT GETS PROVIDERS THE BEST REFERRALS\n${REFERRAL_CHECKLIST.map((item) => `- ${strip(item.title)}: ${item.text}`).join("\n")}`,
    `Check your adverts: ${params.advertsUrl}`,
    `Kind regards,\nThe ${brand.name} team`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const gbp = (pence: number) => `&pound;${pence % 100 ? (pence / 100).toFixed(2) : pence / 100}`;
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&pound;/g, "£").replace(/&apos;/g, "'");

type VisibilityPackage = { icon: string; title: string; from: string; unit: string; options: { label: string; price: string }[]; text: string; popular?: boolean };

/** The paid ways to fill rooms faster, priced from the same constants checkout charges. */
function visibilityPackages(): VisibilityPackage[] {
  const monthly = (key: string) => PRO_BUYABLES.find((item) => item.key === key)?.amount ?? 0;
  return [
    {
      icon: "bolt",
      title: "Boost an advert",
      from: gbp(BOOST_PACKAGES.SINGLE.amount),
      unit: "per boost",
      options: Object.values(BOOST_PACKAGES).map((p) => ({ label: p.label, price: gbp(p.amount) })),
      text: "Moves your advert up the search results for 24 hours. The newest boost gets top priority for the first 3 hours. Use it the day a room comes free. Credits never expire.",
    },
    {
      icon: "star",
      title: "Sponsor an advert",
      from: gbp(SPONSOR_PACKAGES.WEEK.amount),
      unit: "for 7 days",
      options: Object.values(SPONSOR_PACKAGES).map((p) => ({ label: p.label, price: gbp(p.amount) })),
      text: "Pins your advert to the first page of every matching search, labelled Sponsored. Longer slots rank above shorter ones.",
      popular: true,
    },
    {
      icon: "chat",
      title: "WhatsApp enquiry button",
      from: WHATSAPP_ADDON_LABEL.replace("£", "&pound;").replace("/month", ""),
      unit: "a month",
      options: [
        { label: "Professional plan add-on", price: WHATSAPP_ADDON_LABEL.replace("£", "&pound;") },
        { label: "Business plan", price: "Included" },
      ],
      text: "Puts a WhatsApp button on your adverts, so referrers and people looking for a room can message you from their phone in one tap.",
    },
    {
      icon: "home",
      title: "Homepage spotlight",
      from: gbp(SPOTLIGHT_PACKAGES.WEEK.amount),
      unit: "for 7 days",
      options: Object.values(SPOTLIGHT_PACKAGES).map((p) => ({ label: p.label, price: gbp(p.amount) })),
      text: "Your organisation in the labelled spotlight directly under the RoomsNow homepage search, the first thing every visitor sees.",
    },
    {
      icon: "calendar",
      title: "Always-on visibility",
      from: gbp(monthly("visibility_sponsor")),
      unit: "a month",
      options: [
        { label: "One advert kept sponsored", price: `${gbp(monthly("visibility_sponsor"))}/month` },
        { label: "30 boosts every month", price: `${gbp(monthly("visibility_boosts"))}/month` },
      ],
      text: "Never re-buy: keeps an advert sponsored, or tops up 30 boosts, every month automatically.",
    },
  ];
}

/** Industry figures, each with its source. Wording says whose claim it is. */
const VISIBILITY_SOURCES = [
  {
    text: "SpareRoom, the UK&apos;s biggest flatshare site, says its upgraded Bold ads get on average twice as many enquiries, and that Bold advertisers fill their rooms 7 days faster.",
    source: "SpareRoom, Why upgrade to Bold",
    url: "https://www.spareroom.co.uk/content/secure/why-bold",
  },
  {
    text: "Ofcom&apos;s Online Nation 2025 report found 90% of UK adults use WhatsApp, so a WhatsApp button meets most people in an app they already have open.",
    source: "Ofcom, Online Nation 2025",
    url: "https://www.ofcom.org.uk/media-use-and-attitudes/online-habits/from-apps-to-ai-search-how-the-uk-goes-online-in-2025",
  },
];

/** One full-width package card: icon, name, big "from" price, then every option as a price row. */
function mkPackageCard(p: VisibilityPackage, ctaUrl: string) {
  const hot = Boolean(p.popular);
  const ink = hot ? "#FFFFFF" : COLORS.ink;
  const soft = hot ? MKT.offerMuted : COLORS.inkSoft;
  const line = hot ? "rgba(255,255,255,0.22)" : MKT.surfaceLine;
  const options = p.options
    .map(
      (o) => `<tr>
                            <td style="padding:10px 0; border-top:1px solid ${line}; font-size:15px; color:${ink};">${o.label}</td>
                            <td align="right" style="padding:10px 0; border-top:1px solid ${line}; font-size:17px; font-weight:bold; color:${ink}; white-space:nowrap;">${o.price}</td>
                          </tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${hot ? COLORS.pineDark : COLORS.paper}; border:${hot ? 2 : 1}px solid ${hot ? COLORS.pineDark : MKT.surfaceLine}; border-radius:14px;">
                  <tr><td style="padding:22px 24px;">
                    ${hot ? `<p style="margin:0 0 10px; font-size:11px; font-weight:bold; letter-spacing:1.4px; text-transform:uppercase; color:${MKT.offerLabel};">Most popular</p>` : ""}
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                      <td width="56" valign="middle" style="padding-right:12px;">${artIcon(p.icon)}</td>
                      <td valign="middle"><p style="margin:0; font-size:20px; line-height:26px; font-weight:bold; color:${ink};">${p.title}</p></td>
                      <td align="right" valign="middle" style="padding-left:12px; white-space:nowrap;">
                        <p style="margin:0; font-size:11px; font-weight:bold; letter-spacing:1.2px; text-transform:uppercase; color:${soft};">From</p>
                        <p style="margin:2px 0 0; font-family:${MKT.serif}; font-size:38px; line-height:40px; color:${hot ? "#FFFFFF" : COLORS.pineDark};">${p.from}</p>
                        <p style="margin:2px 0 0; font-size:12px; color:${soft};">${p.unit}</p>
                      </td>
                    </tr></table>
                    <p style="margin:14px 0 14px; font-size:15px; line-height:23px; color:${soft};">${p.text}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${options}</table>
                    <p style="margin:14px 0 0;"><a href="${ctaUrl}" style="font-size:15px; font-weight:bold; color:${hot ? "#FFFFFF" : COLORS.pine}; text-decoration:underline;">Get this package &rarr;</a></p>
                  </td></tr>
                </table>`;
}

/**
 * "Fill your rooms" campaign for registered providers: every paid
 * visibility option as a large package card with its prices, then cited
 * industry figures. `intro` is the admin's own opening paragraph(s).
 */
export function renderVisibilityEmail(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  const sender = escapeHtml(params.senderName);
  const label = escapeHtml(params.ctaLabel);
  const url = escapeHtml(params.ctaUrl);
  const rows = [
    mkRow(
      `<p style="margin:0; font-size:17px; line-height:27px; color:${COLORS.ink};">Hi {{{FIRST_NAME|there}}},</p>
                <div style="margin-top:14px; font-size:16px;">${paragraphsHtml(params.intro, COLORS.inkSoft)}</div>`,
      28,
    ),
    mkRow(mkDemo("boost", "A boosted advert moving to the top of the search results", url), 24),
    mkRow(mkSectionHeading("Packages and prices", "Pick how you want to fill your rooms"), 38),
    ...visibilityPackages().map((p, i) => mkRow(mkPackageCard(p, url), i === 0 ? 18 : 14)),
    mkRow(mkSectionHeading("Why it works", "Seen first means filled first"), 38),
    mkRow(
      VISIBILITY_SOURCES.map((s, i) => mkParagraph(`${s.text} <a href="${s.url}" style="color:${COLORS.pine};">Source: ${s.source}</a>`, i === 0)).join(""),
      16,
    ),
    mkRow(
      mkNightPanel({
        title: "Got an empty room today?",
        text: `Boost it now from ${gbp(BOOST_PACKAGES.SINGLE.amount)}. For 24 hours it moves up the search results, in front of referrers and people looking for a room.`,
        label,
        url,
      }),
      34,
    ),
    mkRow(
      mkTintNote(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="top" width="56" style="padding-right:12px;">${artIcon("shield")}</td><td valign="top"><strong>Paid placements are always labelled.</strong> Sponsored adverts and spotlights are marked as sponsored, and every advert still has to meet the same checks.</td></tr></table>`),
      26,
    ),
    mkRow(`<p style="margin:0; font-size:15px; line-height:22px; color:${COLORS.ink};">Kind regards,<br /><strong>${sender}</strong></p>`, 30),
    `<tr><td style="padding:34px 0 0; font-size:0; line-height:0;">&nbsp;</td></tr>`,
  ].join("\n            ");

  return nightDocument({
    preheader: `Boosts from ${plain(gbp(BOOST_PACKAGES.SINGLE.amount))}, sponsored adverts, a WhatsApp button and more: every package and price inside.`,
    scene: "above",
    title: "Fill your empty rooms faster.",
    accent: "Get seen first.",
    button: { label, url },
    intro: "Put your adverts where referrers and people looking for a room look first. Every package and price is below.",
    rows,
    footerReason: "You are receiving this because your organisation has a RoomsNow provider account.",
  });
}

/** Plain-text fallback for renderVisibilityEmail. */
export function renderVisibilityText(params: { senderName: string; intro: string; ctaLabel: string; ctaUrl: string }) {
  return [
    "FILL YOUR EMPTY ROOMS FASTER ON ROOMSNOW",
    "",
    "Hi {{{FIRST_NAME|there}}},",
    "",
    params.intro.trim(),
    "",
    "PACKAGES AND PRICES",
    ...visibilityPackages().flatMap((p) => ["", `${p.title.toUpperCase()}: from ${plain(p.from)} ${p.unit}`, plain(p.text), ...p.options.map((o) => `- ${o.label}: ${plain(o.price)}`)]),
    "",
    "WHY IT WORKS",
    ...VISIBILITY_SOURCES.map((s) => `- ${plain(s.text)} Source: ${s.url}`),
    "",
    `${params.ctaLabel}: ${params.ctaUrl}`,
    "",
    "Paid placements are always labelled as sponsored, and every advert still has to meet the same checks.",
    "",
    "Kind regards,",
    params.senderName,
  ].join("\n");
}
