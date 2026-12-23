"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard, AuthSplit } from "@/components/shell/auth-layout";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, PasswordInput } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { IconAppleLogo, IconGoogleLogo } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { takeNext } from "@/lib/auth-next";
import { api, deviceId, errorMessage, isApiError, type Dto } from "@/lib/api";
import { applyAuthResult, login, organizerHome, type NextStep } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { isEmail } from "@/lib/utils";
import { devCodeOf } from "../_components/auth-flow";

export default function SignInPage() {
  const router = useRouter();
  const toast = useToast();
  const role = useNest((s) => s.role);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  /** 403 ACCOUNT_PENDING_DELETION (or the "keep my account" link): offer to cancel the deletion. */
  const [pendingDeletion, setPendingDeletion] = useState<{ scheduledFor?: string; withPassword: boolean } | null>(null);

  const finish = (step: NextStep, addr: string) => {
    if (step === "verify-email") {
      toast("Verify your email to continue", "info");
      router.push(`/auth/verify?flow=signup&email=${encodeURIComponent(addr)}`);
      return;
    }
    if (step === "terms") {
      router.push("/auth/terms");
      return;
    }
    if (step === "verify-phone") {
      router.push(`/auth/verify?flow=phone`);
      return;
    }
    toast("Welcome back!", "success");
    if (step !== "done") return router.push("/onboarding/interests");
    const next = takeNext();
    if (next) return router.push(next);
    void (useNest.getState().role === "organizer" ? organizerHome() : Promise.resolve("/dashboard")).then((to) => router.push(to));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!isEmail(email.trim())) next.email = "Enter a valid email address";
    if (!password) next.password = "Password is required";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      void remember;
      finish(await login(email.trim(), password, role), email.trim());
    } catch (err) {
      if (isApiError(err, "INVALID_CREDENTIALS")) setErrors({ password: "Incorrect email or password" });
      else if (isApiError(err, "ACCOUNT_PENDING_DELETION")) {
        const d = err.details as { scheduledFor?: string } | undefined;
        setPendingDeletion({ scheduledFor: d?.scheduledFor, withPassword: true });
      }
      else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  // Apple / Google need their client SDK ID tokens (POST /auth/social/*), which aren't configured for the web app yet.
  const social = (provider: "Apple" | "Google") => {
    toast(`${provider} sign-in isn't available on the web yet. Use email and password.`, "info");
  };

  return (
    <AuthSplit>
      <AuthCard title="Sign in to your Account" sub="Enter your email and password to log in">
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <Field label="Email Address" error={errors.email}>
            <Input
              type="email"
              placeholder="Enter Your Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              invalid={!!errors.email}
              autoComplete="email"
            />
          </Field>
          <Field label="Password" error={errors.password}>
            <PasswordInput
              placeholder="Enter Your Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={!!errors.password}
              autoComplete="current-password"
            />
          </Field>

          <div className="flex items-center justify-between">
            <Checkbox checked={remember} onChange={setRemember} label="Remember me" />
            <Link href="/auth/forgot-password" className="text-sm text-muted hover:text-text">
              Forgot Password ?
            </Link>
          </div>

          <Button type="submit" variant="white" block loading={busy} className="mt-1">
            Sign in
          </Button>

          <div className="flex items-center gap-4">
            <span className="h-px flex-1 bg-border" />
            <span className="text-sm text-muted">Or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <Button type="button" variant="dark" block icon={<IconAppleLogo size={20} />} onClick={() => social("Apple")}>
            Continue with Apple
          </Button>
          <Button type="button" variant="dark" block icon={<IconGoogleLogo size={20} />} onClick={() => social("Google")}>
            Continue with Google
          </Button>

          <p className="mt-2 text-center text-sm text-muted">
            Don&apos;t Have An Account?{" "}
            <Link href="/auth/sign-up" className="font-semibold text-accent hover:underline">
              Sign Up Now
            </Link>
          </p>
          <button
            type="button"
            onClick={() => setPendingDeletion({ withPassword: false })}
            className="-mt-2 text-center text-xs text-dim hover:text-text"
          >
            Account scheduled for deletion? Keep it
          </button>
        </form>
        {pendingDeletion && (
          <CancelDeletionModal
            email={email.trim()}
            password={pendingDeletion.withPassword ? password : ""}
            scheduledFor={pendingDeletion.scheduledFor}
            onClose={() => setPendingDeletion(null)}
            onRestored={(res, addr) => {
              setPendingDeletion(null);
              toast("Your account deletion was cancelled", "success");
              finish(applyAuthResult(res, role), addr);
            }}
          />
        )}
      </AuthCard>
    </AuthSplit>
  );
}

