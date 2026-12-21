"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadMyOrganizations, loadTaxonomy } from "@/lib/api/session";
import { useNest, type DraftEvent } from "@/lib/store";
import type { LocationValue } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { LocationInput } from "@/components/ui/location-input";
import { MediaThumb, UploadZone } from "@/components/ui/uploader";
import { useToast } from "@/components/ui/toast";
import { IconCalendar, IconCheckCircle, IconClock, IconGrid, IconImage } from "@/components/ui/icons";
import { useDraft, WIZARD } from "../_lib/use-draft";
import { isEditingLive, saveDraft, uploadEventMedia, wizardErrorMessage } from "../_lib/sync";

export default function CreateEventDetailsPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready } = useDraft();
  const isEdit = isEditingLive(draft);
  const [orgsReady, setOrgsReady] = useState(false);

  // Organizations come from GET /organizations/me; door managers can't create or edit events.
  useEffect(() => {
    let alive = true;
    void loadTaxonomy("event_category");
    loadMyOrganizations().then(() => {
      if (!alive) return;
      const mine = useNest.getState().myOrgs;
      if (!mine.length) {
        toast("Create an organization first to host events", "info");
        router.replace("/organizer/organization/new");
        return;
      }
      if (!mine.some((o) => o.role === "owner" || o.role === "event_manager")) {
        toast("Door managers can scan tickets and see the guest list only", "info");
        router.replace("/organizer/events");
        return;
      }
      setOrgsReady(true);
    });
    return () => {
      alive = false;
    };
  }, [router, toast]);

  return (
    <FlowPage title="Back" backHref={isEdit ? `/organizer/events/${draft?.id}` : "/organizer/events"} width="xl">
      {ready && draft && orgsReady ? <DetailsForm draft={draft} patch={patch} /> : <Spinner />}
    </FlowPage>
  );
}

