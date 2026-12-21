"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, PasswordInput } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError } from "@/lib/api";
import { strongPassword } from "@/lib/utils";
import { resetToken, weakPasswordMessage } from "../_components/auth-flow";
import { AUTH_INPUT, CenteredAuthCard } from "../_components/centered-card";

export default function ResetPasswordPage() {
  const router = useRouter();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [busy, setBusy] = useState(false);

  // Reached without a verified reset code (direct visit / expired tab): start over.
  useEffect(() => {
    if (!resetToken.get()) {
      toast("Request a reset code first", "info");
      router.replace("/auth/forgot-password");
    }
  }, [router, toast]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!strongPassword(password)) next.password = "Password does not meet the requirements below";
    if (confirm !== password) next.confirm = "Passwords do not match";
    setErrors(next);
    if (Object.keys(next).length) return;
    const token = resetToken.get();
    if (!token) {
      router.replace("/auth/forgot-password");
      return;
    }
    setBusy(true);
    try {
      await api.auth.resetPassword({ resetToken: token, newPassword: password });
      resetToken.clear();
      toast("Password updated. Sign in with your new password.", "success");
      router.push("/auth/sign-in");
    } catch (err) {
      const weak = weakPasswordMessage(err);
      if (weak) setErrors({ password: weak });
      else if (isApiError(err, "INVALID_ACTION_TOKEN") || isApiError(err, "INVALID_RESET_REQUEST")) {
        resetToken.clear();
        toast("Your reset code expired. Request a new one.", "error");
        router.replace("/auth/forgot-password");
      } else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const mixOk = /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password);

  return (
    <CenteredAuthCard title="Set New Password" sub="Please enter your new password" backHref="/auth/forgot-password">
      <form onSubmit={submit} className="flex flex-col" noValidate>
        <div className="flex flex-col gap-2">
          <Field error={errors.password}>
            <PasswordInput
              placeholder="New Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={!!errors.password}
              autoComplete="new-password"
              autoFocus
              aria-label="New Password"
              className={AUTH_INPUT}
            />
          </Field>
          <Field error={errors.confirm}>
            <PasswordInput
              placeholder="Confirm New Password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              invalid={!!errors.confirm}
              autoComplete="new-password"
              aria-label="Confirm New Password"
              className={AUTH_INPUT}
            />
          </Field>
        </div>
        <ul className="mt-7 flex flex-col items-center gap-2.5 text-center text-[12px] text-text/90 sm:whitespace-nowrap">
          <li className={password.length >= 12 ? "text-success" : undefined}>• At least 12 characters long but 14 or more is better.</li>
          <li className={mixOk ? "text-success" : undefined}>• A combination of uppercase letters, lowercase letters, numbers, and symbols.</li>
        </ul>
        <Button type="submit" variant="white" block loading={busy} className="mt-8 h-11! text-[13px]!">
          Continue
        </Button>
      </form>
    </CenteredAuthCard>
  );
}
