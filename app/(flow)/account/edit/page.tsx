"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, Toggle } from "@/components/ui/form";
import { IconInstagram, IconSnapchat, IconX, IconYoutube } from "@/components/ui/icons";
import { PlaceBlock, useCountries, type PlaceValue } from "@/components/ui/place-fields";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { MediaThumb, PhotoGuidelineTile } from "@/components/ui/uploader";
import { errorMessage, type Dto } from "@/lib/api";
import { useNest } from "@/lib/store";
import { focusFirstError } from "@/lib/focus-error";
import { placeErrors, type PlaceErrors } from "@/lib/place";
import { socialErrors, socialFieldErrors, type FormSocialKey, type SocialErrors } from "@/lib/socials";
import type { SocialLinks, User } from "@/lib/types";
import { displayNameError, displayNameSaveError, loadMe, profileFieldErrors, saveProfile, uploadAvatar } from "@/app/onboarding/_lib/profile";

type SocialKey = FormSocialKey;

const SOCIALS: { key: SocialKey; label: string; icon: React.ReactNode; bg: string }[] = [
  { key: "instagram", label: "Instagram", icon: <IconInstagram size={14} />, bg: "bg-gradient-to-tr from-[#f9ce34] via-[#ee2a7b] to-[#6228d7]" },
  { key: "x", label: "X", icon: <IconX size={13} />, bg: "bg-[#0d0d0d] border border-border" },
  { key: "youtube", label: "YouTube", icon: <IconYoutube size={15} />, bg: "bg-[#ff0000]" },
  { key: "snapchat", label: "Snapchat", icon: <IconSnapchat size={14} />, bg: "bg-[#fffc00]" },
];

