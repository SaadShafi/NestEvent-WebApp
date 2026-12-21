"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Select, Toggle } from "@/components/ui/form";
import { IconClose, IconEdit, IconPlus, IconUser } from "@/components/ui/icons";
import { LocationInput } from "@/components/ui/location-input";
import { Avatar, DisplayTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { MediaThumb, UploadZone, type UploadedFile } from "@/components/ui/uploader";
import { api, errorMessage, type Dto } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { LocationValue } from "@/lib/types";
import { uploadFilesTo } from "@/lib/utils";
import { ingestPosts, parseHashtags } from "@/app/(app)/social/_components/social-api";

type TicketEvent = { id: string; title: string; startAt?: string };
type Tagged = { id: string; name: string; avatar?: string };
const userName = (u: Dto.PublicUserDto) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user";

export default function CreatePostPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-dim">Loading…</div>}>
      <CreatePost />
    </Suspense>
  );
}

function CreatePost() {
  const router = useRouter();
  const params = useSearchParams();
  const verified = params.get("verified") === "1";
  const toast = useToast();
  const user = useNest((s) => s.user);
  const events = useNest((s) => s.events);

  const [step, setStep] = useState<1 | 2>(1);
  const [media, setMedia] = useState<UploadedFile[]>([]);
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [eventId, setEventId] = useState("");
  const [busy, setBusy] = useState(false);
  const [posting, setPosting] = useState(false);
  const [tagged, setTagged] = useState<Tagged[]>([]);
  const [tagQuery, setTagQuery] = useState("");
  const [tagResults, setTagResults] = useState<{ q: string; list: Tagged[] }>({ q: "", list: [] });
  const moreRef = useRef<HTMLInputElement>(null);

  // Verified event post: events the user holds a ticket / RSVP for (GET /tickets/me).
  const [ticketEvents, setTicketEvents] = useState<TicketEvent[] | null>(null);
  useEffect(() => {
    if (!verified) return;
    let cancelled = false;
    api.tickets
      .mine({ scope: "all", limit: 100 })
      .then((res) => {
        if (cancelled) return;
        const seen = new Map<string, TicketEvent>();
        for (const t of res.data) {
          if (["refunded", "cancelled", "void"].includes(t.status) || seen.has(t.eventId)) continue;
          seen.set(t.eventId, { id: t.eventId, title: t.event?.title ?? "Event", startAt: t.event?.startAt });
        }
        setTicketEvents([...seen.values()].sort((a, b) => (b.startAt ?? "").localeCompare(a.startAt ?? "")));
      })
      .catch((e) => {
        if (cancelled) return;
        setTicketEvents([]);
        toast(errorMessage(e), "error");
      });
    return () => {
      cancelled = true;
    };
  }, [verified, toast]);

  const chosenId = eventId || (verified ? ticketEvents?.[0]?.id ?? "" : "");
  const chosenEvent = useMemo(() => events.find((e) => e.id === chosenId), [events, chosenId]);
  useEffect(() => {
    if (!chosenId || chosenEvent) return;
    api.events
      .get(chosenId)
      .then((ev) => useNest.getState().upsertEvents([eventFromApi(ev)]))
      .catch(() => {});
  }, [chosenId, chosenEvent]);

  // Tag people: GET /users/search?q=
  useEffect(() => {
    const q = tagQuery.trim();
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(() => {
      api.users
        .search({ q, limit: 6 })
        .then((res) => !cancelled && setTagResults({ q, list: res.data.filter((u) => u.id !== user?.id).map((u) => ({ id: u.id, name: userName(u), avatar: u.avatar })) }))
        .catch(() => !cancelled && setTagResults({ q, list: [] }));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [tagQuery, user?.id]);
  const suggestions = tagQuery.trim() && tagResults.q === tagQuery.trim() ? tagResults.list.filter((u) => !tagged.some((x) => x.id === u.id)) : [];

  const addMore = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      const up = await uploadFilesTo(list, "post");
      setMedia((m) => [...m, ...up]);
      toast(`${up.length} file${up.length > 1 ? "s" : ""} added`, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "error");
    } finally {
      setBusy(false);
      if (moreRef.current) moreRef.current.value = "";
    }
  };

  const confirm = async () => {
    if (!user || posting) return;
    if (!media.length) {
      toast("Add at least one photo or video", "error");
      return;
    }
    if (verified && !chosenId) {
      toast("Select an event you have a ticket for", "error");
      return;
    }
    const text = caption.trim();
    setPosting(true);
    try {
      // POST /posts — verified event posts need a ticket / RSVP (TICKET_REQUIRED, POST_WINDOW_CLOSED).
      const created = await api.social.createPost({
        media: media.map((m) => ({ url: m.url, type: m.type.startsWith("video") ? "video" : "image" })),
        caption: text || undefined,
        location: location?.address || undefined,
        hashtags: parseHashtags(text),
        taggedUserIds: tagged.length ? tagged.map((t) => t.id) : undefined,
        visibility: isPublic ? "public" : "followers",
        eventId: verified ? chosenId : undefined,
      });
      ingestPosts([created]);
      // Figma "Post successfully!"
      router.push(`/social/posted?id=${created.id}`);
    } catch (e) {
      toast(errorMessage(e), "error");
      setPosting(false);
    }
  };

  if (step === 1) {
    return (
      <FlowPage title="Back" backHref="/social" width="lg">
        <DisplayTitle sub="reader will be distracted by the readable content">Create Post</DisplayTitle>
        <div className="mt-8">
          <UploadZone
            variant="large"
            title="Add Media"
            subtitle="Photos & Videos"
            multiple
            accept="image/*,video/*"
            purpose="post"
            onUploaded={(files) => setMedia((m) => [...m, ...files])}
          />
        </div>
        {media.length > 0 && (
          <div className="mt-5 flex gap-3 overflow-x-auto pb-2">
            {media.map((m, i) => (
              <MediaThumb key={m.url + i} src={m.url} type={m.type} size={110} onRemove={() => setMedia((list) => list.filter((_, j) => j !== i))} />
            ))}
          </div>
        )}
        <Button variant="white" block size="lg" className="mt-10" disabled={media.length === 0} onClick={() => setStep(2)}>
          Continue
        </Button>
      </FlowPage>
    );
  }

  return (
    <FlowPage title="Back" backHref="/social" width="lg">
      <div className="flex flex-col">
        <div className="flex items-center gap-3 border-b border-border py-4">
          <IconEdit size={22} className="shrink-0 text-accent" />
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a caption…"
            className="h-8 flex-1 bg-transparent text-[15px] text-text placeholder:text-muted"
            maxLength={500}
          />
        </div>
        <div className="border-b border-border py-2">
          <LocationInput value={location} onChange={setLocation} placeholder="Add Location" icon="search" className="[&>div]:bg-transparent [&>div]:pl-1" />
        </div>
        <div className="relative border-b border-border py-4">
          <div className="flex flex-wrap items-center gap-3">
            <IconUser size={22} className="shrink-0 text-accent" />
            {tagged.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-2 rounded-full bg-surface py-1 pl-1 pr-2 text-xs text-text">
                <Avatar src={t.avatar} alt={t.name} size={20} />
                {t.name}
                <button type="button" onClick={() => setTagged((l) => l.filter((x) => x.id !== t.id))} className="text-dim hover:text-text" aria-label={`Untag ${t.name}`}>
                  <IconClose size={10} />
                </button>
              </span>
            ))}
            <input
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
              placeholder="Tag People"
              className="h-8 min-w-[120px] flex-1 bg-transparent text-[15px] text-text placeholder:text-muted"
            />
          </div>
          {suggestions.length > 0 && (
            <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-[14px] border border-border bg-[#141414] p-1 shadow-2xl">
              {suggestions.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setTagged((l) => [...l, u]);
                    setTagQuery("");
                  }}
                  className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm text-text hover:bg-surface"
                >
                  <Avatar src={u.avatar} alt={u.name} size={28} />
                  {u.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex h-13 items-center gap-3 rounded-full bg-surface pl-1.5 pr-4">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <IconUser size={20} />
        </span>
        <span className="flex-1 text-[15px] text-text">{isPublic ? "Public" : "Private"}</span>
        <Toggle checked={isPublic} onChange={setIsPublic} label="Public" />
      </div>

      {verified && (
        <div className="mt-6 flex flex-col gap-3">
          <p className="text-sm font-medium text-text">Attach event</p>
          {ticketEvents === null ? (
            <Spinner />
          ) : ticketEvents.length === 0 ? (
            <p className="text-sm text-muted">Get a ticket or RSVP to an event to share a verified event post.</p>
          ) : (
            <Select
              value={chosenId}
              onChange={(e) => setEventId(e.target.value)}
              placeholder="Select an event"
              options={ticketEvents.map((e) => ({ value: e.id, label: e.title }))}
            />
          )}
          {chosenEvent && (
            <div className="mt-2">
              <EventCard event={chosenEvent} />
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex gap-4 overflow-x-auto pb-2">
        {media.map((m, i) => (
          <div key={m.url + i} className="relative h-[160px] w-[120px] shrink-0 overflow-hidden rounded-[18px] bg-surface">
            {m.type.startsWith("video") ? (
              <video src={m.url} className="h-full w-full object-cover" muted />
            ) : (
              <Image src={m.url} alt="" fill sizes="120px" className="object-cover" unoptimized />
            )}
            <button
              type="button"
              onClick={() => setMedia((list) => list.filter((_, j) => j !== i))}
              className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white"
              aria-label="Remove"
            >
              <IconClose size={12} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => moreRef.current?.click()}
          disabled={busy}
          className="grid h-[160px] w-[60px] shrink-0 place-items-center text-text transition hover:text-accent disabled:opacity-50"
          aria-label="Add more media"
        >
          <span className="grid h-8 w-8 place-items-center rounded-[8px] border-2 border-current">
            <IconPlus size={16} />
          </span>
        </button>
        <input ref={moreRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => addMore(e.target.files)} />
      </div>

      <Button variant="white" block size="lg" className="mt-8" onClick={confirm} loading={busy || posting}>
        Confirm &amp; Upload
      </Button>
    </FlowPage>
  );
}
