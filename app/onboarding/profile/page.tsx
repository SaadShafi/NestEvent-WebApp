"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, Toggle } from "@/components/ui/form";
import { IconInstagram, IconPlus, IconSnapchat, IconX, IconYoutube } from "@/components/ui/icons";
import { PlaceBlock, useCountries, type PlaceValue } from "@/components/ui/place-fields";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { MediaThumb, PhotoGuidelineTile } from "@/components/ui/uploader";
import { errorMessage, type Dto } from "@/lib/api";
import { useNest } from "@/lib/store";
import { focusFirstError } from "@/lib/focus-error";
import { placeErrors } from "@/lib/place";
import { socialErrors, socialFieldErrors, type FormSocialKey, type SocialErrors } from "@/lib/socials";
import type { SocialLinks } from "@/lib/types";
import { displayNameError, displayNameSaveError, loadMe, profileFieldErrors, saveProfile, uploadAvatar } from "../_lib/profile";

type SocialKey = FormSocialKey;

const SOCIALS: { key: SocialKey; label: string; icon: ReactNode }[] = [
  { key: "instagram", label: "Instagram", icon: <IconInstagram size={22} /> },
  { key: "x", label: "X", icon: <IconX size={22} /> },
  { key: "youtube", label: "YouTube", icon: <IconYoutube size={22} /> },
  { key: "snapchat", label: "Snapchat", icon: <IconSnapchat size={22} /> },
];

