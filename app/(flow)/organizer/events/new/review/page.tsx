"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { fromCents } from "@/lib/api/client";
import { money } from "@/lib/data";
import { getCurrentPosition, reverseGeocode, suggestionToLocation } from "@/lib/geo";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { FlowPage } from "@/components/shell/flow-layout";
import { Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconEdit, IconTrash } from "@/components/ui/icons";
import { EventHero, EventOverview, HeroPill } from "../../../_components/event-overview";
import { EventThemePanel } from "../../../_components/event-theme-panel";
import { useDraft, WIZARD, wizardNav, writeTicketStash } from "../_lib/use-draft";
import { ChoicePills, InfoNote } from "../_lib/wizard-ui";
import { isEditingLive, savedId, saveDraft, wizardErrorMessage } from "../_lib/sync";

const FALLBACK_COVER = "/images/posters/party.jpg";

export default function ReviewEventPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready, setDraft } = useDraft();
  const organizations = useNest((s) => s.organizations);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Dto.FeePreviewDto | null>(null);
  // the saved event (theme + flyer as stored on the server) for the Event Theme panel
  const [saved, setSaved] = useState<Dto.EventDto | null>(null);
  const [busy, setBusy] = useState<"draft" | "publish" | "delete" | "payer" | null>(null);

  // Review = everything the wizard collected is saved on the server, then GET /events/:id/fee-preview
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    saveDraft()
      .then(async (ev) => {
        if (!alive) return;
        setSyncError(null);
        setSaved(ev);
        if (ev.attendance === "ticketed" && ev.ticketTypes.length) {
          const p = await api.events.feePreview(ev.id).catch(() => null);
          if (alive) setPreview(p);
        }
      })
      .catch((e) => alive && setSyncError(wizardErrorMessage(e)))
      .finally(() => alive && setSyncing(false));
    return () => {
      alive = false;
    };
  }, [ready]);

  if (!ready || !draft) {
    return (
      <FlowPage title="Back" backHref={wizardNav(WIZARD.review, draft).back} width="xl">
        <p className="text-dim">Loading…</p>
      </FlowPage>
    );
  }

  const org = organizations.find((o) => o.id === draft.organizationId) ?? organizations[0];
  const cover = draft.cover ?? draft.flyer ?? draft.gallery?.[0] ?? FALLBACK_COVER;
  const overview = {
    ...draft,
    cover,
    organizerName: draft.organizerName ?? org?.name,
    organizerLogo: draft.organizerLogo ?? org?.logo,
    organizerRating: draft.organizerRating ?? org?.rating,
    organizerRatingCount: draft.organizerRatingCount ?? org?.ratingCount,
  };

  const live = isEditingLive(draft);

  const save = async () => {
    setBusy("draft");
    try {
      const ev = await saveDraft();
      setDraft(null);
      toast(live ? "Changes saved" : "Draft saved", "success");
      router.push(live ? `/organizer/events/${ev.id}` : "/organizer/events");
    } catch (e) {
      toast(wizardErrorMessage(e), "error");
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!draft.title?.trim()) {
      toast("Add an event name before publishing", "error");
      router.push(WIZARD.details);
      return;
    }
    if (live) return save();
    setBusy("publish");
    try {
      await saveDraft();
      patch({ step: 8 });
      router.push(WIZARD.boost);
    } catch (e) {
      toast(wizardErrorMessage(e), "error");
      setBusy(null);
    }
  };

  /** Organizer chooses who pays the platform + processing fees (only when the platform allows it). */
  const setPayer = async (payer: "buyer" | "organizer") => {
    const id = savedId(draft);
    if (!id || payer === (draft.feePayer ?? preview?.current)) return;
    setBusy("payer");
    try {
      const ev = await api.events.update(id, { feePayer: payer, version: draft.version });
      patch({ feePayer: payer, version: ev.version });
      setPreview(await api.events.feePreview(id));
    } catch (e) {
      toast(wizardErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const discard = async () => {
    const id = savedId(draft);
    // a server draft is deleted; edits to a live event are only dropped locally
    if (id && !live) {
      setBusy("delete");
      try {
        await api.events.remove(id);
      } catch (e) {
        setBusy(null);
        const blocked = isApiError(e, "EVENT_NOT_DELETABLE") || isApiError(e, "EVENT_HAS_ORDERS");
        return toast(blocked ? "This event already has orders. Cancel it from the event page instead." : errorMessage(e), "error");
      }
      useNest.setState((s) => ({ events: s.events.filter((x) => x.id !== id) }));
    }
    setDraft(null);
    writeTicketStash(null);
    toast(live ? "Changes discarded" : "Draft discarded", "info");
    router.push(live && id ? `/organizer/events/${id}` : "/organizer/events");
  };

  const payer = draft.feePayer ?? preview?.current ?? "buyer";
  const option = preview?.options.find((o) => o.payer === payer);
  const feePanel = syncing ? (
    <div className="flex items-center gap-3 text-sm text-dim">
      <Spinner className="h-5 w-5" /> Saving your event…
    </div>
  ) : syncError ? (
    <InfoNote tone="warn">{syncError}</InfoNote>
  ) : preview && option ? (
    <div className="flex flex-col gap-4 rounded-[24px] bg-surface-2 px-5 py-5">
      <h3 className="text-[19px] font-semibold text-text">Fees &amp; Earnings</h3>
      {preview.selectable && (
        <ChoicePills
          value={payer}
          onChange={(v) => void setPayer(v)}
          options={[
            { value: "buyer", label: "Buyer Pays Fees" },
            { value: "organizer", label: "I Pay Fees" },
          ]}
        />
      )}
      <div className="flex flex-col gap-3">
        {option.tickets.map((t) => (
          <div key={t.ticketTypeId} className="flex flex-col gap-0.5">
            <span className="text-[15px] font-medium text-text">{t.name}</span>
            {t.valid ? (
              <span className="text-sm text-muted">
                Buyer pays {money(fromCents(t.buyerTotal))} · You earn {money(fromCents(t.organizerNet))}
              </span>
            ) : (
              <span className="text-sm text-danger">{t.error || "Fees are higher than this ticket's price"}</span>
            )}
          </div>
        ))}
      </div>
      {preview.summary && <p className="text-xs text-dim">{preview.summary}</p>}
      {busy === "payer" && <Spinner className="h-5 w-5" />}
    </div>
  ) : null;

  return (
    <FlowPage title="Back" backHref={wizardNav(WIZARD.review, draft).back} width="xl">
      <div className="flex flex-col gap-10">
        <EventHero
          cover={cover}
          poster={draft.flyer ?? cover}
          actions={
            <>
              <HeroPill onClick={() => router.push(WIZARD.details)} icon={<IconEdit size={13} />}>
                Edit
              </HeroPill>
              <HeroPill onClick={() => setConfirmDelete(true)} tone="danger" icon={<IconTrash size={13} />}>
                Delete
              </HeroPill>
            </>
          }
          cta={
            <Button variant="white" className="min-w-[160px] opacity-90" onClick={() => toast("Available after publishing", "info")}>
              Attendees
            </Button>
          }
        />

        <EventOverview
          event={overview}
          detailsLabel="Description"
          rightExtra={
            feePanel || saved ? (
              <div className="flex flex-col gap-4">
                {feePanel}
                {/* auto colours from the flyer (POST /events/:id/theme/extract) or picked by hand (PATCH /events/:id/theme) */}
                {!syncing && saved && <EventThemePanel eventId={saved.id} initial={saved.theme} hasImage={!!(saved.flyer || saved.cover)} />}
              </div>
            ) : null
          }
          onEditTicket={(t) => {
            writeTicketStash(null);
            router.push(`${WIZARD.ticketsAdd}?edit=${t.id}`);
          }}
          onLocationChange={(v) =>
            patch({
              location: v
                ? { ...v, country: v.country ?? draft.location?.country, city: v.city ?? draft.location?.city, zipcode: v.zipcode ?? draft.location?.zipcode }
                : { address: "", country: draft.location?.country, city: draft.location?.city, zipcode: draft.location?.zipcode },
            })
          }
          onPickOnMap={async (pos) => {
            // drop the pin immediately, then fill in the address for that spot
            patch({ location: { ...draft.location, address: draft.location?.address || `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`, ...pos } });
            const place = await reverseGeocode(pos.lat, pos.lng).catch(() => null);
            if (place) patch({ location: { ...suggestionToLocation(place), ...pos } });
          }}
          onUseMyLocation={async () => {
            try {
              const pos = await getCurrentPosition();
              const place = await reverseGeocode(pos.lat, pos.lng).catch(() => null);
              patch({ location: place ? { ...suggestionToLocation(place), ...pos } : { address: `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`, ...pos } });
              toast("Location detected", "success");
            } catch (e) {
              toast(e instanceof Error ? e.message : "Could not get your location", "error");
            }
          }}
          footer={
            <>
              {!live && (
                <Button variant="white" size="md" onClick={() => void save()} className="min-w-[200px]" loading={busy === "draft"} disabled={!!busy && busy !== "draft"}>
                  Save draft
                </Button>
              )}
              <Button
                variant="primary"
                size="md"
                className="min-w-[200px]"
                loading={busy === "publish" || (live && busy === "draft")}
                disabled={syncing || (!!busy && busy !== "publish")}
                onClick={() => void publish()}
              >
                {live ? "Save changes" : "Publish event"}
              </Button>
            </>
          }
        />
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Discard this event?">
        <p className="text-sm text-muted">Everything you have entered in this wizard will be removed.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
            Keep editing
          </Button>
          <Button variant="danger" icon={<IconTrash size={16} />} loading={busy === "delete"} onClick={() => void discard()}>
            Discard
          </Button>
        </div>
      </Modal>
    </FlowPage>
  );
}
