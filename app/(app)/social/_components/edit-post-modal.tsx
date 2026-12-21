"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import type { Post } from "@/lib/types";
import { ingestPosts, parseHashtags } from "./social-api";

/** Edit my post: caption, location and visibility (PATCH /posts/:id). */
export function EditPostModal({ post, open, onClose }: { post: Post; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [caption, setCaption] = useState(post.caption);
  const [location, setLocation] = useState(post.location ?? "");
  const [isPublic, setIsPublic] = useState(post.isPublic !== false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const updated = await api.social.updatePost(post.id, {
        caption: caption.trim(),
        location: location.trim(),
        visibility: isPublic ? "public" : "followers",
        hashtags: parseHashtags(caption),
      });
      ingestPosts([updated]);
      toast("Post updated", "success");
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit Post" className="max-w-[460px] bg-[#141414] p-5">
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value.slice(0, 2200))}
        placeholder="Write a caption…"
        className="min-h-[120px] w-full resize-none rounded-[20px] border border-border bg-[#0d0d0d] px-4 py-3 text-[13px] text-text placeholder:text-dim focus:border-border-soft"
      />
      <input
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        placeholder="Add Location"
        className="mt-3 h-12 w-full rounded-full border border-border bg-[#0d0d0d] px-4 text-[13px] text-text placeholder:text-dim focus:border-border-soft"
      />
      <div className="mt-3 flex h-12 items-center gap-3 rounded-full bg-surface pl-4 pr-4">
        <span className="flex-1 text-[14px] text-text">{isPublic ? "Public" : "Private"}</span>
        <Toggle checked={isPublic} onChange={setIsPublic} label="Public" />
      </div>
      <Button variant="white" block className="mt-4" onClick={save} loading={busy}>
        Save
      </Button>
    </Modal>
  );
}
