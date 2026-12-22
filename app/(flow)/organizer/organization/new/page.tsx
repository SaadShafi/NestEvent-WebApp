"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { api, apiFieldErrors, errorMessage, isApiError } from "@/lib/api";
import { loadMyOrganizations, loadTaxonomy } from "@/lib/api/session";
import type { OrganizationDto, OrganizationInput } from "@/lib/api/types";
import { useNest } from "@/lib/store";
import { buildSocialsPayload, socialErrors, socialFieldErrors, socialsForCreate, type FormSocialKey } from "@/lib/socials";
import type { LocationValue } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Chip, Field, Input, PhoneInput, Select, Textarea, Toggle } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { PlaceBlock, useCountries, type PlaceValue } from "@/components/ui/place-fields";
import { focusFirstError } from "@/lib/focus-error";
import { locationPayload } from "@/lib/place";
import {
  ORG_BIO_MAX,
  ORG_IMAGE_ACCEPT,
  ORG_NAME_MAX,
  clearOrgDraft,
  imageFileError,
  loadOrgDraft,
  orgApiErrors,
  orgFormErrors,
  saveOrgDraft,
  type OrgDraft,
  type OrgErrors,
  type OrgFormValues,
} from "@/lib/org-form";
import { MediaThumb, PhotoGuidelineTile, UploadZone } from "@/components/ui/uploader";
import { useToast } from "@/components/ui/toast";
import { IconInstagram, IconSnapchat, IconX, IconYoutube } from "@/components/ui/icons";
import { e164, splitPhone, toApiMedia } from "../_lib/org-api";

type SocialKey = FormSocialKey;

const SOCIALS: { key: SocialKey; icon: ReactNode; label: string }[] = [
  { key: "instagram", icon: <IconInstagram size={22} />, label: "Instagram" },
  { key: "x", icon: <IconX size={22} />, label: "X" },
  { key: "youtube", icon: <IconYoutube size={22} />, label: "YouTube" },
  { key: "snapchat", icon: <IconSnapchat size={22} />, label: "Snapchat" },
];

export default function CreateOrganizationPage() {
  return (
    <Suspense fallback={null}>
      <CreateOrganization />
    </Suspense>
  );
}

/** Create (POST /organizations) or, with `?edit=<orgId>`, edit (PATCH /organizations/:id) an organization. */
function CreateOrganization() {
  const editId = useSearchParams().get("edit");
  const [initial, setInitial] = useState<OrganizationDto | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!editId) return;
    api.organizations
      .get(editId)
      .then(setInitial)
      .catch((e) => {
        setFailed(errorMessage(e));
        toast(errorMessage(e), "error");
      });
  }, [editId, toast]);

  if (editId && !initial) {
    return (
      <FlowPage title="Back" backHref={`/organizer/organization/${editId}/details`} width="sm">
        {failed ? <p className="text-text">{failed}</p> : <Spinner />}
      </FlowPage>
    );
  }
  return <OrganizationForm initial={initial} />;
}

const socialState = (o?: OrganizationDto | null) => {
  const v = (k: SocialKey) => ({ url: o?.socials?.[k] ?? "", on: !!o?.socials?.[k] });
  return { instagram: v("instagram"), x: v("x"), youtube: v("youtube"), snapchat: v("snapchat") };
};

