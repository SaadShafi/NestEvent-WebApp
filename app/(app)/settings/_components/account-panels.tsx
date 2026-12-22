"use client";

/**
 * Settings panels for the account endpoints: email / phone change, notification preferences,
 * privacy + blocked users, active sessions and the user's reports.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, PhoneInput, PillTabs, Toggle } from "@/components/ui/form";
import { Avatar, Badge, EmptyState, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { loadTaxonomy, logout, setMe } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { cn, isEmail, timeAgo } from "@/lib/utils";

export function PanelTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-6 text-center text-[16px] font-semibold text-text">{children}</h2>;
}

function Loading() {
  return (
    <div className="grid place-items-center py-10">
      <Spinner />
    </div>
  );
}

function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mb-2 px-1 text-[12px] font-semibold uppercase tracking-wide text-dim", className)}>{children}</p>;
}

/** Dark row used by every list in these panels (same tone as the FAQ / Support rows). */
function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-3 rounded-[14px] bg-[#0d0d0d] px-4 py-3", className)}>{children}</div>;
}

function ToggleRow({ title, sub, checked, onChange, disabled }: { title: string; sub?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Row>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] font-medium text-text">{title}</span>
        {sub && <span className="mt-0.5 text-[11px] leading-snug text-dim">{sub}</span>}
      </span>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </Row>
  );
}

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";

const showDevCode = (toast: ReturnType<typeof useToast>, res: unknown, fallback: string) => {
  const code = (res as { devCode?: unknown } | null)?.devCode;
  toast(typeof code === "string" && code ? `Code sent (dev code: ${code})` : fallback, "info");
};

const codeError = (e: unknown) => {
  if (isApiError(e, "OTP_INVALID")) return "That code is incorrect";
  if (isApiError(e, "OTP_EXPIRED")) return "This code has expired. Request a new one.";
  if (isApiError(e, "OTP_ATTEMPTS_EXCEEDED")) return "Too many attempts. Request a new code.";
  return undefined;
};

// ---------------------------------------------------------------- Email & phone

export function AccountPanel() {
  const [me, setMeDto] = useState<Dto.MeDto | null>(null);
  const [edit, setEdit] = useState<"email" | "phone" | null>(null);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    api.users
      .me()
      .then((m) => !cancelled && setMeDto(m))
      .catch((e) => !cancelled && toast(errorMessage(e), "error"));
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const updated = (m: Dto.MeDto) => {
    setMeDto(m);
    setMe(m);
    setEdit(null);
  };

  return (
    <div className="mx-auto max-w-[420px]">
      <PanelTitle>Email &amp; Phone</PanelTitle>
      {!me ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-3">
          <Row>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[12px] text-dim">Email</span>
              <span className="truncate text-[14px] font-medium text-text">{me.email || "Not set"}</span>
              {me.email && <span className={cn("text-[11px]", me.emailVerified ? "text-success" : "text-accent")}>{me.emailVerified ? "Verified" : "Not verified"}</span>}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setEdit("email")}>
              {me.email ? "Change" : "Add"}
            </Button>
          </Row>
          <Row>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[12px] text-dim">Phone</span>
              <span className="truncate text-[14px] font-medium text-text">{me.phone || "Not set"}</span>
              {me.phone && <span className={cn("text-[11px]", me.phoneVerified ? "text-success" : "text-accent")}>{me.phoneVerified ? "Verified" : "Not verified"}</span>}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setEdit("phone")}>
              {me.phone ? "Change" : "Add"}
            </Button>
          </Row>
          <p className="px-1 text-[12px] leading-relaxed text-dim">We send a 4-digit code to the new address or number. The change applies once you enter it.</p>
        </div>
      )}
      {edit && <ChangeContactModal kind={edit} onClose={() => setEdit(null)} onDone={updated} />}
    </div>
  );
}

