"use client";

import { useActionState, useRef, useState } from "react";
import { clsx } from "@/lib/clsx";
import { saveAssessmentAction } from "@/server/actions/clients";
import { CheckGroup, FormError, FormSuccess, SubmitButton } from "./ui";
import { ACCOMMODATION_TYPES, GENDER_ARRANGEMENTS } from "@/lib/taxonomy";
import {
  FACILITIES,
  FUNDING,
  GENDERS,
  LEVELS,
  MAPPA,
  NEED_AREAS,
  NEED_LEVELS,
  PERSON_INVOLVED,
  RISK_AREAS,
  SUPPORT_LEVELS,
  type Assessment,
  type RiskArea,
} from "@/lib/assessment";

function Choice({ name, options, value, placeholder = "Not sure / skip" }: { name: string; options: Record<string, string>; value?: string; placeholder?: string }) {
  return (
    <select id={name} name={name} defaultValue={value ?? ""} className="field">
      <option value="">{placeholder}</option>
      {Object.entries(options).map(([k, label]) => (
        <option key={k} value={k}>{label}</option>
      ))}
    </select>
  );
}

/** Big tap-friendly answer buttons for one question. */
function Pills({ name, options, value, label }: { name: string; options: Record<string, string>; value?: string; label: string }) {
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {[...Object.entries(options), ["", "Skip"]].map(([k, text]) => (
          <label key={k || "none"} className="cursor-pointer">
            <input type="radio" name={name} value={k} defaultChecked={(value ?? "") === k} className="peer sr-only" />
            <span className="inline-block rounded-pill border border-line bg-white px-4 py-2 text-[15px] text-ink-soft transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-pine/40">
              {text}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Box({ label, name, hint, children }: { label: string; name: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="block text-[14px] font-medium text-ink">{label}</label>
      {hint && <p className="text-[13px] text-ink-faint">{hint}</p>}
      {children}
    </div>
  );
}

const RISK_ANSWERS = { NONE: "No", LOW: "Low", MEDIUM: "Medium", HIGH: "High", UNKNOWN: "Don't know" } satisfies Record<keyof typeof LEVELS, string>;

/** One plain question per risk area, with what it covers. */
const RISK_QUESTIONS: Record<RiskArea, (n: string) => [string, string]> = {
  riskToSelf: (n) => [`Is there any risk of ${n} harming themselves?`, "Self-harm, suicidal thoughts or past attempts."],
  riskToOthers: (n) => [`Is there any risk of ${n} harming other people?`, "Threats, aggression or harm to staff, residents or neighbours."],
  riskFromOthers: (n) => [`Is anyone a risk to ${n}?`, "Exploitation, cuckooing, domestic abuse, money owed to dangerous people."],
  violence: (n) => [`Has ${n} been violent in the past?`, "Include convictions and incidents that weren't charged."],
  arson: (n) => [`Has ${n} ever set fires or been unsafe with fire?`, "Arson, fire-setting, smoking in bed, leaving cooking unattended."],
  sexualHarm: (n) => [`Is there any history of sexual harm or sexual offences?`, `Either by ${n} or against them.`],
  substanceRisk: (n) => [`Does drug or alcohol use put ${n} or others at risk?`, "Overdose, drug debt, dealing, needles, being drunk and aggressive."],
};

const RISK_SCALE = "Low: unlikely or long ago. Medium: could happen, needs a plan. High: likely or recent, needs a plan now.";

type Step = { group: "Home" | "Support" | "Risks" | "Finish"; title: string; body: React.ReactNode };

export function AssessmentForm({ clientId, firstName, value }: { clientId: string; firstName: string; value: Assessment }) {
  const [state, action] = useActionState(saveAssessmentAction, { ok: false });
  const [at, setAt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const n = firstName;
  const today = new Date().toISOString().slice(0, 10);

  const steps: Step[] = [
    {
      group: "Home",
      title: `Where would ${n} like to live?`,
      body: (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Box label="Towns, areas or postcodes" name="areas" hint="Separate with commas.">
            <input id="areas" name="areas" defaultValue={value.areas?.join(", ")} className="field" placeholder="Handsworth, B21, Walsall" />
          </Box>
          <Box label="How far from there (miles)" name="radiusMiles">
            <input id="radiusMiles" name="radiusMiles" type="number" min={1} max={100} defaultValue={value.radiusMiles} className="field" placeholder="10" />
          </Box>
        </div>
      ),
    },
    {
      group: "Home",
      title: `When does ${n} need to move?`,
      body: (
        <Box label="Date they need to move by" name="moveBy" hint="Leave blank if there's no deadline.">
          <input id="moveBy" name="moveBy" type="date" defaultValue={value.moveBy} className="field max-w-[220px]" />
        </Box>
      ),
    },
    {
      group: "Home",
      title: "What kind of place would suit them?",
      body: (
        <>
          <p className="text-[14px] text-ink-soft">Tick all that would work.</p>
          <CheckGroup name="accommodationTypes" columns={3} selected={value.accommodationTypes} options={Object.entries(ACCOMMODATION_TYPES).map(([v, l]) => ({ value: v, label: l }))} />
        </>
      ),
    },
    {
      group: "Home",
      title: `Who would ${n} be happy living with?`,
      body: (
        <div className="grid gap-4 sm:grid-cols-2">
          <Box label={`${n}'s gender`} name="gender" hint="Only used to rule out single-sex houses that wouldn't fit.">
            <Choice name="gender" options={GENDERS} value={value.gender} />
          </Box>
          <Box label="Kind of house" name="household">
            <Choice name="household" options={GENDER_ARRANGEMENTS} value={value.household} />
          </Box>
        </div>
      ),
    },
    {
      group: "Home",
      title: "Does the room need anything special?",
      body: (
        <>
          <p className="text-[14px] text-ink-soft">Tick any that apply. Leave all blank if none.</p>
          {/* Sentinel so "none of these" is saved as an answer rather than "not recorded". */}
          <input type="hidden" name="facilities" value="" />
          <CheckGroup name="facilities" columns={3} selected={value.facilities} options={Object.entries(FACILITIES).map(([v, l]) => ({ value: v, label: l }))} />
        </>
      ),
    },
    {
      group: "Home",
      title: "How will the rent be paid?",
      body: (
        <div className="grid gap-4 sm:grid-cols-2">
          <Box label="Paid by" name="funding">
            <Choice name="funding" options={FUNDING} value={value.funding} />
          </Box>
          <Box label="Most they can pay (£ a week)" name="maxWeeklyRent">
            <input id="maxWeeklyRent" name="maxWeeklyRent" type="number" min={1} defaultValue={value.maxWeeklyRent} className="field" placeholder="e.g. 250" />
          </Box>
        </div>
      ),
    },
    {
      group: "Support",
      title: `How much support does ${n} need?`,
      body: (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Box label="Level of support" name="supportLevel">
            <Choice name="supportLevel" options={SUPPORT_LEVELS} value={value.supportLevel} />
          </Box>
          <Box label="Hours a week" name="supportHours">
            <input id="supportHours" name="supportHours" type="number" min={0} max={168} defaultValue={value.supportHours} className="field" />
          </Box>
        </div>
      ),
    },
    ...(Object.keys(NEED_AREAS) as (keyof typeof NEED_AREAS)[]).map(
      (key): Step => ({
        group: "Support",
        title: `Does ${n} need help with ${NEED_AREAS[key].toLowerCase()}?`,
        body: <Pills name={`need_${key}`} label={NEED_AREAS[key]} options={NEED_LEVELS} value={value.needs?.[key]} />,
      }),
    ),
    ...(Object.keys(RISK_AREAS) as RiskArea[]).map((key): Step => {
      const [q, covers] = RISK_QUESTIONS[key](n);
      return {
        group: "Risks",
        title: q,
        body: (
          <>
            <p className="text-[14px] text-ink-soft">{covers}</p>
            <Pills name={`risk_${key}`} label={q} options={RISK_ANSWERS} value={value.risks?.[key]} />
            <p className="text-[12.5px] text-ink-faint">{RISK_SCALE}</p>
            <Box label="What happened, and when?" name={`riskDetail_${key}`} hint="Dates, who was involved, who else knows (police, probation, GP). Leave blank if nothing to add.">
              <textarea id={`riskDetail_${key}`} name={`riskDetail_${key}`} rows={3} defaultValue={value.riskDetails?.[key]} className="field" />
            </Box>
          </>
        ),
      };
    }),
    {
      group: "Risks",
      title: `Is ${n} on probation, licence or MAPPA?`,
      body: (
        <div className="grid gap-4 sm:grid-cols-2">
          <Box label="On probation or licence" name="probation">
            <Choice name="probation" options={{ yes: "Yes", no: "No" }} value={value.probation === undefined ? undefined : value.probation ? "yes" : "no"} />
          </Box>
          <Box label="MAPPA" name="mappa" hint="Multi-agency public protection. Ask probation if unsure.">
            <Choice name="mappa" options={MAPPA} value={value.mappa} />
          </Box>
        </div>
      ),
    },
    {
      group: "Risks",
      title: "What sets things off, and what are the warning signs?",
      body: (
        <Box label="Triggers and early warning signs" name="triggers" hint="For example: anniversaries, contact with an ex-partner, missing medication, going quiet.">
          <textarea id="triggers" name="triggers" rows={4} defaultValue={value.triggers} className="field" />
        </Box>
      ),
    },
    {
      group: "Risks",
      title: "What helps keep things calm and safe?",
      body: (
        <Box label="What helps" name="whatHelps" hint="What staff should do, who to call, what has worked before.">
          <textarea id="whatHelps" name="whatHelps" rows={4} defaultValue={value.whatHelps} className="field" />
        </Box>
      ),
    },
    {
      group: "Risks",
      title: "Anything else about risk?",
      body: (
        <Box label="Other risk notes" name="riskSummary" hint="Anything not covered above, and any other services involved.">
          <textarea id="riskSummary" name="riskSummary" rows={4} defaultValue={value.riskSummary} className="field" />
        </Box>
      ),
    },
    {
      group: "Finish",
      title: `In ${n}'s own words`,
      body: (
        <>
          <Box label={`What does ${n} want to achieve?`} name="goals" hint="Their goals, in their words if you can.">
            <textarea id="goals" name="goals" rows={3} defaultValue={value.goals} className="field" />
          </Box>
          <Box label={`What does ${n} say about their risks and support?`} name="personViews">
            <textarea id="personViews" name="personViews" rows={3} defaultValue={value.personViews} className="field" />
          </Box>
        </>
      ),
    },
    {
      group: "Finish",
      title: "Sign and date",
      body: (
        <>
          <p className="text-[14px] text-ink-soft">
            Typing your name here is your signature. If you change the assessment later, you&apos;ll be asked to sign again.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Box label="Your full name" name="signedBy">
              <input id="signedBy" name="signedBy" required defaultValue={value.signedBy} className="field" autoComplete="name" />
            </Box>
            <Box label="Your job title" name="signedRole">
              <input id="signedRole" name="signedRole" defaultValue={value.signedRole} className="field" placeholder="e.g. Support worker" />
            </Box>
            <Box label="Date" name="signedOn">
              <input id="signedOn" name="signedOn" type="date" required defaultValue={value.signedOn ?? today} className="field" />
            </Box>
            <Box label="Review this by" name="reviewBy" hint="Usually within 3 months, or sooner if risk is high.">
              <input id="reviewBy" name="reviewBy" type="date" defaultValue={value.reviewBy} className="field" />
            </Box>
            <Box label={`Did ${n} take part?`} name="personInvolved">
              <Choice name="personInvolved" options={PERSON_INVOLVED} value={value.personInvolved} />
            </Box>
            <Box label={`${n}'s signature (type their name)`} name="personName" hint="Optional.">
              <input id="personName" name="personName" defaultValue={value.personName} className="field" />
            </Box>
          </div>
          <label className="flex items-start gap-2.5 text-[14px] text-ink">
            <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
            I confirm this assessment is accurate to the best of my knowledge.
          </label>
        </>
      ),
    },
  ];

  const last = steps.length - 1;
  const go = (i: number) => {
    setAt(Math.max(0, Math.min(last, i)));
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const step = steps[at];
  const groups = ["Home", "Support", "Risks", "Finish"] as const;

  return (
    <form
      action={action}
      className="space-y-5"
      // Enter in a single-line box moves on instead of submitting the whole form.
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && at < last) {
          e.preventDefault();
          go(at + 1);
        }
      }}
    >
      <input type="hidden" name="clientId" value={clientId} />
      <div ref={top} className="scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-faint">
          <span>
            Question {at + 1} of {steps.length}
          </span>
          <span className="flex gap-3">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => go(steps.findIndex((s) => s.group === g))}
                className={clsx("hover:underline", step.group === g && "font-semibold text-ink")}
              >
                {g}
              </button>
            ))}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-paper-sunk" aria-hidden="true">
          <div className="h-full rounded-full bg-pine transition-all" style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
        </div>
        <FormError message={state.errors?.form} />
        <FormSuccess message={state.ok ? state.message : undefined} />
      </div>

      {/* Every step stays in the form (hidden, not removed) so one save sends all answers. */}
      {steps.map((s, i) => (
        <section key={i} hidden={i !== at} className="card space-y-4 p-6" aria-labelledby={`step-${i}`}>
          <h2 id={`step-${i}`} className="text-[22px] leading-snug">{s.title}</h2>
          {s.body}
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        {at > 0 && (
          <button type="button" className="btn-secondary" onClick={() => go(at - 1)}>
            Back
          </button>
        )}
        {at < last ? (
          <button type="button" className="btn-primary" onClick={() => go(at + 1)}>
            Next
          </button>
        ) : (
          <SubmitButton name="then" value="sign" pendingLabel="Signing…">
            Sign and save
          </SubmitButton>
        )}
        <SubmitButton name="then" value="save" className="btn-secondary" pendingLabel="Saving…" formNoValidate>
          Save and finish later
        </SubmitButton>
        {at < last && <span className="text-[13px] text-ink-faint">Not sure? Leave it and press Next.</span>}
      </div>
    </form>
  );
}