function OrganizationForm({ initial }: { initial: OrganizationDto | null }) {
  const router = useRouter();
  const toast = useToast();
  const setActiveOrg = useNest((s) => s.setActiveOrg);
  const orgTypes = useNest((s) => s.taxonomy.org_type);
  const orgCategories = useNest((s) => s.taxonomy.org_category);
  const countries = useCountries();
  const editing = !!initial;
  // BUG-07: "Skip" keeps a local draft of a new organization; it is restored here
  const [draft] = useState<OrgDraft | null>(() => (initial ? null : loadOrgDraft()));
  const phone0 = draft?.phone !== undefined ? { dial: draft.dial ?? "+1", number: draft.phone } : splitPhone(initial?.phone);

  useEffect(() => {
    void loadTaxonomy("org_type");
    void loadTaxonomy("org_category");
  }, []);

  const [cover, setCover] = useState<string | undefined>(initial?.cover ?? draft?.cover);
  const [logo, setLogo] = useState<string | undefined>(initial?.logo ?? draft?.logo);
  const [name, setName] = useState(initial?.name ?? draft?.name ?? "");
  const [type, setType] = useState(initial?.type ?? draft?.type ?? "");
  const [description, setDescription] = useState(initial?.description ?? draft?.description ?? "");
  const [categories, setCategories] = useState<string[]>(initial?.categories ?? draft?.categories ?? []);
  const [email, setEmail] = useState(initial?.email ?? draft?.email ?? "");
  const [dial, setDial] = useState(phone0.dial);
  const [phone, setPhone] = useState(phone0.number);
  const [social, setSocial] = useState<Record<SocialKey, { url: string; on: boolean }>>(
    () => (draft?.socials as Record<SocialKey, { url: string; on: boolean }> | undefined) ?? socialState(initial),
  );
  const [socialRows, setSocialRows] = useState<SocialKey[]>(["instagram", "x", "youtube", "snapchat"]);
  const [place, setPlace] = useState<PlaceValue>(() => {
    const l = initial?.location;
    if (l) return { country: l.country ?? "", city: l.city ?? "", zipcode: l.zipcode ?? "", location: l.address ? { ...l, address: l.address } : null };
    return {
      country: draft?.country ?? "",
      city: draft?.city ?? "",
      zipcode: draft?.zipcode ?? "",
      location: (draft?.location as LocationValue | null | undefined) ?? null,
    };
  });
  const [errors, setErrors] = useState<OrgErrors>({});
  const [busy, setBusy] = useState(false);

  const clearError = (...keys: string[]) =>
    setErrors((e) => {
      if (!keys.some((k) => k in e)) return e;
      const next = { ...e } as Record<string, string>;
      for (const k of keys) delete next[k];
      return next;
    });
  const patchPlace = (p: Partial<PlaceValue>) => {
    setPlace((v) => ({ ...v, ...p }));
    clearError(...Object.keys(p));
  };
  const toggleCategory = (c: string) => {
    setCategories((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
    clearError("categories");
  };

  const values = (): OrgFormValues => ({ cover, logo, name, type, description, categories, email, phone, ...place });

  const skip = () => {
    const ok = saveOrgDraft({ ...values(), dial, socials: social });
    toast(ok ? "Draft saved. You can finish your organization later." : "Couldn't save a draft in this browser", ok ? "success" : "error");
    router.push("/dashboard");
  };

  const submit = async () => {
    // BUG-07: every mandatory field is checked in one pass; focus goes to the first error
    const errs: OrgErrors = orgFormErrors(values(), countries);
    for (const [k, msg] of Object.entries(socialErrors(social))) errs[`socials.${k}`] = msg!;
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstError();

    // BUG-01: on edit a cleared link is sent as null (remove); on create only filled links are sent
    const links = initial ? buildSocialsPayload(social, initial.socials) : socialsForCreate(social);
    setBusy(true);
    try {
      const [logoUrl, coverUrl] = await Promise.all([toApiMedia(logo, "org_logo", "logo"), toApiMedia(cover, "org_cover", "cover")]);
      const body: OrganizationInput = {
        name: name.trim(),
        type,
        description: description.trim(),
        categories,
        logo: logoUrl,
        cover: coverUrl,
        email: email.trim() || undefined,
        phone: e164(dial, phone),
        socials: links,
        location: { ...locationPayload(place), address: place.location?.address?.trim() ?? "", zipcode: place.zipcode.trim() },
      };
      if (initial) {
        await api.organizations.update(initial.id, body);
        await loadMyOrganizations();
        toast("Organization updated", "success");
        router.push(`/organizer/organization/${initial.id}/details`);
        return;
      }
      const org = await api.organizations.create(body);
      clearOrgDraft();
      // creating an organization makes the user a host
      api.users.setMode("host").catch(() => {});
      await loadMyOrganizations();
      setActiveOrg(org.id);
      toast("Organization saved", "success");
      router.push(`/organizer/organization/${org.id}/team`);
    } catch (e) {
      const fieldErrs: OrgErrors = { ...orgApiErrors(apiFieldErrors(e)) };
      for (const [k, m] of Object.entries(socialFieldErrors(e))) fieldErrs[`socials.${k}`] ??= m;
      if (isApiError(e, "ORGANIZATION_NAME_TAKEN")) fieldErrs.name = "An organization with this name already exists";
      if (isApiError(e, "INVALID_TAXONOMY")) {
        const d = (e.details ?? {}) as { type?: unknown; categories?: unknown };
        if (d.type || !d.categories) fieldErrs.type = "Choose a type from the list";
        if (d.categories) fieldErrs.categories = "Choose categories from the list";
      }
      if (Object.keys(fieldErrs).length) {
        setErrors(fieldErrs);
        focusFirstError();
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const imageRejected = (field: "cover" | "logo") => (message: string) => setErrors((e) => ({ ...e, [field]: message }));

  return (
    <FlowPage title="Back" backHref={initial ? `/organizer/organization/${initial.id}/details` : "/organizer/events"} width="sm">
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <DisplayTitle sub={editing ? "Update your organization profile." : "Start organization inside existing account."}>
            {editing ? "Edit" : "Create"}
            <br />
            Organization
          </DisplayTitle>
          {!editing && (
            <button type="button" onClick={skip} className="mt-2 shrink-0 text-sm font-medium text-muted hover:text-text">
              Skip
            </button>
          )}
        </div>
        {draft && !editing && <p className="-mt-3 text-xs text-muted">We restored the draft you saved earlier.</p>}

        <Field error={errors.cover}>
          <div data-field-error={errors.cover ? "true" : undefined}>
            {cover ? (
              <div className="relative h-[150px] overflow-hidden rounded-[28px] bg-surface">
                <Image src={cover} alt="" fill sizes="520px" className="object-cover" unoptimized />
                <button
                  type="button"
                  onClick={() => setCover(undefined)}
                  className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-text"
                >
                  Remove cover
                </button>
              </div>
            ) : (
              <UploadZone
                multiple={false}
                accept={ORG_IMAGE_ACCEPT}
                title="Upload Files"
                subtitle="Upload profile Cover (JPG or PNG, max 10 MB)"
                buttonLabel="Upload"
                validate={imageFileError}
                onRejected={imageRejected("cover")}
                className={errors.cover ? "ring-1 ring-danger" : undefined}
                onUploaded={(files) => {
                  if (!files[0]) return;
                  setCover(files[0].url);
                  clearError("cover");
                }}
              />
            )}
          </div>
        </Field>

        <Field label="Profile Picture" error={errors.logo}>
          <div className="flex items-center gap-3" data-field-error={errors.logo ? "true" : undefined}>
            {logo ? (
              <MediaThumb src={logo} size={90} onRemove={() => setLogo(undefined)} />
            ) : (
              <UploadZone
                multiple={false}
                accept={ORG_IMAGE_ACCEPT}
                validate={imageFileError}
                onRejected={imageRejected("logo")}
                className={`!h-[90px] !w-[90px] !rounded-[18px] !p-0 ${errors.logo ? "ring-1 ring-danger" : ""}`}
                onUploaded={(files) => {
                  if (!files[0]) return;
                  setLogo(files[0].url);
                  clearError("logo");
                }}
              >
                <span className="text-center text-[11px] leading-tight text-muted">
                  Upload
                  <br />
                  Logo
                </span>
              </UploadZone>
            )}
            <PhotoGuidelineTile size={90} />
          </div>
        </Field>

        <Field label="Organization Name" error={errors.name}>
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clearError("name");
            }}
            placeholder="NightBloom"
            maxLength={ORG_NAME_MAX}
            invalid={!!errors.name}
          />
        </Field>

        <Field label="Organization Type" error={errors.type}>
          <Select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              clearError("type");
            }}
            placeholder="Select type"
            aria-invalid={!!errors.type || undefined}
            options={(orgTypes ?? []).map((t) => ({ value: t.key, label: t.label }))}
          />
        </Field>

        <Field label="Bio" error={errors.description}>
          <Textarea
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              clearError("description");
            }}
            max={ORG_BIO_MAX}
            placeholder="Brand Bio And Purpose"
            aria-invalid={!!errors.description || undefined}
          />
        </Field>

        <Field label="Categories" error={errors.categories}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Categories" data-field-error={errors.categories ? "true" : undefined}>
            {(orgCategories ?? []).map((c) => (
              <Chip key={c.key} active={categories.includes(c.key)} removable onClick={() => toggleCategory(c.key)} size="md">
                {c.label}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Email Address (Optional)" error={errors.email}>
          <Input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError("email");
            }}
            placeholder="Enter Your Email"
            invalid={!!errors.email}
          />
        </Field>

        <Field label="Phone Number (Optional)" error={errors.phone}>
          <div data-field-error={errors.phone ? "true" : undefined}>
            <PhoneInput
              value={phone}
              onChange={(v) => {
                setPhone(v);
                clearError("phone");
              }}
              dial={dial}
              onDialChange={setDial}
            />
          </div>
        </Field>

        <Field
          label="Add Social Media (Optional)"
          action={
            <button
              type="button"
              className="text-xs font-medium text-text hover:text-accent"
              onClick={() => {
                const missing = SOCIALS.map((s) => s.key).find((k) => !socialRows.includes(k));
                if (missing) setSocialRows((r) => [...r, missing]);
                else toast("All social networks are already listed", "info");
              }}
            >
              + Add
            </button>
          }
        >
          <div className="flex flex-col gap-3">
            {socialRows.map((k) => {
              const s = SOCIALS.find((x) => x.key === k)!;
              return (
                <div key={k} className="flex flex-col gap-1">
                <div className={`flex h-13 items-center gap-3 rounded-full bg-surface pl-4 pr-3 ${errors[`socials.${k}`] ? "ring-1 ring-danger" : ""}`}>
                  <span className="shrink-0">{s.icon}</span>
                  <input
                    value={social[k].url}
                    onChange={(e) => {
                      const url = e.target.value;
                      setSocial((v) => ({ ...v, [k]: { url, on: v[k].on || (!v[k].url && !!url) } }));
                      if (errors[`socials.${k}`]) setErrors((er) => ({ ...er, [`socials.${k}`]: "" }));
                    }}
                    aria-invalid={!!errors[`socials.${k}`]}
                    aria-describedby={errors[`socials.${k}`] ? `social-${k}-error` : undefined}
                    placeholder="Enter URL"
                    aria-label={`${s.label} URL`}
                    className="h-full flex-1 bg-transparent text-sm text-text placeholder:text-dim"
                  />
                  <Toggle checked={social[k].on} onChange={(on) => setSocial((v) => ({ ...v, [k]: { ...v[k], on } }))} label={`Enable ${s.label}`} />
                </div>
                {errors[`socials.${k}`] && (
                  <p id={`social-${k}-error`} role="alert" className="pl-4 text-xs text-danger">
                    {errors[`socials.${k}`]}
                  </p>
                )}
                </div>
              );
            })}
          </div>
        </Field>

        <PlaceBlock value={place} onChange={patchPlace} errors={errors} countries={countries} zipRequired idPrefix="org" />

        <Button type="submit" variant="white" size="md" block className="mt-2" loading={busy}>
          Save & Continue
        </Button>
      </form>
    </FlowPage>
  );
}
