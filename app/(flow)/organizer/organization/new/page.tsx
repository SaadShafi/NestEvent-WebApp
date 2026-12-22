"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { loadMyOrganizations, loadTaxonomy } from "@/lib/api/session";
import type { OrganizationDto, OrganizationInput } from "@/lib/api/types";
import { useNest } from "@/lib/store";
import { buildSocialsPayload, socialErrors, socialFieldErrors, socialsForCreate, type FormSocialKey } from "@/lib/socials";
import type { LocationValue } from "@/lib/types";
import { isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Chip, Field, Input, PhoneInput, Select, Textarea, Toggle } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { LocationInput } from "@/components/ui/location-input";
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
  const editing = !!initial;
  const phone0 = splitPhone(initial?.phone);

  useEffect(() => {
    void loadTaxonomy("org_type");
    void loadTaxonomy("org_category");
  }, []);

  const [cover, setCover] = useState<string | undefined>(initial?.cover);
  const [logo, setLogo] = useState<string | undefined>(initial?.logo);
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState(initial?.type ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [categories, setCategories] = useState<string[]>(initial?.categories ?? []);
  const [email, setEmail] = useState(initial?.email ?? "");
  const [dial, setDial] = useState(phone0.dial);
  const [phone, setPhone] = useState(phone0.number);
  const [social, setSocial] = useState<Record<SocialKey, { url: string; on: boolean }>>(() => socialState(initial));
  const [socialRows, setSocialRows] = useState<SocialKey[]>(["instagram", "x", "youtube", "snapchat"]);
  const [country, setCountry] = useState(initial?.location?.country ?? "");
  const [city, setCity] = useState(initial?.location?.city ?? "");
  const [location, setLocation] = useState<LocationValue | null>(
    initial?.location?.address ? { ...initial.location, address: initial.location.address } : null,
  );
  const [zipcode, setZipcode] = useState(initial?.location?.zipcode ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const toggleCategory = (c: string) => setCategories((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));

  const onLocation = (v: LocationValue | null) => {
    setLocation(v);
    if (v) {
      if (v.country) setCountry(v.country);
      if (v.city) setCity(v.city);
      if (v.zipcode) setZipcode(v.zipcode);
    }
  };

  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Organization name is required";
    if (!type) errs.type = "Choose an organization type";
    if (email && !isEmail(email)) errs.email = "Enter a valid email";
    for (const [k, msg] of Object.entries(socialErrors(social))) errs[`socials.${k}`] = msg!;
    setErrors(errs);
    if (Object.keys(errs).length) return toast("Please fix the highlighted fields", "error");

    // BUG-01: on edit a cleared link is sent as null (remove); on create only filled links are sent
    const links = initial ? buildSocialsPayload(social, initial.socials) : socialsForCreate(social);
    const address = location?.address ?? [city, country].filter(Boolean).join(", ");
    setBusy(true);
    try {
      const [logoUrl, coverUrl] = await Promise.all([toApiMedia(logo, "org_logo", "logo"), toApiMedia(cover, "org_cover", "cover")]);
      const body: OrganizationInput = {
        name: name.trim(),
        type,
        description: description.trim() || undefined,
        categories,
        logo: logoUrl,
        cover: coverUrl,
        email: email.trim() || undefined,
        phone: e164(dial, phone),
        socials: links,
        location:
          address || zipcode
            ? { address: address || undefined, lat: location?.lat, lng: location?.lng, country: country || undefined, city: city || undefined, zipcode: zipcode || undefined }
            : undefined,
      };
      if (initial) {
        await api.organizations.update(initial.id, body);
        await loadMyOrganizations();
        toast("Organization updated", "success");
        router.push(`/organizer/organization/${initial.id}/details`);
        return;
      }
      const org = await api.organizations.create(body);
      // creating an organization makes the user a host
      api.users.setMode("host").catch(() => {});
      await loadMyOrganizations();
      setActiveOrg(org.id);
      toast("Organization saved", "success");
      router.push(`/organizer/organization/${org.id}/team`);
    } catch (e) {
      if (isApiError(e, "ORGANIZATION_NAME_TAKEN")) setErrors({ name: "An organization with this name already exists" });
      else if (isApiError(e, "INVALID_TAXONOMY")) setErrors({ type: "Choose a type and categories from the list" });
      else {
        const linkErrs = socialFieldErrors(e);
        if (Object.keys(linkErrs).length) {
          setErrors(Object.fromEntries(Object.entries(linkErrs).map(([k, m]) => [`socials.${k}`, m!])));
          return;
        }
      }
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowPage title="Back" backHref={initial ? `/organizer/organization/${initial.id}/details` : "/organizer/events"} width="sm">
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <DisplayTitle sub={editing ? "Update your organization profile." : "Start organization inside existing account."}>
          {editing ? "Edit" : "Create"}
          <br />
          Organization
        </DisplayTitle>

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
            accept="image/*"
            title="Upload Files"
            subtitle="Upload profile Cover"
            buttonLabel="Upload"
            onUploaded={(files) => files[0] && setCover(files[0].url)}
          />
        )}

        <Field label="Profile Picture">
          <div className="flex items-center gap-3">
            {logo ? (
              <MediaThumb src={logo} size={90} onRemove={() => setLogo(undefined)} />
            ) : (
              <UploadZone
                multiple={false}
                accept="image/*"
                className="!h-[90px] !w-[90px] !rounded-[18px] !p-0"
                onUploaded={(files) => files[0] && setLogo(files[0].url)}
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
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="NightBloom" invalid={!!errors.name} />
        </Field>

        <Field label="Organization Type" error={errors.type}>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="Select type"
            options={(orgTypes ?? []).map((t) => ({ value: t.key, label: t.label }))}
          />
        </Field>

        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} max={200} placeholder="Brand Bio And Purpose" />
        </Field>

        <Field label="Categories">
          <div className="flex flex-wrap gap-2">
            {(orgCategories ?? []).map((c) => (
              <Chip key={c.key} active={categories.includes(c.key)} removable onClick={() => toggleCategory(c.key)} size="md">
                {c.label}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="Email Address" error={errors.email}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter Your Email" invalid={!!errors.email} />
        </Field>

        <Field label="Phone Number">
          <PhoneInput value={phone} onChange={setPhone} dial={dial} onDialChange={setDial} />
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

        <div className="grid grid-cols-2 gap-3">
          <Field label="Country">
            <Input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country" />
          </Field>
          <Field label="City">
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" />
          </Field>
        </div>

        <Field label="Location">
          <LocationInput value={location} onChange={onLocation} placeholder="Enter Location" />
        </Field>

        <Field label="Zipcode">
          <Input value={zipcode} onChange={(e) => setZipcode(e.target.value)} placeholder="Enter" />
        </Field>

        <Button type="submit" variant="white" size="md" block className="mt-2" loading={busy}>
          Save & Continue
        </Button>
      </form>
    </FlowPage>
  );
}