/**
 * POST /auth/account/deletion/cancel. Password accounts confirm with the password they just typed;
 * passwordless (Google / Apple / phone) accounts get an emailed code first (…/cancel/send-code).
 */
function CancelDeletionModal({
  email: initialEmail,
  password,
  scheduledFor,
  onClose,
  onRestored,
}: {
  email: string;
  password: string;
  scheduledFor?: string;
  onClose: () => void;
  onRestored: (res: Dto.AuthResultDto, email: string) => void;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<"password" | "code">(password ? "password" : "code");
  const [email, setEmail] = useState(initialEmail);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const when = scheduledFor ? new Date(scheduledFor).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;

  const done = (res: Dto.AuthResultDto) => {
    if (!res.tokens) {
      // restored, but a suspension still applies: no session is issued
      toast("Deletion cancelled, but this account is suspended", "error");
      onClose();
      return;
    }
    onRestored(res, email.trim());
  };

  const fail = (e: unknown) => {
    if (isApiError(e, "INVALID_CREDENTIALS")) setErr(mode === "password" ? "Incorrect email or password" : "That code is incorrect");
    else if (isApiError(e, "OTP_INVALID")) setErr("That code is incorrect");
    else if (isApiError(e, "OTP_EXPIRED")) setErr("This code has expired. Send a new one.");
    else if (isApiError(e, "NOT_PENDING_DELETION")) setErr("This account isn't scheduled for deletion. Sign in normally.");
    else setErr(errorMessage(e));
  };

  const keepWithPassword = async () => {
    setErr(undefined);
    setBusy(true);
    try {
      done(await api.auth.cancelDeletion({ email: email.trim(), password, deviceId: deviceId() }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    if (!isEmail(email.trim())) return setErr("Enter a valid email address");
    setErr(undefined);
    setBusy(true);
    try {
      const res = await api.auth.sendDeletionCancelCode({ email: email.trim() });
      setCodeSent(true);
      setCode("");
      const dev = devCodeOf(res);
      toast(dev ? `Code sent (dev code: ${dev})` : `If ${email.trim()} is scheduled for deletion, we sent it a code`, "info");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const keepWithCode = async () => {
    if (!/^\d{4}$/.test(code)) return setErr("Enter the 4-digit code");
    setErr(undefined);
    setBusy(true);
    try {
      done(await api.auth.cancelDeletion({ email: email.trim(), code, deviceId: deviceId() }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Keep your account?">
      <p className="text-sm text-muted">
        {when ? `This account is scheduled for deletion on ${when}.` : "If your account is scheduled for deletion, you can cancel it during the grace period."}{" "}
        Cancel the deletion to keep your profile, tickets and posts.
      </p>
      {mode === "password" ? (
        <div className="mt-6 flex flex-col gap-3">
          {err && <p className="text-xs text-danger">{err}</p>}
          <Button variant="white" block onClick={keepWithPassword} loading={busy}>
            Cancel deletion &amp; sign in
          </Button>
          <Button variant="ghost" block onClick={onClose}>
            Not now
          </Button>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          <Field label="Email Address" error={!codeSent ? err : undefined}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter Your Email" disabled={codeSent} className="bg-[#141414]" />
          </Field>
          {codeSent && (
            <Field label="Verification code" error={err}>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="0000"
                className="bg-[#141414] tracking-[0.4em]"
              />
            </Field>
          )}
          <Button variant="white" block onClick={codeSent ? keepWithCode : sendCode} loading={busy}>
            {codeSent ? "Cancel deletion & sign in" : "Send code"}
          </Button>
          {codeSent && (
            <button type="button" onClick={sendCode} disabled={busy} className="text-center text-[13px] font-medium text-accent hover:underline disabled:opacity-50">
              Resend code
            </button>
          )}
        </div>
      )}
      {mode === "password" ? (
        <button type="button" onClick={() => setMode("code")} className="mt-4 block w-full text-center text-[13px] text-muted hover:text-text">
          Signed up with Google, Apple or phone? Use an email code
        </button>
      ) : (
        password && (
          <button type="button" onClick={() => setMode("password")} className="mt-4 block w-full text-center text-[13px] text-muted hover:text-text">
            Use my password instead
          </button>
        )
      )}
    </Modal>
  );
}
