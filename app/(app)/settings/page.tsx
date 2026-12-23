"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, PasswordInput } from "@/components/ui/form";
import {
  IconBell,
  IconBookmark,
  IconCard,
  IconChevronDown,
  IconDoc,
  IconKey,
  IconLock,
  IconMail,
  IconMessage,
  IconTeam,
  IconTrash,
  IconUserLock,
  IconWallet,
  IconWarn,
} from "@/components/ui/icons";
import { EmptyState, Modal, PageTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { logout, organizerHome, setMe } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { BankAccountsPanel, WalletPanel } from "./_components/wallet-panels";
import { AccountPanel, NotificationsPanel, PrivacyPanel, ReportsPanel, SessionsPanel } from "./_components/account-panels";
import { cn, strongPassword } from "@/lib/utils";

type Tab =
  | "password"
  | "account"
  | "notifications"
  | "safety"
  | "sessions"
  | "saved"
  | "reports"
  | "terms"
  | "bank"
  | "wallet"
  | "privacy"
  | "faq"
  | "support"
  | "delete";
const TAB_VALUES: Tab[] = ["password", "account", "notifications", "safety", "sessions", "reports", "terms", "bank", "wallet", "privacy", "faq", "support", "delete"];

// Figma order (account items after Change Password); Bank Accounts + Wallet are organizer-only panels.
// `href` items open their own page instead of a panel.
const ITEMS: { value: Tab; label: string; icon: ReactNode; organizer?: boolean; href?: string }[] = [
  { value: "password", label: "Change Password", icon: <IconLock size={16} /> },
  { value: "account", label: "Email & Phone", icon: <IconMail size={16} /> },
  { value: "notifications", label: "Notifications", icon: <IconBell size={16} /> },
  { value: "safety", label: "Privacy & Blocked Users", icon: <IconUserLock size={16} /> },
  { value: "sessions", label: "Active Sessions", icon: <IconKey size={16} /> },
  { value: "saved", label: "Saved", icon: <IconBookmark size={16} />, href: "/account/saved" },
  { value: "reports", label: "My Reports", icon: <IconWarn size={16} /> },
  { value: "terms", label: "Terms & Conditions", icon: <IconDoc size={16} /> },
  { value: "bank", label: "Bank Accounts", icon: <IconCard size={16} />, organizer: true },
  { value: "wallet", label: "Wallet", icon: <IconWallet size={16} />, organizer: true },
  { value: "privacy", label: "Privacy Policy", icon: <IconDoc size={16} /> },
  { value: "faq", label: "FAQ", icon: <IconDoc size={16} /> },
  { value: "support", label: "Support", icon: <IconMessage size={16} /> },
];

const SUPPORT_EMAIL = "Support@starmagic.com";

type ContentKind = "terms" | "privacy" | "faq";

/** Published CMS page (GET /content/:kind); `null` while loading, `false` when not published. */
function useContent(kind: ContentKind) {
  const [doc, setDoc] = useState<{ kind: ContentKind; value: Dto.PublicContentDto | false } | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.content
      .get(kind)
      .then((d) => !cancelled && setDoc({ kind, value: d }))
      .catch(() => !cancelled && setDoc({ kind, value: false }));
    return () => {
      cancelled = true;
    };
  }, [kind]);
  return doc?.kind === kind ? doc.value : null;
}

