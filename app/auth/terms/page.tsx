"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError, tokens, type Dto } from "@/lib/api";
import { logout } from "@/lib/api/session";
import { nextAuthStep } from "../_components/auth-flow";
import { CenteredAuthCard } from "../_components/centered-card";

/**
 * Terms gate (AUTH-05): sign-in routes here when `termsAcceptanceRequired`. Accept the current
 * version to continue; declining ends the session.
 */
export default function TermsPage() {
  const router = useRouter();
  const toast = useToast();
  const [content, setContent] = useState<Dto.PublicContentDto | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);

  useEffect(() => {
    if (!tokens.access && !tokens.refresh) {
      router.replace("/auth/sign-in");
      return;
    }
    let cancelled = false;
    (async () => {
      const [doc, status] = await Promise.all([
        api.content.get("terms").catch(() => null),
        api.auth.terms().catch(() => null),
      ]);
      if (cancelled) return;
      if (status && !status.acceptanceRequired) {
        router.replace(await nextAuthStep());
        return;
      }
      setContent(doc);
      setVersion(status?.currentVersion ?? doc?.version ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const accept = async () => {
    if (version == null) {
      toast("The Terms aren't available right now. Try again shortly.", "error");
      return;
    }
    setBusy("accept");
    try {
      await api.auth.acceptTerms(version);
      toast("Terms accepted", "success");
      router.replace(await nextAuthStep());
    } catch (e) {
      if (isApiError(e, "TERMS_VERSION_MISMATCH")) {
        // a newer version was published meanwhile: show it
        const v = (e.details as { currentVersion?: number } | undefined)?.currentVersion;
        const doc = await api.content.get("terms").catch(() => null);
        if (doc) setContent(doc);
        setVersion(v ?? doc?.version ?? version);
        toast("The Terms were just updated. Please review the new version.", "info");
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const decline = async () => {
    setBusy("decline");
    try {
      await api.auth.declineTerms();
    } catch {
      /* the session ends either way */
    }
    await logout();
    toast("You need to accept the Terms to use Nest", "info");
    router.replace("/auth/sign-in");
  };

  return (
    <CenteredAuthCard
      title={content?.title || "Terms & Conditions"}
      sub="Please review and accept our updated Terms to continue."
      backHref="/auth/sign-in"
    >
      {loading ? (
        <div className="grid place-items-center py-10">
          <Spinner />
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="max-h-[45vh] overflow-y-auto whitespace-pre-line rounded-[16px] border border-white/20 bg-white/10 p-4 text-left text-[12px] leading-relaxed text-text/85">
            {content?.body?.trim() ||
              content?.items?.map((i) => [i.title ?? i.question, i.body ?? i.answer].filter(Boolean).join("\n")).join("\n\n") ||
              "The Terms & Conditions could not be loaded."}
          </div>
          <Button type="button" variant="white" block loading={busy === "accept"} disabled={!!busy} onClick={accept} className="mt-8 h-11! text-[13px]!">
            Accept &amp; Continue
          </Button>
          <Button type="button" variant="outline" block loading={busy === "decline"} disabled={!!busy} onClick={decline} className="mt-3 h-11! text-[13px]!">
            Decline
          </Button>
        </div>
      )}
    </CenteredAuthCard>
  );
}
