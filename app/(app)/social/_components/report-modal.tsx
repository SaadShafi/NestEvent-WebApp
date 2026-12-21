"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { loadTaxonomy } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { Post } from "@/lib/types";
import { DEFAULT_REPORT_REASONS } from "./social-api";

/** Something other than a post to report (a profile or a comment). */
export interface ReportTarget {
  type: "user" | "comment";
  id: string;
  title: string;
  subtitle?: string;
  cover?: string;
}

export function ReportModal({
  post,
  target,
  open,
  onClose,
}: {
  post: Post | null;
  target?: ReportTarget | null;
  open: boolean;
  onClose: () => void;
}) {
  const reasons = useNest((s) => s.taxonomy.report_reason);
  const list = reasons?.length ? reasons : DEFAULT_REPORT_REASONS;
  const [reason, setReason] = useState<string>("other");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (open) void loadTaxonomy("report_reason");
  }, [open]);

  const item = post
    ? { type: "post" as const, id: post.id, title: post.title, subtitle: post.caption, cover: post.media[0]?.url, badge: "Post" }
    : target
      ? { ...target, badge: target.type === "user" ? "Profile" : "Comment" }
      : null;

  const submit = async () => {
    if (!item) return;
    const note = comment.trim();
    if (reason === "other" && !note) {
      toast("Please describe the issue", "error");
      return;
    }
    setBusy(true);
    try {
      await api.social.report({ targetType: item.type, targetId: item.id, reason, comment: note || undefined });
      toast("Report submitted. Thanks for keeping NEST safe.", "success");
      setComment("");
      setReason("other");
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!item) return null;
  const cover = item.cover;
  // API limit for the comment is 100 characters.
  const max = 100;

  return (
    <Modal open={open} onClose={onClose} title="Report" className="max-w-[460px] bg-[#141414] p-5">
      <div className="flex items-start gap-3">
        <div className="relative h-[70px] w-[70px] shrink-0 overflow-hidden rounded-[12px] bg-surface">
          {cover && <Image src={cover} alt="" fill sizes="70px" className="object-cover" unoptimized={cover.startsWith("/uploads")} />}
        </div>
        <div className="min-w-0 flex-1">
          <span className="inline-flex h-5 items-center rounded-full bg-accent px-2 text-[10px] font-semibold text-white">{item.badge}</span>
          <p className="mt-1 truncate text-[15px] font-semibold text-text">{item.title}</p>
          <p className="line-clamp-2 text-[11px] leading-snug text-muted">{item.subtitle}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {list.map((r) => {
          const active = reason === r.key;
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => setReason(r.key)}
              className={cn(
                "h-8 rounded-full px-4 text-xs font-medium transition",
                active ? (r.key === "other" ? "bg-[#e5323a] text-white" : "bg-accent text-white") : "bg-surface text-text hover:bg-surface-3",
              )}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      <div className="relative mt-4">
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, max))}
          placeholder="Enter Additional Comment"
          className="min-h-[120px] w-full resize-none rounded-[20px] bg-[#0d0d0d] px-4 py-3 pb-8 text-[13px] text-text placeholder:text-dim border border-border focus:border-border-soft"
        />
        <span className="pointer-events-none absolute bottom-3 right-4 text-[11px] text-dim">
          {comment.length}/{max}
        </span>
      </div>

      <Button variant="white" block className="mt-4" onClick={submit} loading={busy}>
        Submit Report
      </Button>
    </Modal>
  );
}