function DetailsForm({ draft, patch }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void }) {
  const router = useRouter();
  const toast = useToast();
  const allOrgs = useNest((s) => s.organizations);
  const myOrgs = useNest((s) => s.myOrgs);
  const categories = useNest((s) => s.taxonomy.event_category);
  // Owner / Event Manager organizations only (Door Managers can't create events)
  const organizations = useMemo(
    () =>
      myOrgs
        .filter((o) => o.role === "owner" || o.role === "event_manager")
        .map((o) => allOrgs.find((x) => x.id === o.id) ?? { id: o.id, name: "Organization", logo: undefined, rating: undefined, ratingCount: undefined }),
    [myOrgs, allOrgs],
  );
  const flyerInput = useRef<HTMLInputElement>(null);
  const [flyerBusy, setFlyerBusy] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const [gallery, setGallery] = useState<string[]>(draft.gallery ?? []);
  const [title, setTitle] = useState(draft.title ?? "");
  const [organizationId, setOrganizationId] = useState(draft.organizationId ?? organizations[0]?.id ?? "");
  const [category, setCategory] = useState(draft.category ?? "");
  const categoryLabel = categories?.find((c) => c.key === category)?.label ?? category;
  const [tagline, setTagline] = useState(draft.tagline ?? "");
  const [startDate, setStartDate] = useState(draft.startDate ?? "");
  const [endDate, setEndDate] = useState(draft.endDate ?? "");
  const [startTime, setStartTime] = useState(draft.startTime ?? "22:00");
  const [endTime, setEndTime] = useState(draft.endTime ?? "04:00");
  const [venue, setVenue] = useState(draft.venue ?? "");
  const [location, setLocation] = useState<LocationValue | null>(draft.location?.address ? draft.location : null);
  const [country, setCountry] = useState(draft.location?.country ?? "");
  const [city, setCity] = useState(draft.location?.city ?? "");
  const [zipcode, setZipcode] = useState(draft.location?.zipcode ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onLocation = (v: LocationValue | null) => {
    setLocation(v);
    if (v) {
      if (v.country) setCountry(v.country);
      if (v.city) setCity(v.city);
      if (v.zipcode) setZipcode(v.zipcode);
    }
  };

  const uploadFlyer = async (files: FileList | null) => {
    if (!files?.length) return;
    setFlyerBusy(true);
    try {
      const url = await uploadEventMedia(files[0], "event_flyer");
      patch({ flyer: url, cover: url });
      toast("Flyer uploaded", "success");
    } catch (e) {
      toast(wizardErrorMessage(e), "error");
    } finally {
      setFlyerBusy(false);
      if (flyerInput.current) flyerInput.current.value = "";
    }
  };

  const collect = (): Partial<DraftEvent> => {
    const org = organizations.find((o) => o.id === organizationId);
    return {
      title: title.trim(),
      organizationId,
      organizerName: org?.name,
      organizerLogo: org?.logo,
      organizerRating: org?.rating,
      organizerRatingCount: org?.ratingCount,
      category,
      subtitle: category ? `${categoryLabel} Event` : draft.subtitle,
      tagline: tagline.trim(),
      startDate,
      endDate: endDate || startDate,
      startTime,
      endTime,
      venue: venue.trim(),
      gallery,
      cover: draft.cover ?? gallery[0],
      location: {
        address: location?.address ?? [venue, city, country].filter(Boolean).join(", "),
        lat: location?.lat,
        lng: location?.lng,
        country,
        city,
        zipcode,
      },
    };
  };

  const next = async () => {
    if (saving || galleryBusy) return;
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Event name is required";
    else if (title.trim().length < 3) errs.title = "Use at least 3 characters";
    if (!organizationId) errs.organizationId = "Pick the organization hosting this event";
    if (!startDate) errs.startDate = "Start date is required";
    if (endDate && startDate && endDate < startDate) errs.endDate = "End date must be after the start date";
    setErrors(errs);
    if (Object.keys(errs).length) return toast("Please fix the highlighted fields", "error");
    patch({ ...collect(), step: 2 });
    // first save creates the server draft (resumable); later saves PATCH it
    setSaving(true);
    try {
      await saveDraft();
    } catch (e) {
      setSaving(false);
      return toast(wizardErrorMessage(e), "error");
    }
    setSaving(false);
    router.push(WIZARD.eventDetails);
  };

  const addGallery = async (files: { url: string; name: string; type: string }[]) => {
    setGalleryBusy(true);
    try {
      const urls = await Promise.all(files.map((f) => uploadEventMedia(f, "event_gallery")));
      setGallery((g) => [...g, ...urls]);
    } catch (e) {
      toast(wizardErrorMessage(e), "error");
    } finally {
      setGalleryBusy(false);
    }
  };

  const goAi = () => {
    patch(collect());
    router.push(WIZARD.aiFlyer);
  };

  const isEdit = isEditingLive(draft);
  const flyerCard = (
    <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 p-4">
          <h3 className="text-sm font-semibold text-text">Event Media & Flyer</h3>
          <input ref={flyerInput} type="file" accept="image/*" className="hidden" onChange={(e) => uploadFlyer(e.target.files)} />
          <button
            type="button"
            onClick={() => flyerInput.current?.click()}
            className="flex h-12 items-center gap-2.5 rounded-full bg-accent-gradient px-4 text-left text-xs font-semibold text-white transition hover:brightness-110"
          >
            {flyerBusy ? <Spinner className="h-4 w-4 border-white" /> : <IconImage size={18} />}
            <span className="flex-1">{draft.flyer ? "Flyer uploaded · replace" : "Upload flyer"}</span>
            {draft.flyer && <IconCheckCircle size={20} className="text-success" />}
          </button>
          <button
            type="button"
            onClick={goAi}
            className={cn("flex h-12 items-center gap-2.5 rounded-full bg-surface px-4 text-left text-xs font-semibold text-text transition hover:bg-surface-3")}
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-surface-3">
              <IconGrid size={14} />
            </span>
            Use AI assistant
          </button>
          {draft.flyer && (
            <MediaThumb src={draft.flyer} size={120} className="mt-1 self-center" onRemove={() => patch({ flyer: undefined, cover: gallery[0] })} />
          )}
    </div>
  );
  const media = (
    <>
        <UploadZone
          multiple
          accept="image/*,video/*"
          title="Upload Event Photo"
          subtitle=""
          buttonLabel="Upload"
          purpose="event_gallery"
          onUploaded={(files) => void addGallery(files)}
        />
        {galleryBusy && <Spinner className="h-5 w-5" />}
        {gallery.length > 0 && (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {gallery.map((src) => (
              <MediaThumb key={src} src={src} size={120} onRemove={() => setGallery((g) => g.filter((x) => x !== src))} />
            ))}
          </div>
        )}

    </>
  );
  const fields = (
    <>
        <Field label="Event Name" error={errors.title}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Midnight Garden" invalid={!!errors.title} />
        </Field>

        <Field label="Organization" error={errors.organizationId}>
          <Select
            value={organizationId}
            onChange={(e) => setOrganizationId(e.target.value)}
            placeholder="Select organization"
            options={organizations.map((o) => ({ value: o.id, label: o.name }))}
          />
        </Field>

        <Field label="Category">
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Select category"
            options={(categories ?? []).map((c) => ({ value: c.key, label: c.label }))}
          />
        </Field>

        <Field label="Short Tagline">
          <Textarea value={tagline} onChange={(e) => setTagline(e.target.value)} max={100} placeholder="Brand Bio And Purpose" />
        </Field>

        <h3 className="text-[20px] font-semibold text-text">Date, Time & Location</h3>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Start Date" error={errors.startDate}>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="[color-scheme:dark]" right={<IconCalendar size={18} />} invalid={!!errors.startDate} />
          </Field>
          <Field label="End Date" error={errors.endDate}>
            <Input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="[color-scheme:dark]" right={<IconCalendar size={18} />} invalid={!!errors.endDate} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start Time">
            <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="[color-scheme:dark]" right={<IconClock size={18} />} />
          </Field>
          <Field label="End Time">
            <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="[color-scheme:dark]" right={<IconClock size={18} />} />
          </Field>
        </div>

        <Field label="Venue Name">
          <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Garden Hall" />
        </Field>

        <Field label="Location">
          <LocationInput value={location} onChange={onLocation} placeholder="Enter Location" />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Country">
            <Input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country" />
          </Field>
          <Field label="City">
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" />
          </Field>
        </div>

        <Field label="Zipcode">
          <Input value={zipcode} onChange={(e) => setZipcode(e.target.value)} placeholder="Enter" />
        </Field>

    </>
  );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void next();
  };

  // Figma "Edit Event": one page, two columns — media + Save & Continue on the left, fields on the right.
  if (isEdit) {
    return (
      <form className="flex flex-col gap-8" onSubmit={submit}>
        <DisplayTitle sub="Update the event identity, date and location">Edit Event</DisplayTitle>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:gap-14">
          <div className="flex flex-col gap-6 lg:sticky lg:top-12">
            {media}
            {flyerCard}
            <Button type="submit" variant="white" block className="hidden lg:inline-flex" loading={saving}>
              Save &amp; Continue
            </Button>
          </div>
          <div className="flex max-w-[620px] flex-col gap-6">
            {fields}
            <Button type="submit" variant="white" block className="mt-2 lg:hidden" loading={saving}>
              Save &amp; Continue
            </Button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
      <form className="flex w-full max-w-[520px] flex-col gap-6" onSubmit={submit}>
        <DisplayTitle sub="Event identity and organizer">Create Event</DisplayTitle>
        {media}
        {fields}
        <Button type="submit" variant="white" block className="mt-2" loading={saving}>
          Next
        </Button>
      </form>

      <aside className="w-full max-w-[300px] shrink-0 lg:sticky lg:top-12 lg:mt-24">{flyerCard}</aside>
    </div>
  );
}