function ChangeContactModal({ kind, onClose, onDone }: { kind: "email" | "phone"; onClose: () => void; onDone: (me: Dto.MeDto) => void }) {
  const toast = useToast();
  const [value, setValue] = useState("");
  const [dial, setDial] = useState("+1");
  const [target, setTarget] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const to = kind === "email" ? value.trim().toLowerCase() : `${dial}${value.replace(/\D/g, "")}`;
    if (kind === "email" && !isEmail(to)) return setErr("Enter a valid email address");
    if (kind === "phone" && value.replace(/\D/g, "").length < 6) return setErr("Enter a valid phone number");
    setErr(undefined);
    setBusy(true);
    try {
      const res = kind === "email" ? await api.users.changeEmail(to) : await api.users.changePhone(to);
      setTarget(to);
      setCode("");
      showDevCode(toast, res, kind === "email" ? `We emailed a code to ${to}` : `We texted a code to ${to}`);
    } catch (e) {
      if (isApiError(e, "EMAIL_TAKEN")) setErr("This email is already in use");
      else if (isApiError(e, "PHONE_TAKEN")) setErr("This phone number is already in use");
      else if (isApiError(e) && e.status === 429) setErr(errorMessage(e, "Please wait before requesting another code"));
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!target) return;
    if (!/^\d{4,8}$/.test(code.trim())) return setErr("Enter the code we sent you");
    setErr(undefined);
    setBusy(true);
    try {
      const me = kind === "email" ? await api.users.confirmEmail(target, code.trim()) : await api.users.confirmPhone(target, code.trim());
      toast(kind === "email" ? "Email updated" : "Phone number updated", "success");
      onDone(me);
    } catch (e) {
      setErr(codeError(e) ?? errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={kind === "email" ? "Change email" : "Change phone"}>
      {!target ? (
        <div className="flex flex-col gap-5">
          <Field label={kind === "email" ? "New email address" : "New phone number"} error={err}>
            {kind === "email" ? (
              <Input type="email" value={value} onChange={(e) => setValue(e.target.value)} placeholder="name@example.com" autoComplete="email" className="bg-[#141414]" invalid={!!err} />
            ) : (
              <PhoneInput value={value} onChange={setValue} dial={dial} onDialChange={setDial} className="bg-[#141414]" />
            )}
          </Field>
          <Button variant="white" block onClick={send} loading={busy}>
            Send code
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-sm text-muted">
            Enter the 4-digit code sent to <span className="font-medium text-text">{target}</span>.
          </p>
          <Field label="Verification code" error={err}>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="0000"
              className="bg-[#141414] tracking-[0.4em]"
              invalid={!!err}
            />
          </Field>
          <Button variant="white" block onClick={confirm} loading={busy}>
            Confirm
          </Button>
          <div className="flex justify-between text-[13px]">
            <button type="button" className="text-muted hover:text-text" onClick={() => setTarget(null)}>
              Use a different {kind === "email" ? "email" : "number"}
            </button>
            <button type="button" className="font-medium text-accent hover:underline disabled:opacity-50" onClick={send} disabled={busy}>
              Resend code
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- Notifications

type TypeInfo = Awaited<ReturnType<typeof api.notifications.types>>[number];

const TYPE_LABELS: Record<string, string> = {
  ticket_confirmed: "Ticket confirmations",
  complimentary_ticket: "Complimentary tickets",
  order_refunded: "Refunds",
  refund_declined: "Declined refunds",
  order_expired_refunded: "Expired orders",
  ticket_transferred: "Tickets sent to me",
  event_reminder: "Event reminders",
  event_updated: "Event changes",
  event_cancelled: "Event cancellations",
  event_invite: "Event invitations",
  waitlist_offer: "Waitlist offers",
  review_request: "Review requests",
  followed_org_new_event: "New events from organizers I follow",
  new_follower: "New followers",
  follow_request: "Follow requests",
  follow_accepted: "Accepted follow requests",
  post_liked: "Likes on my posts",
  post_commented: "Comments and tags",
  comment_replied: "Replies to my comments",
  message_received: "New messages",
  order_received: "New orders",
  refund_requested: "Refund requests",
  team_invite: "Team invitations",
  report_resolved: "Report outcomes",
  account: "Account notices",
};

const GROUPS: { key: string; title: string; types: string[] }[] = [
  { key: "tickets", title: "Tickets & orders", types: ["ticket_confirmed", "complimentary_ticket", "ticket_transferred", "order_refunded", "refund_declined", "order_expired_refunded"] },
  { key: "events", title: "Events", types: ["event_reminder", "event_updated", "event_cancelled", "event_invite", "waitlist_offer", "review_request", "followed_org_new_event"] },
  { key: "social", title: "Social", types: ["new_follower", "follow_request", "follow_accepted", "post_liked", "post_commented", "comment_replied"] },
  { key: "messages", title: "Messages", types: ["message_received"] },
  { key: "account", title: "Account", types: ["account", "report_resolved", "team_invite"] },
];

/** Types the API always delivers (transactional), whatever the opt-out map says. */
const ALWAYS_ON = new Set([
  "account",
  "complimentary_ticket",
  "event_access_changed",
  "event_approved",
  "event_cancelled",
  "event_rejected",
  "order_expired_refunded",
  "order_refunded",
  "organization_review",
  "refund_declined",
  "refund_requested",
  "report_resolved",
  "sms_blast_reviewed",
  "team_invite",
  "ticket_confirmed",
  "ticket_transferred",
  "waitlist_offer",
]);
const alwaysOn = (t: string) => ALWAYS_ON.has(t) || /^(boost|deposit|withdrawal|organization)_/.test(t);
const typeLabel = (t: string) => TYPE_LABELS[t] ?? t.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function NotificationsPanel() {
  const toast = useToast();
  const isHost = useNest((s) => s.role === "organizer" || s.myOrgs.length > 0);
  const [prefs, setPrefs] = useState<{ pushEnabled: boolean; notificationPrefs: Record<string, boolean> } | null>(null);
  const [types, setTypes] = useState<TypeInfo[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.notifications
      .preferences()
      .then((p) => !cancelled && setPrefs({ pushEnabled: p.pushEnabled !== false, notificationPrefs: p.notificationPrefs ?? {} }))
      .catch((e) => {
        if (cancelled) return;
        setPrefs({ pushEnabled: true, notificationPrefs: {} });
        toast(errorMessage(e), "error");
      });
    api.notifications
      .types()
      .then((t) => !cancelled && setTypes(t))
      .catch(() => !cancelled && setTypes([]));
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const groups = useMemo(() => {
    if (!types) return [];
    const visible = types.filter((t) => t.sent !== false && t.audience !== "admin" && (isHost || t.audience !== "host"));
    const known = new Set(visible.map((t) => t.type));
    const placed = new Set<string>();
    const out = GROUPS.map((g) => {
      const list = g.types.filter((t) => known.has(t));
      list.forEach((t) => placed.add(t));
      return { ...g, types: list };
    });
    const rest = visible.map((t) => t.type).filter((t) => !placed.has(t));
    const hosting = rest.filter((t) => visible.find((v) => v.type === t)?.audience === "host");
    const other = rest.filter((t) => !hosting.includes(t));
    if (hosting.length) out.push({ key: "hosting", title: "Hosting", types: hosting });
    if (other.length) out.push({ key: "other", title: "Other", types: other });
    return out.filter((g) => g.types.length);
  }, [types, isHost]);

  const save = async (key: string, body: { pushEnabled?: boolean; notificationPrefs?: Record<string, boolean> }) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({
      pushEnabled: body.pushEnabled ?? prefs.pushEnabled,
      notificationPrefs: { ...prefs.notificationPrefs, ...body.notificationPrefs },
    });
    setSaving(key);
    try {
      const res = (await api.notifications.updatePreferences(body)) as { pushEnabled?: boolean; notificationPrefs?: Record<string, boolean> };
      if (res && typeof res === "object" && "notificationPrefs" in res) {
        setPrefs({ pushEnabled: res.pushEnabled !== false, notificationPrefs: res.notificationPrefs ?? {} });
      }
    } catch (e) {
      setPrefs(before);
      toast(errorMessage(e), "error");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="mx-auto max-w-[480px]">
      <PanelTitle>Notifications</PanelTitle>
      {!prefs || !types ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-5">
          <ToggleRow
            title="Push notifications"
            sub="Master switch for alerts on your devices. Your in-app notification list keeps every update."
            checked={prefs.pushEnabled}
            onChange={(v) => save("push", { pushEnabled: v })}
            disabled={saving === "push"}
          />
          {!groups.length && <EmptyState title="No notification types" sub="Notification settings aren't available right now." />}
          {groups.map((g) => (
            <div key={g.key}>
              <SectionLabel>{g.title}</SectionLabel>
              <div className="flex flex-col gap-2">
                {g.types.map((t) => {
                  const locked = alwaysOn(t);
                  return (
                    <ToggleRow
                      key={t}
                      title={typeLabel(t)}
                      sub={locked ? "Always on: important updates about your tickets, money or account" : undefined}
                      checked={locked || prefs.notificationPrefs[t] !== false}
                      onChange={(v) => save(t, { notificationPrefs: { [t]: v } })}
                      disabled={locked || saving === t}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Privacy & blocked users

type PrivacySettings = Required<Pick<Dto.MeDto["settings"], "privateAccount" | "attendeeVisibility" | "defaultPostVisibility" | "marketingConsent">>;

export function PrivacyPanel() {
  const toast = useToast();
  const [s, setS] = useState<PrivacySettings | null>(null);
  const [saving, setSaving] = useState<keyof PrivacySettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.users
      .me()
      .then((me) => {
        if (cancelled) return;
        const st = me.settings ?? {};
        setS({
          privateAccount: st.privateAccount ?? me.privateAccount ?? false,
          attendeeVisibility: st.attendeeVisibility ?? "public",
          defaultPostVisibility: st.defaultPostVisibility ?? "public",
          marketingConsent: st.marketingConsent ?? false,
        });
      })
      .catch((e) => !cancelled && toast(errorMessage(e), "error"));
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const update = async <K extends keyof PrivacySettings>(key: K, value: PrivacySettings[K]) => {
    if (!s) return;
    const before = s;
    setS({ ...s, [key]: value });
    setSaving(key);
    try {
      const me = await api.users.updateSettings({ [key]: value } as Partial<PrivacySettings>);
      setMe(me);
    } catch (e) {
      setS(before);
      toast(errorMessage(e), "error");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="mx-auto max-w-[480px]">
      <PanelTitle>Privacy &amp; Safety</PanelTitle>
      {!s ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-2">
          <ToggleRow
            title="Private account"
            sub="People must send a follow request before they can see your posts."
            checked={s.privateAccount}
            onChange={(v) => update("privateAccount", v)}
            disabled={saving === "privateAccount"}
          />
          <ToggleRow
            title="Show me in guest lists"
            sub="Let other attendees see that you're going to an event."
            checked={s.attendeeVisibility === "public"}
            onChange={(v) => update("attendeeVisibility", v ? "public" : "hidden")}
            disabled={saving === "attendeeVisibility"}
          />
          <ToggleRow
            title="Marketing emails"
            sub="News, offers and event recommendations from Nest."
            checked={s.marketingConsent}
            onChange={(v) => update("marketingConsent", v)}
            disabled={saving === "marketingConsent"}
          />
          <div className="mt-3">
            <SectionLabel>Default post audience</SectionLabel>
            <PillTabs
              size="md"
              tabs={[
                { value: "public", label: "Everyone" },
                { value: "followers", label: "Followers" },
              ]}
              value={s.defaultPostVisibility}
              onChange={(v) => v !== s.defaultPostVisibility && update("defaultPostVisibility", v)}
              className="rounded-full bg-[#0d0d0d] p-1"
            />
          </div>
        </div>
      )}
      <BlockedUsers />
    </div>
  );
}

function BlockedUsers() {
  const toast = useToast();
  const [list, setList] = useState<Dto.PublicUserDto[] | null>(null);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const r = await api.users.blocks({ page: p, limit: 20 });
        setList((l) => (p === 1 ? r.data : [...(l ?? []), ...r.data.filter((u) => !l?.some((x) => x.id === u.id))]));
        setPage(p);
        const tp = r.pagination.totalPages;
        setMore(tp ? p < tp : r.data.length === 20);
      } catch (e) {
        setList((l) => l ?? []);
        toast(errorMessage(e), "error");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load(1);
  }, [load]);

  const unblock = async (u: Dto.PublicUserDto) => {
    setBusy(u.id);
    try {
      await api.users.unblock(u.id);
      setList((l) => l?.filter((x) => x.id !== u.id) ?? null);
      toast(`${u.displayName || u.firstName} unblocked`, "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-8">
      <SectionLabel>Blocked users</SectionLabel>
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState title="No blocked users" sub="People you block can't message you or see your posts." />
      ) : (
        <div className="flex flex-col gap-2">
          {list.map((u) => {
            const name = u.displayName || `${u.firstName} ${u.lastName}`.trim();
            return (
              <Row key={u.id}>
                <Link href={`/users/${u.id}`} className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-80">
                  <Avatar src={u.avatar} alt={name} size={40} />
                  <span className="truncate text-[14px] font-medium text-text">{name}</span>
                </Link>
                <Button variant="ghost" size="sm" loading={busy === u.id} onClick={() => unblock(u)}>
                  Unblock
                </Button>
              </Row>
            );
          })}
          {more && (
            <Button variant="ghost" size="sm" className="mx-auto mt-2" loading={loading} onClick={() => load(page + 1)}>
              Load more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Sessions

function deviceLabel(s: Dto.SessionDto) {
  if (s.deviceName) return s.deviceName;
  const ua = s.userAgent ?? "";
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /okhttp|Dart|Expo|CFNetwork/i.test(ua) ? "Nest app" : "Browser";
  const os = /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export function SessionsPanel() {
  const toast = useToast();
  const router = useRouter();
  const [list, setList] = useState<Dto.SessionDto[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.auth.sessions();
      setList([...r].filter((s) => s.scope !== "admin").sort((a, b) => Number(b.current) - Number(a.current) || (b.lastUsedAt ?? b.createdAt).localeCompare(a.lastUsedAt ?? a.createdAt)));
    } catch (e) {
      setList((l) => l ?? []);
      toast(errorMessage(e), "error");
    }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const revoke = async (s: Dto.SessionDto) => {
    setBusy(s.id);
    try {
      await api.auth.revokeSession(s.id);
      setList((l) => l?.filter((x) => x.id !== s.id) ?? null);
      toast("Device signed out", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const logoutOthers = async () => {
    setBusy("others");
    try {
      const r = await api.auth.logoutOthers();
      toast(r.revoked ? `Signed out of ${r.revoked} other device${r.revoked === 1 ? "" : "s"}` : "No other devices were signed in", "success");
      await load();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const logoutEverywhere = async () => {
    setBusy("all");
    try {
      await api.auth.logoutAll();
    } catch (e) {
      setBusy(null);
      toast(errorMessage(e), "error");
      return;
    }
    await logout();
    toast("Signed out of every device", "success");
    router.replace("/auth/role");
  };

  const others = list?.filter((s) => !s.current).length ?? 0;

  return (
    <div className="mx-auto max-w-[480px]">
      <PanelTitle>Active Sessions</PanelTitle>
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState title="No active sessions" />
      ) : (
        <div className="flex flex-col gap-2">
          {list.map((s) => (
            <Row key={s.id}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 text-[14px] font-medium text-text">
                  <span className="truncate">{deviceLabel(s)}</span>
                  {s.current && <Badge className="h-5 shrink-0 px-2 text-[10px]">This device</Badge>}
                </span>
                <span className="mt-0.5 truncate text-[11px] text-dim">
                  {s.current ? "Active now" : `Last active ${timeAgo(s.lastUsedAt ?? s.createdAt)}`}
                  {s.ip ? ` · ${s.ip}` : ""}
                  {` · Signed in ${fmtDate(s.createdAt)}`}
                </span>
              </span>
              {!s.current && (
                <Button variant="ghost" size="sm" loading={busy === s.id} onClick={() => revoke(s)}>
                  Sign out
                </Button>
              )}
            </Row>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-col gap-3">
        <Button variant="ghost" block onClick={logoutOthers} loading={busy === "others"} disabled={!others}>
          Log out of all other devices
        </Button>
        <Button variant="danger" block onClick={() => setConfirmAll(true)}>
          Log out everywhere
        </Button>
      </div>
      <Modal open={confirmAll} onClose={() => setConfirmAll(false)} title="Log out everywhere?">
        <p className="text-sm text-muted">Every device, including this one, will be signed out. You&apos;ll need to sign in again.</p>
        <div className="mt-6 flex gap-3">
          <Button variant="ghost" block onClick={() => setConfirmAll(false)}>
            Cancel
          </Button>
          <Button variant="danger" block onClick={logoutEverywhere} loading={busy === "all"}>
            Log out
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- My reports

const TARGET_LABEL: Record<Dto.ReportReceiptDto["targetType"], string> = { post: "Post", user: "User", comment: "Comment", event: "Event" };
const STATUS_LABEL: Record<Dto.ReportReceiptDto["status"], string> = { open: "Under review", reviewed: "Reviewed", dismissed: "Dismissed", actioned: "Action taken" };
const OUTCOME_LABEL: Record<string, string> = {
  dismiss: "No violation found",
  warn: "The author was warned",
  remove: "The content was removed",
  suspend: "The account was suspended",
};

function targetHref(r: Dto.ReportReceiptDto) {
  if (r.targetType === "post") return `/social/post/${r.targetId}`;
  if (r.targetType === "user") return `/users/${r.targetId}`;
  if (r.targetType === "event") return `/events/${r.targetId}`;
  return undefined;
}

export function ReportsPanel() {
  const toast = useToast();
  const [list, setList] = useState<Dto.ReportReceiptDto[] | null>(null);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const reasons = useNest((s) => s.taxonomy.report_reason);

  const load = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const r = await api.social.myReports({ page: p, limit: 20 });
        setList((l) => (p === 1 ? r.data : [...(l ?? []), ...r.data]));
        setPage(p);
        const tp = r.pagination.totalPages;
        setMore(tp ? p < tp : r.data.length === 20);
      } catch (e) {
        setList((l) => l ?? []);
        toast(errorMessage(e), "error");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadTaxonomy("report_reason");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load(1);
  }, [load]);

  const reasonLabel = (k: string) => reasons?.find((t) => t.key === k)?.label ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

  return (
    <div className="mx-auto max-w-[480px]">
      <PanelTitle>My Reports</PanelTitle>
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState title="No reports" sub="Content you report will show up here with its review status." />
      ) : (
        <div className="flex flex-col gap-2">
          {list.map((r) => {
            const href = targetHref(r);
            const resolved = r.status !== "open";
            return (
              <Row key={r.receiptId} className="items-start">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[14px] font-medium text-text">
                    {TARGET_LABEL[r.targetType] ?? r.targetType}
                    {href && (
                      <Link href={href} className="ml-2 text-[12px] font-medium text-accent hover:underline">
                        View →
                      </Link>
                    )}
                  </span>
                  <span className="text-[12px] text-muted">Reason: {reasonLabel(r.reason)}</span>
                  {r.outcome && <span className="text-[12px] text-muted">{OUTCOME_LABEL[r.outcome] ?? r.outcome}</span>}
                  <span className="text-[11px] text-dim">
                    Submitted {fmtDate(r.submittedAt)}
                    {r.resolvedAt ? ` · Resolved ${fmtDate(r.resolvedAt)}` : ""}
                  </span>
                </span>
                <Badge color={resolved ? (r.status === "actioned" ? "green" : "dark") : "orange"} className="h-6 shrink-0 px-2.5 text-[11px]">
                  {STATUS_LABEL[r.status] ?? r.status}
                </Badge>
              </Row>
            );
          })}
          {more && (
            <Button variant="ghost" size="sm" className="mx-auto mt-2" loading={loading} onClick={() => load(page + 1)}>
              Load more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
