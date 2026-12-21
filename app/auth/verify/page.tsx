"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError } from "@/lib/api";
import { setMe } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { devCodeOf, nextAuthStep, pendingPhone, resetToken, retryAfter } from "../_components/auth-flow";
import { CenteredAuthCard } from "../_components/centered-card";

/** API resend cooldown for email and SMS codes. */
const RESEND_SECONDS = 60;

type Mode = "email" | "phone" | "reset";

function VerifyForm() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const flow = params.get("flow");
  // ?flow=signup&email= → email code (sign-up / unverified sign-in), ?flow=phone → SMS code for the
  // signed-in user's phone, otherwise (?flow=reset&phone=|email=) → forgot-password code.
  const mode: Mode = flow === "signup" ? "email" : flow === "phone" ? "phone" : "reset";
  const email = params.get("email") ?? "";
  const [phone, setPhone] = useState(mode === "reset" ? (params.get("phone") ?? "") : "");
  const target = phone || email;
  const isSignup = mode !== "reset";
  const storedPhone = useNest((s) => s.user?.phone);

  const [digits, setDigits] = useState<string[]>(["", "", "", ""]);
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [seconds]);

  const showDevCode = useCallback(
    (res: unknown) => {
      const c = devCodeOf(res);
      if (c) toast(`Development code: ${c}`, "info");
    },
    [toast],
  );

  /** Sends (or re-sends) the code for the current step. Returns false when nothing was sent. */
  const sendCode = useCallback(
    async (to: string) => {
      setSending(true);
      try {
        if (mode === "email") showDevCode(await api.auth.resendVerification(email));
        else if (mode === "phone") showDevCode(await api.auth.sendPhoneOtp(to, "link"));
        else showDevCode(await api.auth.forgotPassword(to.startsWith("+") ? { phone: to } : { email: to }));
        setSeconds(RESEND_SECONDS);
        return true;
      } catch (e) {
        const wait = retryAfter(e);
        if (wait) setSeconds(wait);
        else if (isApiError(e, "PHONE_TAKEN")) setError("This phone number is already verified on another account");
        else toast(errorMessage(e), "error");
        return false;
      } finally {
        setSending(false);
      }
    },
    [mode, email, showDevCode, toast],
  );

  // Phone step: find the number typed at sign-up (or on the profile) and text it a code.
  const started = useRef(false);
  useEffect(() => {
    if (mode !== "phone" || started.current) return;
    started.current = true;
    (async () => {
      let to = pendingPhone.get() || storedPhone || "";
      try {
        const me = await api.auth.me();
        setMe(me);
        if (me.phoneVerified) {
          pendingPhone.clear();
          router.replace(await nextAuthStep());
          return;
        }
        to = to || me.phone || "";
      } catch {
        /* fall back to the stored number */
      }
      if (!to) {
        toast("Add a phone number to your account to verify it", "info");
        router.replace(await nextAuthStep());
        return;
      }
      setPhone(to);
      await sendCode(to);
    })();
  }, [mode, storedPhone, router, toast, sendCode]);

  const setAt = (i: number, v: string) => {
    setDigits((d) => {
      const n = [...d];
      n[i] = v;
      return n;
    });
  };

  const onChange = (i: number, raw: string) => {
    const v = raw.replace(/\D/g, "");
    if (!v) {
      setAt(i, "");
      return;
    }
    if (v.length > 1) {
      // typed/pasted several digits into one box
      const next = [...digits];
      v.split("").slice(0, 4 - i).forEach((ch, k) => (next[i + k] = ch));
      setDigits(next);
      refs.current[Math.min(3, i + v.length)]?.focus();
      return;
    }
    setAt(i, v);
    setError(undefined);
    if (i < 3) refs.current[i + 1]?.focus();
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      refs.current[i - 1]?.focus();
      setAt(i - 1, "");
    }
    if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
    if (e.key === "ArrowRight" && i < 3) refs.current[i + 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
    if (!text) return;
    e.preventDefault();
    const next = ["", "", "", ""];
    text.split("").forEach((ch, k) => (next[k] = ch));
    setDigits(next);
    refs.current[Math.min(3, text.length)]?.focus();
  };

  const resend = async () => {
    if (!target || sending) return;
    if (await sendCode(target)) {
      setDigits(["", "", "", ""]);
      setError(undefined);
      refs.current[0]?.focus();
      toast(`New code sent to ${target}`, "success");
    }
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (digits.some((d) => !d)) {
      setError("Enter the 4-digit code");
      return;
    }
    if (!target) {
      setError(mode === "phone" ? "Sending the code…" : "Start again from the previous screen");
      return;
    }
    const code = digits.join("");
    setBusy(true);
    try {
      if (mode === "reset") {
        const r = await api.auth.verifyResetCode(phone ? { phone, code } : { email, code });
        resetToken.set(r.resetToken);
        toast("Code verified", "success");
        router.push("/auth/reset-password");
        return;
      }
      if (mode === "email") {
        await api.auth.verifyEmail(email, code);
        toast("Email verified", "success");
      } else {
        const r = await api.auth.verifyPhoneOtp({ phone, code, purpose: "link" });
        if (r.user) setMe(r.user);
        pendingPhone.clear();
        toast("Phone number verified", "success");
      }
      // Sign Up → email code → phone code → Choose Interests → Profile Setup → Dashboard
      router.push(await nextAuthStep());
    } catch (err) {
      if (isApiError(err, "OTP_INVALID")) setError("That code is incorrect");
      else if (isApiError(err, "OTP_EXPIRED")) setError("This code has expired. Tap Resend for a new one.");
      else if (isApiError(err, "OTP_ATTEMPTS_EXCEEDED")) {
        setError("Too many attempts. Request a new code.");
        setSeconds(0);
      } else if (isApiError(err, "PHONE_TAKEN")) setError("This phone number is already verified on another account");
      else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <CenteredAuthCard
      title="OTP Verification"
      sub={`Please enter 4-digit code we have sent you on your ${phone || mode === "phone" ? "Phone Number" : "Email"}.`}
      backHref={isSignup ? "/auth/sign-up" : "/auth/forgot-password"}
    >
      <form onSubmit={submit} className="flex flex-col items-center">
        <div className="flex items-center gap-2">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              value={d}
              onChange={(e) => onChange(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={onPaste}
              onFocus={(e) => e.target.select()}
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              maxLength={4}
              aria-label={`Digit ${i + 1}`}
              autoFocus={i === 0}
              className={cn(
                "h-[43px] w-[43px] rounded-full border bg-white/10 text-center text-[13px] font-medium text-text outline-none transition focus:border-accent",
                error ? "border-danger/60" : "border-white/25",
              )}
            />
          ))}
        </div>
        {error && <p className="mt-2 text-xs text-danger">{error}</p>}

        {seconds > 0 ? (
          <span className="mt-10 inline-flex h-11 items-center rounded-full border border-white/25 bg-white/10 px-6 text-[12px] text-text/90">
            Resend in {mm}:{ss}
          </span>
        ) : (
          <button
            type="button"
            onClick={resend}
            disabled={sending}
            className="mt-10 inline-flex h-11 items-center rounded-full border border-accent/60 bg-white/10 px-6 text-[12px] font-semibold text-accent transition hover:bg-white/15"
          >
            Resend
          </button>
        )}

        <Button type="submit" variant="white" block loading={busy} className="mt-16 h-11! text-[13px]!">
          Continue
        </Button>
      </form>
    </CenteredAuthCard>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-bg text-dim">Loading…</div>}>
      <VerifyForm />
    </Suspense>
  );
}