export default function EditProfilePage() {
  const userId = useNest((s) => s.user?.id);
  const [me, setMeDto] = useState<Dto.MeDto | null | undefined>(undefined);

  // fresh profile (display name / socials) before editing
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    loadMe()
      .then((m) => !cancelled && setMeDto(m))
      .catch(() => !cancelled && setMeDto(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const user = useNest((s) => s.user);
  return (
    <FlowPage title="Back" backHref="/account" width="sm">
      {user && me !== undefined ? (
        <EditForm key={user.id} user={user} me={me} />
      ) : (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}
    </FlowPage>
  );
}

function EditForm({ user, me }: { user: User; me: Dto.MeDto | null }) {
  const router = useRouter();
  const toast = useToast();

  const [avatar, setAvatar] = useState<string | undefined>(user.avatar);
  const [name, setName] = useState(me?.displayName || `${user.firstName} ${user.lastName}`.trim());
  const [nameError, setNameError] = useState<string>();
  const [bio, setBio] = useState(user.bio ?? "");
  const [social, setSocial] = useState<SocialLinks>(user.social ?? {});
  const [enabled, setEnabled] = useState<Record<SocialKey, boolean>>({
    instagram: !!user.social?.instagram,
    x: !!user.social?.x,
    youtube: !!user.social?.youtube,
    snapchat: !!user.social?.snapchat,
  });
  const [linkErrors, setLinkErrors] = useState<SocialErrors>({});
  const [visibleRows, setVisibleRows] = useState(4);
  const countries = useCountries();
  const [place, setPlace] = useState<PlaceValue>(() => {
    const l = me?.location ?? user.location;
    return { country: l?.country ?? "", city: l?.city ?? "", zipcode: l?.zipcode ?? "", location: l?.address ? { ...l, address: l.address } : null };
  });
  const [placeErrs, setPlaceErrs] = useState<PlaceErrors & { location?: string }>({});
  const patchPlace = (p: Partial<PlaceValue>) => {
    setPlace((v) => ({ ...v, ...p }));
    setPlaceErrs((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[k as keyof typeof e];
      return next;
    });
  };
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickAvatar = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      const f = await uploadAvatar(list[0]);
      setAvatar(f.url);
      toast("Photo uploaded", "success");
    } catch (e) {
      toast(errorMessage(e, "Upload failed"), "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = async () => {
    const trimmed = name.trim();
    const links = Object.fromEntries(SOCIALS.map((s) => [s.key, { url: social[s.key] ?? "", on: enabled[s.key] }])) as Record<
      SocialKey,
      { url: string; on: boolean }
    >;
    // BUG-02: every field is checked in one pass; no request while any is invalid
    const linkErrs = socialErrors(links);
    setLinkErrors(linkErrs);
    const pErrs = placeErrors(countries, place);
    setPlaceErrs(pErrs);
    setNameError(trimmed ? undefined : "Display name is required");
    if (!trimmed || Object.keys(linkErrs).length || Object.keys(pErrs).length) return focusFirstError();
    setSaving(true);
    const err = await displayNameError(trimmed, me?.displayName);
    if (err) {
      setNameError(err);
      setSaving(false);
      return focusFirstError();
    }
    setNameError(undefined);
    try {
      await saveProfile(me, { displayName: trimmed, bio, avatar: avatar ?? "", socials: links, location: place.location, city: place.city, country: place.country, zipcode: place.zipcode });
      toast("Profile updated", "success");
      router.push("/account");
    } catch (e) {
      const ne = displayNameSaveError(e);
      const apiLinkErrs = socialFieldErrors(e);
      const fieldErrs = profileFieldErrors(e);
      if (ne) setNameError(ne);
      else if (Object.keys(apiLinkErrs).length || Object.keys(fieldErrs).length) {
        setLinkErrors(apiLinkErrs);
        setPlaceErrs({ country: fieldErrs.country, city: fieldErrs.city, zipcode: fieldErrs.zipcode, location: fieldErrs.address });
        if (fieldErrs.displayName) setNameError(fieldErrs.displayName);
        focusFirstError();
      } else toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DisplayTitle sub="Add your photo or Short Videos that recognize identity">Edit Profile</DisplayTitle>

      <div className="mt-6 flex items-center gap-3">
        {avatar ? (
          <MediaThumb src={avatar} size={120} onRemove={() => setAvatar(undefined)} />
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="grid h-[120px] w-[120px] shrink-0 place-items-center rounded-[18px] border border-dashed border-accent bg-[#111] text-sm text-muted hover:text-text"
          >
            {busy ? "Uploading…" : "+ Photo"}
          </button>
        )}
        <button type="button" onClick={() => fileRef.current?.click()} className="text-left" aria-label="Upload new photo">
          <PhotoGuidelineTile size={120} />
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickAvatar(e.target.files)} />
      </div>

      <div className="mt-6 flex flex-col gap-5">
        <Field label="Display Name" error={nameError}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter" invalid={!!nameError} />
        </Field>
        <Field label="Bio">
          <Textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Write A Bio" max={200} />
        </Field>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text">
              Add Social Media <span className="font-normal text-muted">(Optional)</span>
            </span>
            <button
              type="button"
              onClick={() => {
                if (visibleRows < SOCIALS.length) setVisibleRows(SOCIALS.length);
                else toast("All social networks are listed", "info");
              }}
              className="text-[13px] font-medium text-text hover:text-accent"
            >
              + Add
            </button>
          </div>
          {SOCIALS.slice(0, visibleRows).map((s) => (
            <div key={s.key} className="flex flex-col gap-1">
            <div className={`flex h-13 items-center gap-3 rounded-full bg-surface pl-4 pr-3 ${linkErrors[s.key] ? "ring-1 ring-danger" : ""}`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-white ${s.bg}`}>{s.icon}</span>
              <input
                value={social[s.key] ?? ""}
                onChange={(e) => {
                  setSocial((v) => ({ ...v, [s.key]: e.target.value }));
                  if (linkErrors[s.key]) setLinkErrors((le) => ({ ...le, [s.key]: undefined }));
                }}
                aria-invalid={!!linkErrors[s.key]}
                aria-describedby={linkErrors[s.key] ? `social-${s.key}-error` : undefined}
                onFocus={() => setEnabled((v) => ({ ...v, [s.key]: true }))}
                placeholder="Enter URL"
                className="h-full flex-1 bg-transparent text-[14px] text-text placeholder:text-muted"
                aria-label={`${s.label} URL`}
              />
              <Toggle checked={enabled[s.key]} onChange={(v) => setEnabled((e) => ({ ...e, [s.key]: v }))} label={`Show ${s.label}`} />
            </div>
            {linkErrors[s.key] && (
              <p id={`social-${s.key}-error`} role="alert" className="pl-4 text-xs text-danger">
                {linkErrors[s.key]}
              </p>
            )}
            </div>
          ))}
        </div>

        <PlaceBlock value={place} onChange={patchPlace} errors={placeErrs} countries={countries} idPrefix="edit-profile" />

        <Button variant="white" block className="mt-4" onClick={save} loading={saving} disabled={busy}>
          Save &amp; Continue
        </Button>
      </div>
    </>
  );
}
