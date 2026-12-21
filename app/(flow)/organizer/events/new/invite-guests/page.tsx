"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PEOPLE } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconSearch } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/primitives";
import { StepShell } from "../_lib/wizard-ui";
import { useDraft, WIZARD } from "../_lib/use-draft";

/** Figma "Invite Guests" (Invite-Only events): search people and Invite / Invited them, then Done. */
export default function InviteGuestsPage() {
  const router = useRouter();
  const { draft, patch, ready } = useDraft();
  const [q, setQ] = useState("");
  const invited = draft?.invitedGuests ?? [];

  const people = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? PEOPLE.filter((p) => [p.name, p.title, p.location].some((v) => v?.toLowerCase().includes(s))) : PEOPLE;
  }, [q]);

  const toggle = (id: string) =>
    patch({ visibility: "invite-only", invitedGuests: invited.includes(id) ? invited.filter((x) => x !== id) : [...invited, id] });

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
          {people.length === 0 && <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No one matches “{q}”.</p>}
          {people.map((p) => {
            const on = invited.includes(p.id);
            return (
              <div key={p.id} className="flex items-center gap-3 rounded-full bg-surface-2 py-2 pl-2 pr-2">
                <Avatar src={p.avatar} alt={p.name} size={44} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium text-text">{p.name}</span>
                  {p.title && <span className="truncate text-xs text-muted">{p.title}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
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
