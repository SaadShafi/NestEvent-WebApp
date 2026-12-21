"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { PublicUserDto } from "@/lib/api/types";
import type { EventItem } from "@/lib/types";
import { cn, isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Counter, Input } from "@/components/ui/form";
import { Avatar, EmptyState, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconMail, IconPhone } from "@/components/ui/icons";
import { ticketDetails } from "../../../_components/event-overview";
import { useEventOrders, useLoad } from "../_lib/event-ops";
import { LoadState, OpsPage } from "../_lib/ops-ui";

interface Recipient {
  name: string;
  avatar?: string;
  /** key used to mark the row as Sent (user id, email or phone) */
  contact: string;
  userId?: string;
  email?: string;
  phone?: string;
}

/** "+1 (415) 555-2671" → "+14155552671"; null when it isn't a phone number. */
function asPhone(v: string) {
  if (!/^\+?[\d\s().-]{7,}$/.test(v)) return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
}

const nameOf = (u: PublicUserDto) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user";

export function ComplimentaryTickets({ id }: { id: string }) {
  return (
    <OpsPage id={id} title="Complimentary Tickets" width="md" asideClassName="md:w-auto!">
      {(event) => <ComplimentaryForm event={event} />}
    </OpsPage>
  );
}

/** Send Complimentary Tickets — pick a guest, choose a ticket type + quantity, send for free. */
function ComplimentaryForm({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [typeId, setTypeId] = useState("");
  const [qty, setQty] = useState(1);
  const [sending, setSending] = useState(false);
  const [sentNow, setSentNow] = useState<string[]>([]);

  // complimentary orders already issued for this event mark their recipients as Sent
  const { orders: comps } = useEventOrders(event, { source: "complimentary" });
  const sentTo = useMemo(() => {
    const set = new Set(sentNow);
    for (const o of comps) {
      const b = o.raw.buyer;
      [o.raw.userId, b?.id, b?.email?.toLowerCase(), b?.phone].forEach((v) => v && set.add(v));
    }
    return set;
  }, [comps, sentNow]);

  const q = query.trim().toLowerCase();
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  // GET /users/search?q= — recipients must be existing Nest accounts
  const search = useLoad(debounced.length >= 2 ? `users:${debounced}` : null, () => api.users.search({ q: debounced, limit: 20 }));
  const guests = useMemo(
    () => (debounced.length >= 2 ? (search.data?.data ?? []).map((u) => ({ id: u.id, name: nameOf(u), avatar: u.avatar })) : []),
    [search.data, debounced],
  );
  // Anyone not in the results can still be sent a ticket by typing their account email or phone.
  const emailInvite = isEmail(q) ? q : null;
  const phoneInvite = !emailInvite ? asPhone(query.trim()) : null;

  const types = event.ticketTypes;
  const selected = types.find((t) => t.id === typeId);

  const open = (r: Recipient) => {
    if (!types.length) return toast("Add a ticket type to this event first", "error");
    setRecipient(r);
    setTypeId(types[0].id);
    setQty(1);
  };

  // POST /events/:id/complimentary
  const send = async () => {
    if (!recipient || !selected || sending) return;
    setSending(true);
    try {
      await api.orders.complimentary(event.id, {
        userId: recipient.userId,
        email: recipient.userId ? undefined : recipient.email,
        phone: recipient.userId || recipient.email ? undefined : recipient.phone,
        ticketTypeId: selected.id,
        qty,
      });
      setSentNow((l) => [...l, recipient.contact]);
      setRecipient(null);
      router.push(`/organizer/events/${event.id}/complimentary/sent`);
    } catch (e) {
      if (isApiError(e, "RECIPIENT_NOT_FOUND")) toast("No active Nest account matches this recipient", "error");
      else toast(errorMessage(e), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    // Figma: search field + a single column of guests (name + Send Ticket / Sent)
    <div className="flex max-w-[518px] flex-col gap-7">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search By Name, Phone, Email"
        aria-label="Search guests"
        className="h-14! border-white/5! bg-[#121212]! px-6! text-[16px]! md:h-[74px]! md:text-[18px]!"
      />

      {emailInvite && (
        <GuestRow
          name={emailInvite}
          sub="Invite by email"
          icon={<IconMail size={20} />}
          sent={sentTo.has(emailInvite)}
          onSend={() => open({ name: emailInvite, contact: emailInvite, email: emailInvite })}
        />
      )}
      {phoneInvite && (
        <GuestRow
          name={phoneInvite}
          sub="Send by phone number"
          icon={<IconPhone size={20} />}
          sent={sentTo.has(phoneInvite)}
          onSend={() => open({ name: phoneInvite, contact: phoneInvite, phone: phoneInvite })}
        />
      )}

      {debounced.length >= 2 && (search.loading || search.error) ? (
        <LoadState loading={search.loading} error={search.error} onRetry={search.reload} />
      ) : guests.length === 0 && !emailInvite && !phoneInvite ? (
        <EmptyState
          title={debounced.length >= 2 ? "No guests found" : "Find a guest"}
          sub={
            debounced.length >= 2
              ? "Try a different name, or type the full email address or phone number of their Nest account."
              : "Search by name, or type the email address or phone number of their Nest account."
          }
        />
      ) : (
        <div className="flex flex-col gap-4 sm:gap-[30px]">
          {guests.map((g) => (
            <GuestRow
              key={g.id}
              name={g.name}
              avatar={g.avatar}
              sent={sentTo.has(g.id)}
              onSend={() => open({ name: g.name, avatar: g.avatar, contact: g.id, userId: g.id })}
            />
          ))}
        </div>
      )}

      <Modal open={!!recipient} onClose={() => setRecipient(null)} title="Choose Ticket Type" className="max-h-[90dvh] overflow-y-auto">
        {recipient && (
          <div className="flex flex-col gap-4">
            {types.map((t) => {
              const active = t.id === typeId;
              return (
                <div
                  key={t.id}
                  className={cn(
                    "flex flex-col gap-3 rounded-[24px] border bg-surface-2 p-5 transition sm:flex-row sm:items-center",
                    active ? "border-accent" : "border-transparent hover:border-border-soft",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTypeId(t.id);
                      setQty(1);
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-1 text-left"
                    aria-pressed={active}
                  >
                    <span className="font-display text-[20px] font-bold text-text">{t.name}</span>
                    <span className="text-sm text-muted">{ticketDetails(t)}</span>
                  </button>
                  {active && (
                    <div className="self-start sm:self-auto">
                      <Counter value={qty} onChange={setQty} min={1} max={Math.max(1, t.maxPerOrder || 10)} />
                    </div>
                  )}
                </div>
              );
            })}
            <Button variant="white" size="lg" block disabled={!selected} loading={sending} onClick={send} className="mt-2">
              Send Ticket
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function GuestRow({
  name,
  sub,
  avatar,
  icon,
  sent,
  onSend,
}: {
  name: string;
  sub?: string;
  avatar?: string;
  icon?: ReactNode;
  sent: boolean;
  onSend: () => void;
}) {
  return (
    <div className="flex items-center gap-4 px-2 sm:gap-6">
      {icon ? (
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-surface text-accent sm:h-[76px] sm:w-[76px]">{icon}</span>
      ) : (
        <Avatar src={avatar} alt={name} size={76} className="max-sm:!h-16 max-sm:!w-16" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[17px] font-semibold text-text sm:text-[20px]">{name}</span>
        {sub && <span className="truncate text-xs text-dim">{sub}</span>}
      </div>
      {sent ? (
        <span className="inline-flex h-10 w-[112px] shrink-0 items-center justify-center rounded-full bg-accent text-[16px] font-semibold text-[#141414] sm:w-[127px] sm:text-[17px]">
          Sent
        </span>
      ) : (
        <button
          type="button"
          onClick={onSend}
          className="inline-flex h-10 w-[112px] shrink-0 items-center justify-center rounded-full bg-surface text-[15px] font-medium text-text transition hover:bg-surface-3 sm:w-[127px] sm:text-[16px]"
        >
          Send Ticket
        </button>
      )}
    </div>
  );
}
