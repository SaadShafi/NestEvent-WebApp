"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useNest } from "@/lib/store";
import { verifiedPostTip } from "@/lib/verified-post";
import { cn, uid } from "@/lib/utils";
import { IconBuilding, IconCalendar, IconCheckCircle, IconGrid, IconImage } from "@/components/ui/icons";
import { Modal } from "@/components/ui/primitives";

const OPTIONS = [
  { key: "post", label: "Post", icon: IconImage, href: "/social/create-post", roles: ["guest", "organizer"] },
  { key: "verified", label: "Create verified event post", icon: IconGrid, href: "/social/create-post?verified=1", roles: ["guest", "organizer"] },
  { key: "event", label: "Create Event", icon: IconCalendar, href: "/organizer/events/new/details", roles: ["organizer"] },
  { key: "org", label: "Create Organizer", icon: IconBuilding, href: "/organizer/organization/new", roles: ["organizer"] },
];

/** "Create" chooser modal — matches the Figma Create dialog. */
export function CreateMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const role = useNest((s) => s.role);
  const setDraft = useNest((s) => s.setDraft);
  const [sel, setSel] = useState<string>(role === "organizer" ? "event" : "post");
  const options = OPTIONS.filter((o) => o.roles.includes(role));

  // BUG-03: "Create verified event post" only when there is an event the user may post about
  const signedIn = useNest((s) => !!s.user);
  const [eligible, setEligible] = useState<number | null>(null);
  useEffect(() => {
    if (!open || !signedIn) return;
    let live = true;
    api.social.verifiedEvents().then(
      (l) => live && setEligible(l.length),
      () => live && setEligible(0),
    );
    return () => {
      live = false;
    };
  }, [open, signedIn]);
  const disabledTip = (key: string) => (key === "verified" ? verifiedPostTip(eligible, signedIn) : undefined);

  const go = (key: string) => {
    if (disabledTip(key)) return;
    const o = options.find((x) => x.key === key)!;
    setSel(key);
    if (key === "event") setDraft({ id: uid("draft"), step: 1 });
    onClose();
    router.push(o.href);
  };

  return (
    <Modal open={open} onClose={onClose} title="Create" className="max-w-[460px]">
      <div className="flex flex-col gap-3">
        {options.map((o) => {
          const Icon = o.icon;
          const tip = disabledTip(o.key);
          const active = sel === o.key && !tip;
          return (
            <div key={o.key} className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => go(o.key)}
                disabled={!!tip}
                aria-describedby={tip ? `create-${o.key}-tip` : undefined}
                title={tip}
                className={cn(
                  "flex h-16 items-center gap-3 rounded-full px-5 text-left text-[15px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
                  active ? "bg-accent-gradient text-white" : "bg-surface text-text hover:bg-surface-3 disabled:hover:bg-surface",
                )}
              >
                <Icon size={24} />
                <span className="flex-1">{o.label}</span>
                {active && <IconCheckCircle size={22} className="text-success" />}
              </button>
              {tip && (
                <p id={`create-${o.key}-tip`} className="pl-5 text-xs text-muted">
                  {tip}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
