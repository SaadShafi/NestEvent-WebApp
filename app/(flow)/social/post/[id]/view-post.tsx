"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNest } from "@/lib/store";
import { api, errorMessage, isApiError } from "@/lib/api";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconWarn } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { Reel } from "@/app/(app)/social/_components/reel";
import { ReportModal } from "@/app/(app)/social/_components/report-modal";
import { ingestPosts } from "@/app/(app)/social/_components/social-api";

/** "View Post": a single post laid out like a feed reel, with comments and report (Figma: post → View Post → Comment / Report). */
export function ViewPost({ id }: { id: string }) {
  const router = useRouter();
  const post = useNest((s) => s.posts.find((p) => p.id === id));
  const meId = useNest((s) => s.user?.id);
  const [muted, setMuted] = useState(true);
  const [report, setReport] = useState(false);
  // GET /posts/:id — the cached copy (if any) shows at once and is refreshed.
  const [state, setState] = useState<{ id: string; status: "loading" | "ok" | "error"; error?: string; code?: string }>({
    id,
    status: "loading",
  });
  const status = state.id === id ? state : { id, status: "loading" as const };

  useEffect(() => {
    let cancelled = false;
    api.social
      .post(id)
      .then((p) => {
        if (cancelled) return;
        ingestPosts([p]);
        setState({ id, status: "ok" });
      })
      .catch((e) => {
        if (cancelled) return;
        if (isApiError(e, "POST_NOT_FOUND") || isApiError(e, "NOT_FOUND")) {
          useNest.setState((s) => ({ posts: s.posts.filter((p) => p.id !== id) }));
        }
        setState({ id, status: "error", error: errorMessage(e), code: isApiError(e) ? e.code : undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!post) {
    if (status.status === "loading") {
      return (
        <FlowPage title="View Post" width="md">
          <div className="grid min-h-[40vh] place-items-center">
            <Spinner />
          </div>
        </FlowPage>
      );
    }
    const followersOnly = status.code === "FOLLOWERS_ONLY";
    return (
      <FlowPage title="View Post" width="md">
        <EmptyState
          title={followersOnly ? "Followers only" : "Post not found"}
          sub={followersOnly ? "This post is visible to followers only." : status.code === "POST_NOT_FOUND" || status.code === "NOT_FOUND" || status.code === "INVALID_ID" ? "This post may have been removed." : status.error}
          action={<Button href="/social">Go to Social</Button>}
        />
      </FlowPage>
    );
  }

  const isMe = post.authorId === meId;

  return (
    <FlowPage title="View Post" width="md">
      <div className="relative mx-auto w-full max-w-[480px]">
        <div className="h-[calc(100svh-180px)] min-h-[520px] overflow-hidden rounded-[16px] bg-black md:h-[calc(100vh-170px)]">
          <Reel
            post={post}
            index={0}
            isActive
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            onReport={() => setReport(true)}
            onRemoved={() => router.replace("/social")}
          />
        </div>
        {!isMe && (
          <button
            type="button"
            onClick={() => setReport(true)}
            className="absolute left-4 top-4 z-30 grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65"
            aria-label="Report post"
            title="Report post"
          >
            <IconWarn size={20} />
          </button>
        )}
      </div>
      <ReportModal post={post} open={report} onClose={() => setReport(false)} />
    </FlowPage>
  );
}
