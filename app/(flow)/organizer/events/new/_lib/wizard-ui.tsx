"use client";

import type { ReactNode } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle } from "@/components/ui/primitives";
import { IconCheck, IconEdit, IconTrash, IconWarn } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/** Wizard page frame: "← Back" header + big title (Figma Create Event steps). */
export function StepShell({
  title,
  sub,
  back,
  children,
  width = "sm",
}: {
  title: ReactNode;
  sub?: string;
  back: string;
  children: ReactNode;
  width?: "sm" | "md";
}) {
  return (
    <FlowPage title="Back" backHref={back} width={width}>
      <div className="flex flex-col gap-6">
        <DisplayTitle sub={sub}>{title}</DisplayTitle>
        {children}
      </div>
    </FlowPage>
  );
}

/** Orange-outlined "+ Add …" button used under wizard lists. */
export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-13 rounded-full border border-accent text-[15px] font-semibold text-accent transition hover:bg-accent/10"
    >
      + {children}
    </button>
  );
}

export function IconTile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent", className)}>{children}</span>
  );
}

export function ListRow({
  icon,
  title,
  sub,
  right,
  active,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  active?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("rounded-[24px] border bg-surface-2 px-4 py-4 transition sm:px-5", active ? "border-accent" : "border-transparent")}>
      <div className="flex items-center gap-3 sm:gap-4">
        {icon && <IconTile>{icon}</IconTile>}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="break-words text-[16px] font-semibold text-text">{title}</span>
          {sub && <span className="text-[13px] text-muted">{sub}</span>}
        </div>
        {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
      </div>
      {children}
    </div>
  );
}

export function RowActions({ label, onEdit, onDelete }: { label: string; onEdit?: () => void; onDelete?: () => void }) {
  return (
    <>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="grid h-8 w-8 place-items-center rounded-full bg-surface-3 text-text transition hover:bg-surface"
          aria-label={`Edit ${label}`}
          title="Edit"
        >
          <IconEdit size={14} />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="grid h-8 w-8 place-items-center rounded-full bg-danger/10 text-danger transition hover:bg-danger/20"
          aria-label={`Delete ${label}`}
          title="Delete"
        >
          <IconTrash size={14} />
        </button>
      )}
    </>
  );
}

/** Radio pills (e.g. Fixed Amount / Percentage, Sells Out / Can't Buy Limit). */
export function ChoicePills<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-13 items-center justify-center gap-2 rounded-full border px-3 text-[14px] font-medium transition",
              on ? "border-accent bg-accent/10 text-text" : "border-transparent bg-surface text-muted hover:bg-surface-3",
            )}
          >
            <RadioDot on={on} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Radio tiles with an icon (Question Type, Validity Type, Group Visibility …). */
export function ChoiceTiles<T extends string>({
  value,
  onChange,
  options,
  columns = 2,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; sub?: string; icon?: ReactNode }[];
  columns?: 2 | 3 | 4;
}) {
  return (
    <div
      className={cn("grid gap-3", columns === 2 && "grid-cols-2", columns === 3 && "grid-cols-1 sm:grid-cols-3", columns === 4 && "grid-cols-2")}
      role="radiogroup"
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative flex flex-col items-start gap-2 rounded-[22px] border bg-surface px-4 py-4 text-left transition",
              on ? "border-accent bg-accent/10" : "border-transparent hover:bg-surface-3",
            )}
          >
            {o.icon && <span className={cn("text-accent", !on && "text-muted")}>{o.icon}</span>}
            <span className="text-[14px] font-semibold text-text">{o.label}</span>
            {o.sub && <span className="text-xs text-muted">{o.sub}</span>}
            <span className="absolute right-4 top-4">
              <RadioDot on={on} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function RadioDot({ on }: { on: boolean }) {
  return (
    <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition", on ? "border-accent" : "border-dim")}>
      {on && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
    </span>
  );
}

export function CheckCircle({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "grid h-6 w-6 shrink-0 place-items-center rounded-full border transition",
        on ? "border-accent bg-accent text-white" : "border-dim text-transparent",
      )}
    >
      <IconCheck size={13} />
    </span>
  );
}

export function InfoNote({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-[20px] px-4 py-3.5 text-[13px]",
        tone === "info" ? "bg-accent/10 text-muted" : "bg-danger/10 text-danger",
      )}
    >
      <IconWarn size={18} className={cn("mt-px shrink-0", tone === "info" ? "text-accent" : "text-danger")} />
      <span>{children}</span>
    </div>
  );
}
