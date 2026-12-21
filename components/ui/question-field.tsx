"use client";

import { useRef, useState } from "react";
import type { CheckoutQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Checkbox, Field, Input } from "./form";
import { IconUpload } from "./icons";

const MAX_FILE = 5 * 1024 * 1024;
const ACCEPT = ".png,.jpg,.jpeg,.pdf";

/** Error text when a required checkout question is unanswered, else undefined. */
export function missingAnswer(q: CheckoutQuestion, v: string | string[] | undefined) {
  const empty = Array.isArray(v) ? v.length === 0 : !v?.trim();
  if (!q.required || !empty) return undefined;
  return q.type === "file" ? "Upload a file" : q.type === "text" ? "This field is required" : "Choose an option";
}

/** One organizer checkout question rendered as a form field (text / single / multi select / file). */
export function QuestionField({
  q,
  value,
  error,
  onChange,
  onFile,
}: {
  q: CheckoutQuestion;
  value?: string | string[];
  error?: string;
  onChange: (v: string | string[]) => void;
  /** File questions: receives the picked file (e.g. to upload it); its name is shown once this resolves. */
  onFile?: (file: File) => Promise<void> | void;
}) {
  const label = q.required ? `${q.label} *` : q.label;
  if (q.type === "text") {
    return (
      <Field label={label} error={error}>
        <Input value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="Type your answer" maxLength={200} invalid={!!error} />
      </Field>
    );
  }
  if (q.type === "single") {
    return (
      <Field label={label} error={error}>
        <div className="flex flex-wrap gap-3" role="radiogroup">
          {(q.options ?? []).map((o) => {
            const on = value === o;
            return (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(o)}
                className={cn(
                  "flex h-12 items-center gap-2.5 rounded-full border px-5 text-sm transition",
                  on ? "border-accent bg-accent/10 text-text" : "border-transparent bg-surface text-muted hover:bg-surface-3",
                )}
              >
                <span className={cn("grid h-5 w-5 place-items-center rounded-full border-2", on ? "border-accent" : "border-dim")}>
                  {on && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
                </span>
                {o}
              </button>
            );
          })}
        </div>
      </Field>
    );
  }
  if (q.type === "multi") {
    const list = Array.isArray(value) ? value : [];
    return (
      <Field label={label} error={error}>
        <div className="grid grid-cols-1 gap-3 rounded-[24px] bg-surface px-5 py-4 sm:grid-cols-2">
          {(q.options ?? []).map((o) => (
            <Checkbox key={o} checked={list.includes(o)} onChange={(v) => onChange(v ? [...list, o] : list.filter((x) => x !== o))} label={o} />
          ))}
        </div>
      </Field>
    );
  }
  return <FileField label={label} value={value as string | undefined} error={error} onChange={onChange} onFile={onFile} />;
}

function FileField({
  label,
  value,
  error,
  onChange,
  onFile,
}: {
  label: string;
  value?: string;
  error?: string;
  onChange: (v: string) => void;
  onFile?: (file: File) => Promise<void> | void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  return (
    <Field label={label} error={localError ?? error} hint="PNG, JPG or PDF, up to 5 MB">
      <div className={cn("flex h-14 items-center gap-3 rounded-full bg-surface pl-2 pr-5", (localError || error) && "ring-1 ring-danger/60")}>
        <button
          type="button"
          onClick={() => ref.current?.click()}
          disabled={uploading}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#0d0d0d] transition hover:bg-white/90"
        >
          <IconUpload size={16} /> Choose File
        </button>
        <span className={cn("min-w-0 flex-1 truncate text-sm", value && !uploading ? "text-text" : "text-dim")}>
          {uploading ? "Uploading…" : value || "No file chosen"}
        </span>
        <input
          ref={ref}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (!/\.(png|jpe?g|pdf)$/i.test(f.name)) return setLocalError("Only PNG, JPG or PDF files");
            if (f.size > MAX_FILE) return setLocalError("File is larger than 5 MB");
            setLocalError(undefined);
            if (!onFile) return onChange(f.name);
            setUploading(true);
            try {
              await onFile(f);
            } catch (err) {
              setLocalError(err instanceof Error && err.message ? err.message : "Upload failed. Try again.");
            } finally {
              setUploading(false);
            }
          }}
        />
      </div>
    </Field>
  );
}
