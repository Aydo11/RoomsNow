import { db } from "@/lib/db";
import { billing, billingIsLive, stripe, stripeCustomer } from "@/lib/billing";
import { CUSTOM, PACKS, type Pack } from "./credits";
import { faStore } from "./store";

/** Adds bought credits once per Stripe checkout (the webhook can arrive twice). */
export function grantCredits(companyId: string, credits: number, reason: string, ref: string) {
  return faStore(db, companyId).grant(credits, reason, ref);
}

/** Returns the page to send the buyer to: Stripe checkout, or straight back when payments are mocked. */
export async function startCreditsCheckout(companyId: string, buy: { pack: Pack } | { credits: number }, returnUrl: string) {
  const p = "pack" in buy ? PACKS[buy.pack] : { credits: buy.credits, amount: buy.credits * CUSTOM.pencePerCredit, label: `${buy.credits} credits` };
  const meta = { kind: "fa_credits", companyId, ...("pack" in buy ? { pack: buy.pack } : { credits: String(buy.credits) }) };
  if (billingIsLive()) {
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      // Personal workspaces (see access.ts) have no company to bill: Stripe asks for their email instead.
      ...(companyId.startsWith("user:") ? {} : { customer: await stripeCustomer(companyId) }),
      line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: p.amount, product_data: { name: `RoomsNow File Audit ${p.label}`, description: "Credits for File Audit audits. Credits don't expire." } } }],
      success_url: `${returnUrl}?credits=complete&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrl}?credits=cancelled`,
      allow_promotion_codes: true,
      client_reference_id: companyId,
      metadata: meta,
      payment_intent_data: { metadata: meta },
    });
    if (!session.url) throw new Error("Stripe did not return a checkout page.");
    return session.url;
  }
  if (billing.name === "mock") {
    await grantCredits(companyId, p.credits, "purchase:mock", `mock-credits-${Date.now()}`);
    return `${returnUrl}?credits=complete`;
  }
  throw new Error("Payments are not configured yet.");
}
