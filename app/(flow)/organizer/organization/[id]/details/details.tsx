"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, isApiError, uploadFile } from "@/lib/api";
import { memberFromApi } from "@/lib/api/mappers";
import { loadMyOrganizations, loadTaxonomy, taxonomyLabel } from "@/lib/api/session";
import type { MemberDto, OrganizationDto, OrgVerificationStateDto } from "@/lib/api/types";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { Avatar, Badge, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconCheck, IconEdit, IconPin, IconVerified } from "@/components/ui/icons";
import { TeamCard } from "../../../_components/team-card";

const FALLBACK_COVER = "/images/posters/crowd.jpg";

export function OrganizationDetails({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const isOwner = useNest((s) => s.myOrgs.find((o) => o.id === id)?.role === "owner");
  useNest((s) => s.taxonomy.org_type); // re-render once the type labels arrive
  const [org, setOrg] = useState<OrganizationDto | null>(null);
  const [team, setTeam] = useState<MemberDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);

  useEffect(() => {
    void loadTaxonomy("org_type");
    api.organizations
      .get(id)
      .then(setOrg)
      .catch((e) => setError(isApiError(e, "NOT_FOUND") ? "Organization not found." : errorMessage(e)));
    api.organizations
      .members(id)
      .then((list) => setTeam(list.filter((m) => m.role !== "owner")))
      .catch(() => setTeam([]));
  }, [id]);

  if (!org) {
    return (
      <FlowPage title="Details" backHref={error ? "/organizer/organization/new" : `/organizer/organization/${id}/team`} width="lg">
        {error ? <p className="text-text">{error}</p> : <Spinner />}
      </FlowPage>
    );
  }

  const cover = org.cover ?? FALLBACK_COVER;
  const locationText = org.location?.address || [org.location?.city, org.location?.country].filter(Boolean).join(", ");

  const removeMember = async (m: MemberDto) => {
    try {
      if (m.kind === "invite") await api.organizations.revokeInvite(id, m.id);
      else await api.organizations.removeMember(id, m.id);
      setTeam((t) => t.filter((x) => x.id !== m.id));
      toast(`${m.name} removed`, "info");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const deleteOrg = async () => {
    setBusyDelete(true);
    try {
      await api.organizations.remove(id);
      await loadMyOrganizations();
      toast(`${org.name} deleted`, "info");
      router.push("/dashboard");
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusyDelete(false);
    }
  };

  return (
    <FlowPage title="Details" backHref={`/organizer/organization/${id}/team`} width="lg">
      <div className="flex flex-col gap-8">
        <div className="relative h-[250px] w-full overflow-hidden rounded-[28px] bg-surface-2">
          <Image src={cover} alt="" fill sizes="900px" className="object-cover" unoptimized={!cover.startsWith("/images")} />
        </div>

        {/* Figma: Edit Profile belongs to the name / type / location block — right edge, bottom-aligned with the location line */}
        <div className="flex items-center gap-4">
          <span className="shrink-0 rounded-full border border-dashed border-[#5a5a5a] p-1">
            <Avatar src={org.logo} size={84} alt={org.name} className="sm:!h-[100px] sm:!w-[100px]" />
          </span>
          {/* Button stays on the right of the name/address column whenever that column is wide enough (container
              query, not viewport — the column is narrow on tablets); long addresses wrap inside their own column. */}
          <div className="@container min-w-0 flex-1">
            <div className="flex flex-col gap-3 @min-[480px]:flex-row @min-[480px]:items-end @min-[480px]:justify-between @min-[480px]:gap-6">
              <div className="flex min-w-0 flex-col gap-0.5 @min-[480px]:flex-1">
                <span className="inline-flex flex-wrap items-center gap-2 break-words font-display text-[24px] font-bold text-text sm:text-[28px]">
                  {org.name}
                  {org.verified && <IconVerified size={22} className="text-accent" />}
                </span>
                <span className="text-[15px] text-muted">{taxonomyLabel("org_type", org.type)}</span>
                {locationText && (
                  <span className="flex items-start gap-1 text-[15px] text-text" title={locationText}>
                    <IconPin size={16} className="mt-[3px] shrink-0 text-accent" />
                    <span className="line-clamp-2 min-w-0">{locationText}</span>
                  </span>
                )}
              </div>
              {isOwner && (
                <Button
                  variant="ghost"
                  size="sm"
                  href={`/organizer/organization/new?edit=${id}`}
                  icon={<IconEdit size={16} />}
                  className="h-9! shrink-0 self-start px-4! text-[15px]! font-medium! @min-[480px]:self-auto"
                >
                  Edit Profile
                </Button>
              )}
            </div>
          </div>
        </div>

        {org.description && <p className="max-w-[560px] text-[15px] leading-relaxed text-text">{org.description}</p>}

        <div className="flex max-w-[545px] flex-col gap-5">
          <h3 className="text-[20px] font-semibold text-text">Team List</h3>
          {team.length === 0 ? (
            <p className="rounded-[24px] bg-surface-2 px-5 py-5 text-sm text-dim">No team members added yet.</p>
          ) : (
            team.map((m) => <TeamCard key={m.id} member={memberFromApi(m)} large onDelete={isOwner ? () => removeMember(m) : undefined} />)
          )}
        </div>

        {isOwner && <VerificationSection orgId={id} onVerified={() => setOrg((o) => (o && !o.verified ? { ...o, verified: true } : o))} />}

        <Button variant="white" block className="mt-2 max-w-[545px]" onClick={() => router.push("/organizer/organization/success")}>
          Save & Continue
        </Button>

        {isOwner && (
          <button type="button" onClick={() => setDeleting(true)} className="max-w-[545px] text-sm font-medium text-danger hover:underline">
            Delete organization
          </button>
        )}
      </div>

      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete organization?">
        <p className="text-sm text-muted">
          {org.name} and its public profile will be removed. Organizations with upcoming events, unsettled orders or a balance can&apos;t be deleted.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="ghost" block onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button variant="danger" block onClick={deleteOrg} loading={busyDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </FlowPage>
  );
}

/* ------------------------------------------------------------------ */
/* Verified badge (optional): GET/PUT /verification, POST /verification/submit */
/* ------------------------------------------------------------------ */

const VERIFICATION_STATUS: Record<string, string> = {
  unverified: "Not verified",
  pending: "In review",
  approved: "Verified",
  rejected: "Rejected",
  changes_requested: "Changes requested",
  revoked: "Revoked",
};

function VerificationSection({ orgId, onVerified }: { orgId: string; onVerified: () => void }) {
  const toast = useToast();
  const [state, setState] = useState<OrgVerificationStateDto | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState<"save" | "submit" | "owner" | "registration" | null>(null);

  const verifiedCb = useRef(onVerified);
  useEffect(() => {
    verifiedCb.current = onVerified;
  });
  const apply = useCallback((s: OrgVerificationStateDto) => {
    setState(s);
    setBusinessName(s.businessName ?? "");
    setWebsite(s.website ?? "");
    if (s.verified) verifiedCb.current();
  }, []);

  useEffect(() => {
    api.organizations
      .verification(orgId)
      .then(apply)
      .catch(() => setState(null));
  }, [orgId, apply]);

  if (!state) return null;
  const locked = state.status === "pending" || state.status === "approved";

  const save = async () => {
    setBusy("save");
    try {
      apply(await api.organizations.saveVerification(orgId, { businessName: businessName.trim(), website: website.trim() }));
      toast("Verification details saved", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (kind: "owner" | "registration", file: File) => {
    setBusy(kind);
    try {
      const { key } = await uploadFile(file, "verification_document");
      apply(await api.organizations.saveVerification(orgId, kind === "owner" ? { ownerIdDocumentKey: key } : { businessRegistrationKey: key }));
      toast("Document uploaded", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    setBusy("submit");
    try {
      if (businessName.trim() !== (state.businessName ?? "") || website.trim() !== (state.website ?? "")) {
        await api.organizations.saveVerification(orgId, { businessName: businessName.trim(), website: website.trim() });
      }
      apply(await api.organizations.submitVerification(orgId));
      toast("Submitted for review", "success");
    } catch (e) {
      if (isApiError(e, "VERIFICATION_INCOMPLETE")) {
        const missing = Array.isArray(e.details) ? e.details.map(String) : [];
        toast(missing.length ? `Still needed: ${missing.join(", ")}` : errorMessage(e), "error");
        api.organizations.verification(orgId).then(apply).catch(() => {});
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex max-w-[545px] flex-col gap-4 rounded-[24px] bg-surface-2 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="inline-flex items-center gap-2 text-[20px] font-semibold text-text">
          Verified badge <IconVerified size={20} className="text-accent" />
        </h3>
        <Badge color={state.verified ? "green" : "dark"} className="shrink-0">
          {VERIFICATION_STATUS[state.status] ?? state.status}
        </Badge>
      </div>
      <p className="text-sm text-dim">Optional. Verification only adds the Verified badge — publishing and selling never wait for it.</p>
      {state.note && <p className="rounded-[18px] bg-accent/10 px-4 py-3 text-[13px] text-muted">{state.note}</p>}

      {state.checklist.length > 0 && (
        <ul className="flex flex-col gap-2">
          {state.checklist.map((c) => (
            <li key={c.key} className="flex items-center gap-2.5 text-sm">
              <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border", c.done ? "border-success bg-success text-white" : "border-dim")}>
                {c.done && <IconCheck size={12} />}
              </span>
              <span className={c.done ? "text-text" : "text-muted"}>
                {c.label}
                {!c.required && <span className="text-dim"> (optional)</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!locked && (
        <>
          <Field label="Legal business name">
            <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Night Bloom Events LLC" maxLength={120} />
          </Field>
          <Field label="Website">
            <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" inputMode="url" />
          </Field>
          <DocumentPicker
            label="Owner ID document"
            uploaded={state.ownerIdDocumentUploaded}
            busy={busy === "owner"}
            onPick={(f) => upload("owner", f)}
          />
          <DocumentPicker
            label="Business registration (optional)"
            uploaded={state.businessRegistrationUploaded}
            busy={busy === "registration"}
            onPick={(f) => upload("registration", f)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Button variant="ghost" onClick={save} loading={busy === "save"} disabled={!!busy}>
              Save
            </Button>
            <Button variant="white" onClick={submit} loading={busy === "submit"} disabled={!!busy}>
              Submit for review
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function DocumentPicker({ label, uploaded, busy, onPick }: { label: string; uploaded: boolean; busy: boolean; onPick: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3 rounded-full bg-surface px-5 py-3">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-text">{label}</span>
        <span className={cn("block text-xs", uploaded ? "text-success" : "text-dim")}>{uploaded ? "Uploaded" : "PDF or photo"}</span>
      </span>
      <input
        ref={ref}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => ref.current?.click()}
        className="shrink-0 text-xs font-medium text-accent hover:underline disabled:opacity-50"
      >
        {busy ? "Uploading…" : uploaded ? "Replace" : "Upload"}
      </button>
    </div>
  );
}
