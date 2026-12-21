"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { memberFromApi } from "@/lib/api/mappers";
import type { EventDto, MemberDto } from "@/lib/api/types";
import type { TeamMember } from "@/lib/types";
import { cn, isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Chip, Field, Input, PhoneInput, Toggle } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle, Modal, Spinner } from "@/components/ui/primitives";
import { MediaThumb, PhotoGuidelineTile, UploadZone } from "@/components/ui/uploader";
import { useToast } from "@/components/ui/toast";
import { IconClose, IconGrid, IconUser } from "@/components/ui/icons";
import { ROLE_SUBTITLE, TeamCard } from "../../../_components/team-card";
import { ROLE_TO_API, e164, toApiMedia } from "../../_lib/org-api";

const ROLES: { value: TeamMember["role"]; icon: typeof IconUser }[] = [
  { value: "Event Manager", icon: IconUser },
  { value: "Door Manager", icon: IconGrid },
];

export function TeamRoles({ id }: { id: string }) {
  return (
    <FlowPage title="Back" backHref={`/organizer/organization/new?edit=${id}`} width="sm">
      <TeamForm id={id} />
    </FlowPage>
  );
}

/** Team & Roles: GET /organizations/:id/members (members + pending invites), invite by email, edit / remove / revoke / resend. */
function TeamForm({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();

  const [team, setTeam] = useState<MemberDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [events, setEvents] = useState<EventDto[]>([]);
  const [avatar, setAvatar] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [dial, setDial] = useState("+1");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<TeamMember["role"] | null>("Event Manager");
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [canSellAtDoor, setCanSellAtDoor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<MemberDto | null>(null);

  const load = useCallback(() => {
    api.organizations
      .members(id)
      .then((list) => {
        setTeam(list.filter((m) => m.role !== "owner"));
        setLoadError(null);
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, [id]);

  useEffect(() => {
    load();
    api.events
      .ofOrganization(id, { tab: "all", limit: 100 })
      .then((r) => setEvents(r.data.filter((e) => e.status !== "cancelled")))
      .catch(() => setEvents([]));
  }, [id, load]);

  const addMember = async () => {
    if (!name.trim()) return toast("Enter the point of contact name", "error");
    if (!isEmail(email.trim())) return toast("Enter a valid email address", "error");
    if (!phone.trim()) return toast("Enter a phone number", "error");
    if (!role) return toast("Select a role", "error");
    setBusy(true);
    try {
      const photo = await toApiMedia(avatar, "team_photo", "team-photo");
      await api.organizations.inviteMember(id, {
        name: name.trim(),
        email: email.trim(),
        phone: e164(dial, phone),
        avatar: photo,
        role: ROLE_TO_API[role],
        eventIds,
        canSellAtDoor,
      });
      toast(`Invitation sent to ${email.trim()}`, "success");
      setName("");
      setEmail("");
      setPhone("");
      setAvatar(undefined);
      setRole("Event Manager");
      setEventIds([]);
      setCanSellAtDoor(false);
      load();
    } catch (e) {
      toast(isApiError(e, "MEMBER_EXISTS") ? "This email is already on the team" : errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m: MemberDto) => {
    try {
      if (m.kind === "invite") await api.organizations.revokeInvite(id, m.id);
      else await api.organizations.removeMember(id, m.id);
      toast(m.kind === "invite" ? `Invitation to ${m.email} revoked` : `${m.name} removed`, "info");
      setTeam((t) => t?.filter((x) => x.id !== m.id) ?? t);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const resend = async (m: MemberDto) => {
    try {
      await api.organizations.resendInvite(id, m.id);
      toast(`Invitation resent to ${m.email}`, "success");
      load();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <DisplayTitle sub="Point of contact and team assignment.">Team & Roles</DisplayTitle>

      <div className="flex items-center gap-3">
        {avatar ? (
          <MediaThumb src={avatar} size={110} onRemove={() => setAvatar(undefined)} />
        ) : (
          <UploadZone
            multiple={false}
            accept="image/*"
            className="!h-[110px] !w-[110px] !rounded-[18px] !p-0"
            onUploaded={(files) => files[0] && setAvatar(files[0].url)}
          >
            <span className="text-center text-[11px] leading-tight text-muted">
              Upload
              <br />
              Photo
            </span>
          </UploadZone>
        )}
        <PhotoGuidelineTile size={110} />
      </div>

      <Field label="Point Of Contact">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" />
      </Field>
      <Field label="Email Address">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter Your Email" />
      </Field>
      <Field label="Phone Number">
        <PhoneInput value={phone} onChange={setPhone} dial={dial} onDialChange={setDial} />
      </Field>

      <Field label="Select Their Role">
        <RolePicker value={role} onChange={setRole} />
      </Field>

      <ScopeFields events={events} eventIds={eventIds} onEventIds={setEventIds} canSellAtDoor={canSellAtDoor} onCanSellAtDoor={setCanSellAtDoor} />

      <button
        type="button"
        onClick={addMember}
        disabled={busy}
        className="h-13 rounded-full border border-accent text-[15px] font-semibold text-accent transition hover:bg-accent/10 disabled:opacity-50"
      >
        {busy ? "Sending invitation…" : "+ Add team member"}
      </button>
      <p className="-mt-3 text-xs text-dim">They get an email link (valid 72 hours) and join once they accept with the same email.</p>

      <div className="flex flex-col gap-3">
        <h3 className="text-[15px] font-medium text-text">Team List</h3>
        {!team ? (
          loadError ? (
            <p className="rounded-[24px] bg-surface-2 px-5 py-5 text-sm text-danger">{loadError}</p>
          ) : (
            <Spinner />
          )
        ) : team.length === 0 ? (
          <p className="rounded-[24px] bg-surface-2 px-5 py-5 text-sm text-dim">No team members yet. Fill the form above and add one.</p>
        ) : (
          team.map((m) => (
            <div key={m.id} className="flex flex-col gap-1.5">
              <TeamCard member={memberFromApi(m)} onDelete={() => remove(m)} />
              <MemberMeta member={m} onResend={() => resend(m)} onEdit={() => setEditing(m)} />
            </div>
          ))
        )}
      </div>

      <Button variant="white" block onClick={() => router.push(`/organizer/organization/${id}/details`)} className="mt-2">
        Save & Continue
      </Button>

      <EditMemberModal
        orgId={id}
        member={editing}
        events={events}
        onClose={() => setEditing(null)}
        onSaved={(m) => {
          setTeam((t) => t?.map((x) => (x.id === m.id ? { ...x, ...m } : x)) ?? t);
          setEditing(null);
        }}
      />
    </div>
  );
}

function RolePicker({ value, onChange }: { value: TeamMember["role"] | null; onChange: (r: TeamMember["role"] | null) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {ROLES.map((r) => {
        const active = value === r.value;
        const Icon = r.icon;
        return (
          <button
            key={r.value}
            type="button"
            onClick={() => onChange(active ? null : r.value)}
            className={cn(
              "flex h-[62px] items-center gap-3 rounded-full px-2.5 pr-5 text-left transition",
              active ? "bg-accent-gradient text-white" : "bg-surface-2 text-text hover:bg-surface-3",
            )}
          >
            <span className={cn("grid h-11 w-11 place-items-center rounded-full", active ? "bg-white/20" : "bg-surface")}>
              <Icon size={22} />
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-[16px] font-semibold">{r.value}</span>
              <span className={cn("text-xs", active ? "text-white/85" : "text-dim")}>{ROLE_SUBTITLE[r.value]}</span>
            </span>
            {active && <IconClose size={14} />}
          </button>
        );
      })}
    </div>
  );
}

/** Event scope (empty = all events) + "can sell at the door". */
function ScopeFields({
  events,
  eventIds,
  onEventIds,
  canSellAtDoor,
  onCanSellAtDoor,
}: {
  events: EventDto[];
  eventIds: string[];
  onEventIds: (v: string[]) => void;
  canSellAtDoor: boolean;
  onCanSellAtDoor: (v: boolean) => void;
}) {
  return (
    <>
      {events.length > 0 && (
        <Field label="Events" hint={eventIds.length ? undefined : "All events of the organization"}>
          <div className="flex flex-wrap gap-2">
            <Chip active={eventIds.length === 0} onClick={() => onEventIds([])} size="md">
              All events
            </Chip>
            {events.map((e) => (
              <Chip
                key={e.id}
                active={eventIds.includes(e.id)}
                onClick={() => onEventIds(eventIds.includes(e.id) ? eventIds.filter((x) => x !== e.id) : [...eventIds, e.id])}
                size="md"
              >
                {e.title}
              </Chip>
            ))}
          </div>
        </Field>
      )}
      <div className="flex items-center gap-4 rounded-[24px] bg-surface-2 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-text">Can sell at the door</p>
          <p className="text-xs text-dim">Sell tickets for cash or card at the venue</p>
        </div>
        <Toggle checked={canSellAtDoor} onChange={onCanSellAtDoor} label="Can sell at the door" />
      </div>
    </>
  );
}

function MemberMeta({ member, onResend, onEdit }: { member: MemberDto; onResend: () => void; onEdit: () => void }) {
  const scope = member.eventIds.length ? `${member.eventIds.length} event${member.eventIds.length > 1 ? "s" : ""}` : "All events";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-xs text-dim">
      {member.kind === "invite" ? (
        <>
          <span className="text-accent">
            Invitation pending
            {member.inviteExpiresAt
              ? ` · expires ${new Date(member.inviteExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
              : ""}
          </span>
          <button type="button" onClick={onResend} className="font-medium text-text hover:text-accent">
            Resend
          </button>
        </>
      ) : (
        <span>Active</span>
      )}
      <span>
        {scope}
        {member.canSellAtDoor ? " · Door sales" : ""}
      </span>
      <button type="button" onClick={onEdit} className="font-medium text-text hover:text-accent">
        Edit
      </button>
    </div>
  );
}

function EditMemberModal({
  orgId,
  member,
  events,
  onClose,
  onSaved,
}: {
  orgId: string;
  member: MemberDto | null;
  events: EventDto[];
  onClose: () => void;
  onSaved: (m: MemberDto) => void;
}) {
  return (
    <Modal open={!!member} onClose={onClose} title="Edit team member">
      {member && <EditMemberForm key={member.id} orgId={orgId} member={member} events={events} onSaved={onSaved} />}
    </Modal>
  );
}

function EditMemberForm({ orgId, member, events, onSaved }: { orgId: string; member: MemberDto; events: EventDto[]; onSaved: (m: MemberDto) => void }) {
  const toast = useToast();
  const [role, setRole] = useState<TeamMember["role"] | null>(member.role === "door_manager" ? "Door Manager" : "Event Manager");
  const [eventIds, setEventIds] = useState<string[]>(member.eventIds);
  const [canSellAtDoor, setCanSellAtDoor] = useState(member.canSellAtDoor);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!role) return toast("Select a role", "error");
    setBusy(true);
    try {
      const patch = { role: ROLE_TO_API[role], eventIds, canSellAtDoor };
      const updated = await api.organizations.updateMember(orgId, member.id, patch);
      toast(`${member.name} updated`, "success");
      onSaved({ ...member, ...patch, ...updated });
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto">
      <p className="-mt-2 text-sm text-muted">
        {member.name} · {member.email}
      </p>
      <RolePicker value={role} onChange={setRole} />
      <ScopeFields events={events} eventIds={eventIds} onEventIds={setEventIds} canSellAtDoor={canSellAtDoor} onCanSellAtDoor={setCanSellAtDoor} />
      <Button variant="white" block onClick={save} loading={busy}>
        Save
      </Button>
    </div>
  );
}