export default function ProfileSetupPage() {
  const router = useRouter();
  const toast = useToast();
  const user = useNest((s) => s.user);
  const setOnboarded = useNest((s) => s.setOnboarded);
  const [me, setMeDto] = useState<Dto.MeDto | null>(null);
  const [saving, setSaving] = useState(false);

  const [avatar, setAvatar] = useState<string>("");
  const [avatarType, setAvatarType] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [social, setSocial] = useState<SocialLinks>({});
  const [enabled, setEnabled] = useState<Record<SocialKey, boolean>>({ instagram: false, x: false, youtube: false, snapchat: false });
  const [showSocial, setShowSocial] = useState(true);
  const countries = useCountries();
  const [place, setPlace] = useState<PlaceValue>({ country: "", city: "", zipcode: "", location: null });
  const patchPlace = (p: Partial<PlaceValue>) => {
    setPlace((v) => ({ ...v, ...p }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[k as keyof typeof e];
      return next;
    });
  };
  const [errors, setErrors] = useState<{ name?: string; country?: string; city?: string; zipcode?: string; location?: string }>({});
  const [linkErrors, setLinkErrors] = useState<SocialErrors>({});

  // Prefill once per account from the store user, then the API profile (display name lives there only).
  const userId = user?.id;
  useEffect(() => {
    const u = useNest.getState().user;
    if (!userId || !u) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBio((v) => v || u.bio || "");
    if (u.avatar) setAvatar((v) => v || u.avatar!);
    if (u.social) {
      setSocial(u.social);
      setEnabled({
        instagram: !!u.social.instagram,
        x: !!u.social.x,
        youtube: !!u.social.youtube,
        snapchat: !!u.social.snapchat,
      });
    }
    if (u.location) {
      const l = u.location;
      setPlace({ location: l.address ? l : null, country: l.country ?? "", city: l.city ?? "", zipcode: l.zipcode ?? "" });
    }
    let cancelled = false;
    loadMe()
      .then((m) => {
        if (cancelled) return;
        setMeDto(m);
        setDisplayName((v) => v || m.displayName || `${m.firstName} ${m.lastName}`.trim());
      })
      .catch(() => {
        if (!cancelled) setDisplayName((v) => v || `${u.firstName} ${u.lastName}`.trim());
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const pickFile = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const f = await uploadAvatar(files[0]);
      setAvatar(f.url);
      setAvatarType(f.type);
      toast("Photo uploaded", "success");
    } catch (e) {
      toast(errorMessage(e, "Upload failed"), "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const rows = () =>
    Object.fromEntries(SOCIALS.map(({ key }) => [key, { url: social[key] ?? "", on: enabled[key] }])) as Record<
      SocialKey,
      { url: string; on: boolean }
    >;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const links = rows();
    const linkErrs = socialErrors(links);
    setLinkErrors(linkErrs);
    if (Object.keys(linkErrs).length) setShowSocial(true);
    // BUG-02: every field is checked in one pass; no request while any is invalid
    const errs: typeof errors = { ...placeErrors(countries, place) };
    if (!displayName.trim()) errs.name = "Display name is required";
    setErrors(errs);
    if (Object.keys(errs).length || Object.keys(linkErrs).length) return focusFirstError();
    setSaving(true);
    const nameErr = await displayNameError(displayName, me?.displayName);
    if (nameErr) {
      setErrors({ name: nameErr });
      setSaving(false);
      return focusFirstError();
    }
    setErrors({});
    try {
      await saveProfile(me, { displayName, bio, avatar, socials: links, location: place.location, city: place.city, country: place.country, zipcode: place.zipcode });
      setOnboarded(true);
      toast("You're all set!", "success");
      router.push("/dashboard");
    } catch (err) {
      const nameError = displayNameSaveError(err);
      const apiLinkErrs = socialFieldErrors(err);
      const fieldErrs = profileFieldErrors(err);
      if (nameError) setErrors({ name: nameError });
      else if (Object.keys(apiLinkErrs).length || Object.keys(fieldErrs).length) {
        setLinkErrors(apiLinkErrs);
        if (Object.keys(apiLinkErrs).length) setShowSocial(true);
        setErrors({ name: fieldErrs.displayName, country: fieldErrs.country, city: fieldErrs.city, zipcode: fieldErrs.zipcode, location: fieldErrs.address });
        focusFirstError();
      } else toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FlowPage title="Back" backHref="/onboarding/interests" width="sm">
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <DisplayTitle sub="Add your photo or Short Videos that recognize identity">Profile Setup</DisplayTitle>

        <div className="flex items-center gap-4">
          <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => pickFile(e.target.files)} />
          {avatar ? (
            <MediaThumb src={avatar} type={avatarType} size={120} onRemove={() => setAvatar("")} />
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex h-[120px] w-[120px] shrink-0 flex-col items-center justify-center gap-2 rounded-[18px] border border-dashed border-[#5a5a5a] bg-[#111] text-center transition hover:border-accent disabled:opacity-60"
            >
              <span className="grid h-9 w-9 place-items-center rounded-full border border-[#5a5a5a] text-text">
                {uploading ? <Spinner className="h-4 w-4" /> : <IconPlus size={16} />}
              </span>
              <span className="text-[11px] text-muted">{uploading ? "Uploading…" : "Upload Photo"}</span>
            </button>
          )}
          <PhotoGuidelineTile size={120} />
        </div>

        <Field label="Display Name" error={errors.name}>
          <Input placeholder="Enter" value={displayName} onChange={(e) => setDisplayName(e.target.value)} invalid={!!errors.name} />
        </Field>

        <Field label="Bio">
          <Textarea placeholder="Write A Bio" value={bio} max={200} onChange={(e) => setBio(e.target.value)} />
        </Field>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-medium text-text">
              Add Social Media <span className="font-normal text-muted">(Optional)</span>
            </p>
            <button type="button" onClick={() => setShowSocial((v) => !v)} className="text-[13px] text-text hover:text-accent">
              {showSocial ? "− Hide" : "+ Add"}
            </button>
          </div>
          {showSocial &&
            SOCIALS.map(({ key, label, icon }) => (
              <div key={key} className="flex flex-col gap-1">
              <div className={`flex h-[56px] items-center gap-3 rounded-full bg-surface pl-3 pr-3 ${linkErrors[key] ? "ring-1 ring-danger" : ""}`}>
                <span className="grid h-8 w-8 shrink-0 place-items-center">{icon}</span>
                <input
                  type="url"
                  placeholder="Enter URL"
                  aria-label={`${label} URL`}
                  value={social[key] ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSocial((s) => ({ ...s, [key]: v }));
                    if (v && !enabled[key]) setEnabled((en) => ({ ...en, [key]: true }));
                    if (linkErrors[key]) setLinkErrors((le) => ({ ...le, [key]: undefined }));
                  }}
                  aria-invalid={!!linkErrors[key]}
                  aria-describedby={linkErrors[key] ? `social-${key}-error` : undefined}
                  className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-text placeholder:text-dim"
                />
                <Toggle checked={enabled[key]} onChange={(v) => setEnabled((en) => ({ ...en, [key]: v }))} label={`Show ${label}`} />
              </div>
              {linkErrors[key] && (
                <p id={`social-${key}-error`} role="alert" className="pl-4 text-xs text-danger">
                  {linkErrors[key]}
                </p>
              )}
              </div>
            ))}
        </div>

        <PlaceBlock value={place} onChange={patchPlace} errors={errors} countries={countries} idPrefix="profile" />

        <Button type="submit" variant="white" block loading={saving} disabled={uploading} className="mt-4">
          Save &amp; Continue
        </Button>
      </form>
    </FlowPage>
  );
}
