/**
 * Shown on crisis-intent pages ("emergency accommodation Birmingham"). Someone
 * searching that may need a bed tonight, which a room advert can't promise.
 * Numbers from birmingham.gov.uk homelessness services, checked 4 December 2026.
 */
export function UrgentHousingHelpBirmingham() {
  return (
    <aside className="rounded-card border-2 border-amber-400 bg-amber-50 p-6" aria-labelledby="urgent-help">
      <h2 id="urgent-help" className="text-[22px]">Need somewhere to stay tonight?</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">RoomsNow lists rooms from providers; it can&apos;t arrange emergency housing. If you are homeless now or about to be, contact the council first.</p>
      <ul className="mt-4 space-y-2 text-[15px] leading-relaxed">
        <li><strong>Birmingham City Council homelessness:</strong> <a href="tel:01213037410" className="font-semibold text-pine-dark underline">0121 303 7410</a> (option 3), Monday to Friday 9am to 5pm.</li>
        <li><strong>Outside office hours:</strong> the council&apos;s emergency duty team, <a href="tel:01216754806" className="font-semibold text-pine-dark underline">0121 675 4806</a>.</li>
        <li><strong>Aged 24 or under with no children:</strong> St Basils Youth Hub, <a href="tel:03003030099" className="font-semibold text-pine-dark underline">0300 303 0099</a>.</li>
        <li><strong>Someone sleeping rough:</strong> tell <a href="https://thestreetlink.org.uk" target="_blank" rel="noreferrer" className="font-semibold text-pine-dark underline">StreetLink</a> so outreach can find them.</li>
        <li><strong>Free housing advice:</strong> Shelter, <a href="tel:08088004444" className="font-semibold text-pine-dark underline">0808 800 4444</a>.</li>
        <li>If anyone is in immediate danger, call <strong>999</strong>.</li>
      </ul>
      <p className="mt-3 text-[12.5px] text-ink-faint">Numbers checked 4 December 2026. <a href="https://www.birmingham.gov.uk/info/20207/homelessness/1191/homelessness_services" target="_blank" rel="noreferrer" className="underline">Check the council&apos;s homelessness page</a> for the latest details.</p>
    </aside>
  );
}