const DELETION_BLOCKERS: Record<string, string> = {
  owns_published_events: "Your organization has upcoming published events. Cancel them or wait until they end.",
  unsettled_orders: "You have an order waiting for payment. Complete or cancel it first.",
  open_disputes: "A payment dispute is still open.",
  pending_withdrawals: "A withdrawal is still being processed.",
  nonzero_balance: "Your organization wallet still holds earnings. Withdraw them or wait until they settle.",
  owed_balance: "Your organization owes a balance that must be settled first.",
  marketing_balance: "Your organization still has a marketing balance.",
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-dim">Loading…</div>}>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("tab") as Tab | null;
  const role = useNest((s) => s.role);
  const allowed = (t: Tab) => TAB_VALUES.includes(t) && (role === "organizer" || (t !== "bank" && t !== "wallet"));
  const tab: Tab = raw && allowed(raw) ? raw : "password";
  const setTab = (t: Tab) => router.replace(`/settings?tab=${t}`);

  const toast = useToast();
  const [switching, setSwitching] = useState(false);

  const becomeOrganizer = async () => {
    if (switching) return;
    setSwitching(true);
    try {
      setMe(await api.users.setMode("host"), "organizer");
      toast("Organizer mode enabled", "success");
      router.push(await organizerHome());
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="max-w-[1040px]">
      <PageTitle>Setting</PageTitle>
      <p className="mt-1 text-sm text-muted">Monitor Complaints and Search for User Issues</p>

      <div className="mt-6 grid grid-cols-1 gap-5 rounded-[28px] bg-surface-2 p-4 sm:p-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          {ITEMS.filter((it) => !it.organizer || role === "organizer").map((it) => {
            const active = tab === it.value;
            return (
              <button
                key={it.value}
                type="button"
                onClick={() => (it.href ? router.push(it.href) : setTab(it.value))}
                className={cn(
                  "flex h-[62px] items-center gap-3 rounded-[14px] px-6 text-[14px] font-medium transition",
                  active ? "bg-accent-gradient text-white shadow-[0_8px_24px_rgba(255,106,0,0.25)]" : "bg-[#141414] text-text hover:bg-surface",
                )}
              >
                <span className={active ? "text-white" : "text-text"}>{it.icon}</span>
                {it.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setTab("delete")}
            className={cn(
              "flex h-[62px] items-center gap-3 rounded-[14px] px-6 text-[14px] font-medium transition",
              tab === "delete" ? "bg-[#3a1616] text-danger ring-1 ring-danger/40" : "bg-[#221313] text-danger hover:bg-[#2c1616]",
            )}
          >
            <IconTrash size={16} /> Delete Account
          </button>

          {role !== "organizer" && (
            <button
              type="button"
              onClick={becomeOrganizer}
              disabled={switching}
              className="relative mt-2 flex items-center gap-4 overflow-hidden rounded-[16px] border border-accent/40 bg-gradient-to-br from-[#1b1b1b] to-[#0d0d0d] p-4 text-left transition hover:border-accent/70"
            >
              <span className="pointer-events-none absolute -left-6 -top-6 h-28 w-28 rounded-full bg-accent/25 blur-2xl" />
              <span className="relative grid h-[76px] w-[76px] shrink-0 place-items-center rounded-full bg-[#111] text-accent shadow-[0_0_30px_rgba(255,106,0,0.35)] ring-1 ring-accent/40">
                <IconTeam size={38} />
              </span>
              <span className="relative">
                <span className="block text-[18px] font-semibold text-text">
                  Become <span className="text-accent">Organizer</span>
                </span>
                <span className="mt-1 block text-[11px] leading-snug text-muted">Create events, manage guests, and grow your audience.</span>
              </span>
            </button>
          )}
        </div>

        <div className="min-w-0 self-start rounded-[32px] bg-surface p-4 sm:p-6">
          {tab === "password" && <ChangePassword />}
          {tab === "account" && <AccountPanel />}
          {tab === "notifications" && <NotificationsPanel />}
          {tab === "safety" && <PrivacyPanel />}
          {tab === "sessions" && <SessionsPanel />}
          {tab === "reports" && <ReportsPanel />}
          {tab === "terms" && <TextPanel kind="terms" title="Terms and Conditions" />}
          {tab === "bank" && <BankAccountsPanel />}
          {tab === "wallet" && <WalletPanel />}
          {tab === "privacy" && <TextPanel kind="privacy" title="Privacy Policy" />}
          {tab === "faq" && <FaqPanel />}
          {tab === "support" && <SupportPanel />}
          {tab === "delete" && <DeletePanel />}
        </div>
      </div>
    </div>
  );
}

function PanelTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-6 text-center text-[16px] font-semibold text-text">{children}</h2>;
}

function ChangePassword() {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [currentErr, setCurrentErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setCurrentErr(undefined);
    if (!current) return setErr("Enter your current password.");
    if (!strongPassword(next)) return setErr("New password must be 12+ characters with upper, lower, number and symbol.");
    if (next !== confirm) return setErr("Passwords do not match.");
    if (next === current) return setErr("New password must differ from the current one.");
    setErr(null);
    setBusy(true);
    try {
      // signs out every other session
      await api.auth.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      toast("Password changed successfully", "success");
    } catch (e) {
      if (isApiError(e, "INVALID_CREDENTIALS")) setCurrentErr("Current password is incorrect.");
      else if (isApiError(e, "SAME_PASSWORD")) setErr("New password must differ from the current one.");
      else if (isApiError(e, "WEAK_PASSWORD")) {
        const f = (e.details as { failures?: string[] } | undefined)?.failures;
        setErr(f?.length ? `Password needs: ${f.join(", ").replace(/_/g, " ")}` : e.message);
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[420px]">
      <PanelTitle>Change Password</PanelTitle>
      <div className="flex flex-col gap-5">
        <Field label="Current Password" error={currentErr}>
          <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="••••••••••" className="bg-[#0d0d0d]" />
        </Field>
        <Field label="Set New Password" error={err ?? undefined}>
          <div className="flex flex-col gap-3">
            <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} placeholder="New Password" className="bg-[#0d0d0d]" />
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm Password" className="bg-[#0d0d0d]" />
          </div>
        </Field>
        <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted">
          <li>At least 12 characters long but 14 or more is better.</li>
          <li>A combination of uppercase letters, lowercase letters, numbers, and symbols.</li>
        </ul>
        <Button variant="white" block className="mt-4" onClick={submit} loading={busy}>
          Change Password
        </Button>
      </div>
    </div>
  );
}

function TextPanel({ kind, title }: { kind: "terms" | "privacy"; title: string }) {
  const doc = useContent(kind);
  const paragraphs = doc
    ? (doc.body ?? "")
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  return (
    <div>
      <PanelTitle>{(doc && doc.title) || title}</PanelTitle>
      {doc === null ? (
        <div className="grid place-items-center py-10">
          <Spinner />
        </div>
      ) : paragraphs.length ? (
        <div className="flex flex-col gap-4 text-[12px] leading-relaxed text-muted">
          {paragraphs.map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              {p}
            </p>
          ))}
        </div>
      ) : (
        <EmptyState title="Not available yet" sub={`The ${title} haven't been published yet. Please check back soon.`} />
      )}
    </div>
  );
}

function FaqPanel() {
  const [open, setOpen] = useState<number | null>(0);
  const doc = useContent("faq");
  const faqs = doc
    ? (doc.items ?? []).map((it) => ({ q: it.question ?? it.title ?? "", a: it.answer ?? it.body ?? "" })).filter((f) => f.q)
    : [];
  return (
    <div>
      <PanelTitle>FAQ</PanelTitle>
      {doc === null && (
        <div className="grid place-items-center py-10">
          <Spinner />
        </div>
      )}
      {doc !== null && !faqs.length && <EmptyState title="No FAQs yet" sub="Frequently asked questions will appear here soon." />}
      <div className="flex flex-col gap-2">
        {faqs.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={`${i}-${f.q}`} className="rounded-[14px] bg-[#0d0d0d]">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13px] font-medium text-text"
              >
                {f.q}
                <IconChevronDown size={18} className={cn("shrink-0 text-white transition-transform duration-200", isOpen && "rotate-180")} />
              </button>
              {isOpen && <p className="px-4 pb-4 text-[12px] leading-relaxed text-muted">{f.a}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Support (Figma): support-agent illustration, "Need more help?" and the Email Support row. */
function SupportPanel() {
  return (
    <div>
      <PanelTitle>Support</PanelTitle>
      <Image
        src="/images/support-illustration.svg"
        alt="Support agent"
        width={260}
        height={210}
        className="mx-auto h-auto w-[220px] sm:w-[260px]"
      />
      <h3 className="mt-5 text-center text-[24px] font-bold text-text sm:text-[26px]">Need more help?</h3>
      <p className="mx-auto mt-2 max-w-[290px] text-center text-[14px] leading-relaxed text-text/90">
        Our dedicated team is ready to connect and support you anytime.
      </p>
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        className="mt-8 flex items-center gap-3.5 rounded-[16px] bg-[#0d0d0d] px-5 py-3.5 transition hover:bg-[#151515]"
      >
        <IconMail size={30} className="shrink-0 text-accent" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[14px] font-semibold text-text">Email Support</span>
          <span className="truncate text-xs text-text/90">{SUPPORT_EMAIL}</span>
        </span>
      </a>
    </div>
  );
}

function DeletePanel() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const [status, setStatus] = useState<Dto.DeletionStatusDto | null>(null);
  const [hasPassword, setHasPassword] = useState(true);
  const [labels, setLabels] = useState<Record<string, string>>(DELETION_BLOCKERS);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string>();
  const [busy, setBusy] = useState(false);

  // blockers (upcoming events, balances…) must be resolved before the button does anything
  useEffect(() => {
    let cancelled = false;
    api.users
      .deletionStatus()
      .then((s) => !cancelled && setStatus(s))
      .catch(() => {});
    api.users
      .me()
      .then((me) => !cancelled && setHasPassword(me.hasPassword))
      .catch(() => {});
    api.meta
      .contract()
      .then((c) => !cancelled && c.labels?.deletionBlockers && setLabels((l) => ({ ...l, ...c.labels!.deletionBlockers })))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const blockers = status?.blockers ?? [];

  const confirm = async () => {
    if (hasPassword && !password) {
      setPwError("Enter your password to confirm");
      return;
    }
    setBusy(true);
    try {
      const res = await api.users.requestDeletion(hasPassword ? password : undefined);
      setOpen(false);
      // the API signs out every session
      await logout();
      const when = res.scheduledFor ? new Date(res.scheduledFor).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;
      toast(when ? `Your account will be deleted on ${when}. Sign in before then to cancel.` : "Your account has been scheduled for deletion", "info");
      router.replace("/auth/role");
    } catch (e) {
      if (isApiError(e, "DELETION_BLOCKED")) {
        const b = (e.details as { blockers?: string[] } | undefined)?.blockers ?? [];
        setStatus((s) => (s ? { ...s, blockers: b } : { status: "active", blockers: b, graceDays: 30 }));
        setOpen(false);
        toast("Resolve the items below before deleting your account", "error");
      } else if (isApiError(e, "INVALID_CREDENTIALS") || isApiError(e, "INVALID_PASSWORD")) setPwError("Incorrect password");
      else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[420px]">
      <PanelTitle>Delete Account</PanelTitle>
      <p className="text-[13px] leading-relaxed text-muted">
        Deleting your account permanently removes your profile, posts, tickets and messages. This action cannot be undone.
      </p>
      {status?.graceDays ? (
        <p className="mt-2 text-[12px] leading-relaxed text-dim">You have {status.graceDays} days to change your mind: signing in again before then cancels the deletion.</p>
      ) : null}
      {blockers.length > 0 && (
        <ul className="mt-4 list-disc space-y-1 rounded-[14px] bg-[#221313] py-3 pl-8 pr-4 text-[12px] leading-relaxed text-danger">
          {blockers.map((b) => (
            <li key={b}>{labels[b] ?? b.replace(/_/g, " ")}</li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => {
          setPassword("");
          setPwError(undefined);
          setOpen(true);
        }}
        disabled={blockers.length > 0}
        className="mt-6 inline-flex h-13 w-full items-center justify-center rounded-full bg-[#e5323a] px-7 text-[15px] font-semibold text-white transition hover:bg-[#c92a31] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Delete my account
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete account?">
        <p className="text-sm text-muted">Are you sure? All of your data will be permanently erased.</p>
        {hasPassword && (
          <Field label="Password" error={pwError} className="mt-5">
            <PasswordInput
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setPwError(undefined);
              }}
              placeholder="Enter your password"
              autoComplete="current-password"
              className="bg-[#141414]"
            />
          </Field>
        )}
        <div className="mt-6 flex gap-3">
          <Button variant="ghost" block onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="inline-flex h-13 w-full items-center justify-center rounded-full bg-[#e5323a] px-7 text-[15px] font-semibold text-white transition hover:bg-[#c92a31] disabled:opacity-60"
          >
            {busy ? <Spinner className="h-4 w-4 border-white border-t-transparent" /> : "Delete"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
