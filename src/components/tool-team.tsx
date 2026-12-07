"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { acceptToolInviteAction, inviteSupportWorkerAction, joinToolsWithNewAccountAction } from "@/server/actions/tool-team";
import { Field, FormError, FormSuccess, SubmitButton } from "./ui";

export function InviteSupportWorkerForm() {
  const [state, action] = useActionState(inviteSupportWorkerAction, { ok: false });
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <FormError message={state.errors?.form} />
      <FormSuccess message={state.ok ? state.message : undefined} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Field label="Support worker's email" name="toolInviteEmail" error={state.errors?.email}>
          <input id="toolInviteEmail" name="email" type="email" autoComplete="off" className="field" placeholder="name@yourorganisation.org.uk" required />
        </Field>
        <SubmitButton className="btn-primary h-[46px]" pendingLabel="Sending…">Send invite</SubmitButton>
      </div>
      {state.ok && state.link && (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line bg-paper-sunk px-3 py-2">
          <code className="min-w-0 flex-1 truncate text-[12.5px] text-ink-soft">{state.link}</code>
          <button type="button" className="btn-secondary py-1.5 text-[13px]" onClick={() => navigator.clipboard?.writeText(state.link!).then(() => setCopied(true)).catch(() => undefined)}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </form>
  );
}

export function AcceptToolInviteButton({ token, companyName }: { token: string; companyName: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <FormError message={error ?? undefined} />
      <button
        type="button"
        className="btn-primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await acceptToolInviteAction(token);
            if (result && !result.ok) setError(result.message);
          })
        }
      >
        {pending ? "Joining…" : `Join ${companyName}'s tools`}
      </button>
    </div>
  );
}

export function JoinToolsForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(joinToolsWithNewAccountAction, { ok: false });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <FormError message={state.errors?.form} />
      <Field label="Email" name="email">
        <input id="email" value={email} readOnly className="field bg-paper-sunk text-ink-soft" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" error={state.errors?.firstName} required>
          <input id="firstName" name="firstName" autoComplete="given-name" className="field" required />
        </Field>
        <Field label="Last name" name="lastName" error={state.errors?.lastName} required>
          <input id="lastName" name="lastName" autoComplete="family-name" className="field" required />
        </Field>
      </div>
      <Field label="Choose a password" name="password" error={state.errors?.password} hint="At least 8 characters, with a letter and a number." required>
        <input id="password" name="password" type="password" autoComplete="new-password" className="field" required />
      </Field>
      <label className="flex items-start gap-2.5 text-[14px] text-ink-soft">
        <input type="checkbox" name="terms" className="mt-0.5 h-4 w-4 accent-pine" />
        <span>
          I agree to the <Link href="/terms" className="text-pine-dark underline">terms</Link> and <Link href="/privacy" className="text-pine-dark underline">privacy notice</Link>.
        </span>
      </label>
      {state.errors?.terms && <p className="text-[13px] text-clay" role="alert">{state.errors.terms}</p>}
      <SubmitButton pendingLabel="Creating your account…">Create account and join</SubmitButton>
    </form>
  );
}
