"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Toggle } from "@/components/ui/form";
import { IconClose, IconEdit, IconPlus, IconUser } from "@/components/ui/icons";
import { LocationInput } from "@/components/ui/location-input";
import { Avatar, DisplayTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { MediaThumb, UploadZone, type UploadedFile } from "@/components/ui/uploader";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { LocationValue } from "@/lib/types";
import { uploadFilesTo } from "@/lib/utils";
import { eligibleEventId, verifiedPostFields } from "@/lib/verified-post";
import { ingestPosts, parseHashtags } from "@/app/(app)/social/_components/social-api";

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

  // BUG-03: a verified event post starts by picking the event; the media screen comes after.
  const [step, setStep] = useState<"event" | "media" | "details">(verified ? "event" : "media");
  // the URL can switch between a verified and a normal post while this page stays mounted
  const view = !verified && step === "event" ? "media" : step;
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

  // BUG-03: events the user may post about (GET /posts/verified-events: ticket / RSVP, inside the post window).
  const [eligible, setEligible] = useState<Dto.VerifiedPostEventDto[] | null>(null);
  const [eligibleError, setEligibleError] = useState(false);
  useEffect(() => {
    if (!verified || !user) return;
    let cancelled = false;
    api.social
      .verifiedEvents()
      .then((list) => !cancelled && setEligible(list))
      .catch(() => {
        if (cancelled) return;
        setEligible([]);
        setEligibleError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [verified, user]);

  // only an event from the eligible list can be attached
  const chosenId = verified ? eligibleEventId(eligible, eventId) : "";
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
    const kind = verifiedPostFields(verified, chosenId);
    if (!kind) {
      setStep("event");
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
        ...kind,
      });
      ingestPosts([created]);
      // Figma "Post successfully!"
      router.push(`/social/posted?id=${created.id}`);
    } catch (e) {
      setPosting(false);
      if (isApiError(e, "TICKET_REQUIRED") || isApiError(e, "POST_WINDOW_CLOSED") || isApiError(e, "EVENT_REQUIRED")) {
        // the list may be stale (ticket refunded, window closed): reload it and go back to the picker
        setEventId("");
        setEligible(null);
        api.social.verifiedEvents().then(setEligible, () => setEligible([]));
        setStep("event");
        toast(
          isApiError(e, "POST_WINDOW_CLOSED")
            ? "Posts about this event are closed. Pick another event."
            : "You need a ticket or RSVP for this event to post about it.",
          "error",
        );
        return;
      }
      toast(errorMessage(e), "error");
    }
  };

  if (verified && view === "event") {
    return (
      <FlowPage title="Back" backHref="/social" width="lg">
        <DisplayTitle sub="Pick the event you went to. Only events you hold a ticket or RSVP for are listed.">Verified Event Post</DisplayTitle>
        <div className="mt-8">
          {eligible === null ? (
            <div className="grid place-items-center py-16">
              <Spinner />
            </div>
          ) : eligible.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-[24px] bg-surface-2 px-6 py-12 text-center">
              <p className="text-[17px] font-semibold text-text">{eligibleError ? "We couldn't load your events" : "No events to post about yet"}</p>
              <p className="max-w-[420px] text-sm text-muted">
                {eligibleError
                  ? "Check your connection and try again."
                  : "A verified event post needs a ticket or RSVP for the event. Get one, then come back after the event starts."}
              </p>
              <div className="flex gap-3">
                <Button href="/search" variant="white">
                  Find events
                </Button>
                <Button href="/social/create-post" variant="ghost">
                  Create a normal post
                </Button>
              </div>
            </div>
          ) : (
            <ul className="flex flex-col gap-3" role="radiogroup" aria-label="Event">
              {eligible.map((ev) => {
                const on = ev.eventId === chosenId;
                return (
                  <li key={ev.eventId}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setEventId(ev.eventId)}
                      className={`flex w-full items-center gap-4 rounded-[20px] p-3 text-left transition ${on ? "bg-accent/15 ring-2 ring-accent" : "bg-surface hover:bg-surface-3"}`}
                    >
                      <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] bg-surface-3">
                        {ev.cover && <Image src={ev.cover} alt="" fill sizes="64px" className="object-cover" unoptimized />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[15px] font-semibold text-text">{ev.title}</span>
                        {ev.startAt && (
                          <span className="text-xs text-muted">
                            {new Date(ev.startAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        )}
                        <span className="text-[11px] text-dim">
                          Post until {new Date(ev.postableUntil).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {!!eligible?.length && (
          <Button variant="white" block size="lg" className="mt-10" disabled={!chosenId} onClick={() => setStep("media")}>
            Continue
          </Button>
        )}
      </FlowPage>
    );
  }

  if (view === "media") {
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
        <Button variant="white" block size="lg" className="mt-10" disabled={media.length === 0} onClick={() => setStep("details")}>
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
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-text">Event</p>
            <button type="button" onClick={() => setStep("event")} className="text-[13px] text-text hover:text-accent">
              Change
            </button>
          </div>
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
