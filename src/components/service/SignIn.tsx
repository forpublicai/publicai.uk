"use client";

import { useState } from "react";
import { SIGN_IN_CODE } from "@/lib/service-data";
import { go, useService } from "./store";
import { FIELD, Field, FOCUS, Logo, PRIMARY } from "./ui";

// Looks like signing in by phone, but takes no real number: the number is given and can't be
// changed, no text is sent, and the code is in the bar outside the window.
export function SignIn({ code, setCode }: { code: string; setCode: (code: string) => void }) {
  const { state, update } = useService();
  const [isWrong, setWrong] = useState(false);
  const { phone } = state.people[state.role];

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
    <div className="flex h-full items-start justify-center overflow-y-auto bg-stone-50 px-5 py-10 md:items-center">
      <form onSubmit={submit} className="w-full max-w-sm space-y-8">
        <Logo name={state.settings.name} large />
        {state.codeSent ? (
          <>
            <div className="space-y-2">
              <h1 className="font-serif text-3xl font-semibold leading-tight">Enter your code</h1>
              <p className="text-stone-600">We sent a 6-digit code to {phone}.</p>
            </div>
            <Field label="Code">
              <input
                autoFocus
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
                That code doesn&apos;t match. Check the text message and try again.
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
                className={`min-h-11 w-full rounded-full text-sm font-semibold text-stone-700 underline underline-offset-4 ${FOCUS}`}
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="font-serif text-3xl font-semibold leading-tight">Sign in with your phone</h1>
              <p className="text-stone-600">Get help with letters, local news and planning, and have a say in what public agents do near you.</p>
            </div>
            <Field label="Mobile number">
              <input readOnly type="tel" autoComplete="off" value={phone} className={`${FIELD} text-lg`} />
            </Field>
            <button type="submit" className={`${PRIMARY} w-full`}>Text me a code</button>
          </>
        )}
      </form>
    </div>
  );
}
