"use client";

import { useState } from "react";
import { SIGN_IN_CODE } from "@/lib/service-data";
import { go, useService } from "./store";
import { FIELD, Field, FOCUS, Logo, PRIMARY } from "./ui";

const LINK = `min-h-11 w-full rounded-full text-sm font-semibold text-stone-700 underline underline-offset-4 ${FOCUS}`;

// Looks like signing in by phone or email, but takes no real number or address: both are given and
// can't be changed, nothing is sent, and the code is in the bar outside the window.
export function SignIn({ code, setCode }: { code: string; setCode: (code: string) => void }) {
  const { state, update, shown } = useService();
  const [isWrong, setWrong] = useState(false);
  const { phone, email } = state.people[state.role];
  const isPhone = state.way === "phone";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.codeSent) {
      update(() => ({ codeSent: true }));
    } else if (code === SIGN_IN_CODE) {
      setCode("");
      update(() => ({ signedIn: true, codeSent: false }));
      go("home");
    } else {
      setWrong(true);
    }
  };

  return (
    <div className="flex h-full items-start justify-center overflow-y-auto bg-white px-5 py-10 @3xl:items-center">
      <form onSubmit={submit} className="w-full max-w-sm space-y-8">
        <Logo name={state.settings.name} large />
        {state.codeSent ? (
          <>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold leading-tight">Enter your code</h1>
              <p className="text-stone-600">We sent a 6-digit code to {isPhone ? `+44 ${phone}` : email}.</p>
            </div>
            <Field label="Code">
              <input
                // The tour must not take the focus from its own controls
                autoFocus={!shown}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  setWrong(false);
                  setCode(e.target.value.replace(/\D/g, ""));
                }}
                aria-invalid={isWrong}
                aria-describedby={isWrong ? "code-error" : undefined}
                className={`${FIELD} text-2xl tracking-[0.4em]`}
              />
            </Field>
            {isWrong && (
              <p id="code-error" role="alert" className="text-sm font-semibold text-red-700">
                That code doesn&apos;t match. Check the message and try again.
              </p>
            )}
            <div className="space-y-2">
              <button type="submit" disabled={code.length < 6} className={`${PRIMARY} w-full`}>Sign in</button>
              <button
                type="button"
                onClick={() => {
                  setCode("");
                  setWrong(false);
                  update(() => ({ codeSent: false }));
                }}
                className={LINK}
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold leading-tight">{isPhone ? "Sign in with your phone" : "Sign in with email"}</h1>
              <p className="text-stone-600">
                {isPhone ? "You need a UK mobile number to join. We'll text it a code." : "For people who have already joined with a UK mobile number."}
              </p>
            </div>
            {isPhone ? (
              <Field label="UK mobile number">
                <span className="flex gap-2">
                  <span aria-hidden className="flex min-h-11 shrink-0 items-center rounded-xl border border-stone-300 bg-stone-100 px-3 text-lg">+44</span>
                  <input readOnly type="tel" autoComplete="off" value={phone} className={`${FIELD} text-lg`} />
                </span>
              </Field>
            ) : (
              <Field label="Email address"><input readOnly type="email" autoComplete="off" value={email} className={`${FIELD} text-lg`} /></Field>
            )}
            <div className="space-y-2">
              <button type="submit" className={`${PRIMARY} w-full`}>{isPhone ? "Text me a code" : "Email me a code"}</button>
              <button type="button" onClick={() => update(() => ({ way: isPhone ? "email" : "phone" }))} className={LINK}>
                {isPhone ? "Use my email instead" : "Use my phone instead"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
