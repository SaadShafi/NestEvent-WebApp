"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { DraftEvent } from "@/lib/store";
import type { TicketGroup } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { IconEye, IconEyeOff } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { ChoiceTiles, InfoNote, StepShell } from "../../_lib/wizard-ui";
import { useDraft, WIZARD } from "../../_lib/use-draft";

/** Figma "Create Ticket Group": Group Name, Description, Visible / Hidden → Save Group (then Manage Group). */
export default function CreateTicketGroupPage() {
  return (
    <Suspense fallback={null}>
      <CreateGroup />
    </Suspense>
  );
}

function CreateGroup() {
  const editId = useSearchParams().get("edit");
  const { draft, patch, ready } = useDraft();
  const existing = editId ? draft?.ticketGroups?.find((g) => g.id === editId) : undefined;
  return (
    <StepShell
      back={existing ? `${WIZARD.ticketGroupsManage}?id=${existing.id}` : WIZARD.ticketGroups}
      title={
        existing ? (
          "Edit Ticket Group"
        ) : (
          <>
            Create
            <br />
            Ticket Group
          </>
        )
      }
    >
      {ready && draft ? <GroupForm key={existing?.id ?? "new"} draft={draft} patch={patch} existing={existing} /> : <p className="text-dim">Loading…</p>}
    </StepShell>
  );
}

function GroupForm({ draft, patch, existing }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void; existing?: TicketGroup }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [visibility, setVisibility] = useState<"visible" | "hidden">(existing?.visible === false ? "hidden" : "visible");
  const [error, setError] = useState<string>();

  const save = () => {
    const list = draft.ticketGroups ?? [];
    if (!name.trim()) return setError("Enter a group name");
    if (list.some((g) => g.id !== existing?.id && g.name.toLowerCase() === name.trim().toLowerCase())) return setError("A group with this name already exists");
    const group: TicketGroup = {
      id: existing?.id ?? uid("tg"),
      name: name.trim(),
      description: description.trim() || undefined,
      visible: visibility === "visible",
      ticketIds: existing?.ticketIds ?? [],
    };
    patch({ ticketGroups: existing ? list.map((g) => (g.id === group.id ? group : g)) : [...list, group] });
    toast(existing ? "Group updated" : "Group created — now add tickets", "success");
    router.push(`${WIZARD.ticketGroupsManage}?id=${group.id}`);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label="Group Name" error={error}>
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          placeholder="Eg VIP Experience"
          maxLength={40}
          invalid={!!error}
        />
      </Field>
      <Field label="Description (Optional)">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} max={200} placeholder="What's included in this group" />
      </Field>
      <Field label="Group Visibility">
        <ChoiceTiles
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: "visible", label: "Visible", sub: "Shown to guests", icon: <IconEye size={22} /> },
            { value: "hidden", label: "Hidden", sub: "Tickets listed on their own", icon: <IconEyeOff size={22} /> },
          ]}
        />
      </Field>
      <InfoNote>Visible groups will be shown on the event page and checkout.</InfoNote>
      <Button type="submit" variant="primary" size="lg" block className="mt-2">
        Save Group
      </Button>
    </form>
  );
}
