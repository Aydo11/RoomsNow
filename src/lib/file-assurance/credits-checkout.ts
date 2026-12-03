import { db } from "@/lib/db";
import { billing, billingIsLive, stripe, stripeCustomer } from "@/lib/billing";
import { PACKS, type Pack } from "./credits";
import { faStore } from "./store";

/** Adds a bought pack once per Stripe checkout (the webhook can arrive twice). */
export function grantCreditPack(companyId: string, pack: Pack, ref: string) {
  return faStore(db, companyId).grant(PACKS[pack].credits, `purchase:${pack.toLowerCase()}`, ref);
}

/** Returns the page to send the buyer to: Stripe checkout, or straight back when payments are mocked. */
export async function startCreditsCheckout(companyId: string, pack: Pack, returnUrl: string) {
  const p = PACKS[pack];
  if (billingIsLive()) {
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      customer: await stripeCustomer(companyId),
      line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: p.amount, product_data: { name: `RoomsNow File Assurance ${p.label}`, description: "Credits for File Assurance audits. Credits don't expire." } } }],
      success_url: `${returnUrl}?credits=complete&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrl}?credits=cancelled`,
      allow_promotion_codes: true,
      client_reference_id: companyId,
      metadata: { kind: "fa_credits", companyId, pack },
      payment_intent_data: { metadata: { kind: "fa_credits", companyId, pack } },
    });
    if (!session.url) throw new Error("Stripe did not return a checkout page.");
    return session.url;
  }
  if (billing.name === "mock") {
    await grantCreditPack(companyId, pack, `mock-credits-${Date.now()}`);
    return `${returnUrl}?credits=complete`;
  }
  throw new Error("Payments are not configured yet.");
}
