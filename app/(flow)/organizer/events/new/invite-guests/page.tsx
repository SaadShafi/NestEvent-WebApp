"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { cn, isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconSearch } from "@/components/ui/icons";
import { Avatar, Spinner } from "@/components/ui/primitives";
import { StepShell } from "../_lib/wizard-ui";
import { useDraft, WIZARD } from "../_lib/use-draft";

interface Person {
  /** What goes into draft.invitedGuests: a user id, an email or a phone number. */
  key: string;
  name: string;
  title?: string;
  avatar?: string;
}

const isPhone = (v: string) => /^\+?[\d\s()-]{7,}$/.test(v);

/** Figma "Invite Guests" (Invite-Only events): search people (GET /users/search) or type an email / phone, then Done. */
export default function InviteGuestsPage() {
  const router = useRouter();
  const { draft, patch, ready } = useDraft();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  // names of people picked from search results, so the invited list stays readable
  const [known, setKnown] = useState<Record<string, Person>>({});
  const invited = useMemo(() => draft?.invitedGuests ?? [], [draft?.invitedGuests]);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    let alive = true;
    const t = setTimeout(() => {
      setSearching(true);
      api.users
        .search({ q: s, limit: 20 })
        .then((res) => {
          if (!alive) return;
          setResults(
            res.data.map((u) => ({
              key: u.id,
              name: u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user",
              title: u.title,
              avatar: u.avatarType === "video" ? u.avatarPoster ?? u.avatar : u.avatar,
            })),
          );
        })
        .catch(() => alive && setResults([]))
        .finally(() => alive && setSearching(false));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const people = useMemo<Person[]>(() => {
    const s = q.trim();
    if (s.length < 2) return invited.map((k) => known[k] ?? { key: k, name: k.includes("@") || isPhone(k) ? k : "Invited guest" });
    // a typed email / phone can be invited directly, even without a Nest account
    const direct = isEmail(s) || isPhone(s) ? [{ key: s, name: s, title: "Invite by " + (isEmail(s) ? "email" : "phone") }] : [];
    return [...direct, ...results.filter((p) => p.key !== s)];
  }, [q, results, invited, known]);

  const toggle = (p: Person) => {
    setKnown((k) => ({ ...k, [p.key]: p }));
    patch({ visibility: "invite-only", invitedGuests: invited.includes(p.key) ? invited.filter((x) => x !== p.key) : [...invited, p.key] });
  };

  return (
    <StepShell back={WIZARD.visibility} title="Invite Guests" sub="Only invited guests can see and book this event.">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, phone, email" left={<IconSearch size={18} />} aria-label="Search guests" />

      {!ready ? (
        <p className="text-dim">Loading…</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="px-1 text-sm text-muted">
            {invited.length} {invited.length === 1 ? "guest" : "guests"} invited
          </p>
          {searching && <Spinner className="h-5 w-5" />}
          {people.length === 0 && !searching && (
            <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">
              {q.trim().length < 2 ? "Search for people, or type an email or phone number." : `No one matches “${q}”.`}
            </p>
          )}
          {people.map((p) => {
            const on = invited.includes(p.key);
            return (
              <div key={p.key} className="flex items-center gap-3 rounded-full bg-surface-2 py-2 pl-2 pr-2">
                <Avatar src={p.avatar} alt={p.name} size={44} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium text-text">{p.name}</span>
                  {p.title && <span className="truncate text-xs text-muted">{p.title}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => toggle(p)}
                  aria-pressed={on}
                  className={cn(
                    "h-10 min-w-[96px] rounded-full px-5 text-sm font-semibold transition",
                    on ? "bg-accent-gradient text-white" : "bg-white text-[#0d0d0d] hover:bg-white/90",
                  )}
                >
                  {on ? "Invited" : "Invite"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <Button variant="primary" size="lg" block disabled={!ready} onClick={() => router.push(WIZARD.visibility)}>
        Done
      </Button>
    </StepShell>
  );
}
