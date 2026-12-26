"use client";

import Image from "next/image";
import { useState } from "react";

// The provider dashboard reads the same cookie name to skip rendering the ad.
const HIDE_COOKIE = "rn-auditwell-ad-hidden";

/** Ad for Auditwell, our audit CRM. On the dashboard providers can hide it; the choice is kept in a cookie. */
export function AuditwellAd({ dismissible = false, className = "" }: { dismissible?: boolean; className?: string }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const hide = () => {
    document.cookie = `${HIDE_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    setHidden(true);
  };
  return (
    <section className={`overflow-hidden rounded-card bg-[#061a21] text-white md:flex ${className}`} aria-labelledby="auditwell-heading">
      <div className="relative h-32 shrink-0 md:h-auto md:w-[36%]">
        <Image src="/auditwell/auditwell-hero.jpg" alt="Auditwell" fill sizes="(min-width: 768px) 700px, 100vw" className="object-cover md:[mask-image:linear-gradient(to_right,#000_90%,transparent)]" />
      </div>
      <div className="min-w-0 flex-1 p-5 sm:p-6">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8fd6ea]">For supported housing providers · by RoomsNow</p>
        <h2 id="auditwell-heading" className="mt-1 text-[22px] font-semibold leading-tight text-white sm:text-[26px]">
          Help prevent clawbacks. <span className="text-[#8fd6ea]">Help win appeals.</span>
        </h2>
        <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-[#d5e6ec]">
          Auditwell checks your support files for missing pages, missing signatures and out-of-date records before the council asks. Your team signs off every audit.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-[14px] font-semibold">
          <a href="https://auditwell.co.uk/#contact" target="_blank" rel="noopener" className="rounded-pill bg-[#8fd6ea] px-5 py-2.5 text-[#061a21] hover:brightness-105">Book a demo</a>
          <a href="/auditwell/auditwell-promo.mp4" target="_blank" rel="noopener" className="py-2 text-white underline-offset-4 hover:underline">Watch the 1-minute video</a>
          {dismissible && <button type="button" onClick={hide} className="py-2 text-[#d5e6ec] underline-offset-4 hover:underline">Not now</button>}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-[#a9c3cc]">Auditwell can&apos;t promise a claim will be paid or an appeal will succeed. The council or tribunal decides.</p>
      </div>
    </section>
  );
}
