"use client";

import { useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Chip, Field, Input, PhoneInput } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

type By = "email" | "phone";

const ERRORS: Record<string, string> = {
  RECIPIENT_NOT_FOUND: "No Nest account uses that email or phone. The recipient needs a Nest account first.",
  CANNOT_TRANSFER_TO_SELF: "You already own this ticket. Enter someone else's email or phone.",
  TICKET_NOT_TRANSFERABLE: "This ticket can't be transferred.",
  EVENT_ENDED: "This event is no longer accepting transfers.",
};

/** Gift a ticket to another Nest user (POST /tickets/:id/transfer). The QR is re-issued to the recipient. */
export function TransferModal({
  ticketId,
  open,
  onClose,
  onTransferred,
}: {
  ticketId: string;
  open: boolean;
  onClose: () => void;
  onTransferred: (recipientName: string) => void;
}) {
  const toast = useToast();
  const [by, setBy] = useState<By>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dial, setDial] = useState("+1");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const digits = phone.replace(/\D/g, "");
  const valid = by === "email" ? /^\S+@\S+\.\S+$/.test(email.trim()) : digits.length >= 6;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.tickets.transfer(ticketId, by === "email" ? { email: email.trim().toLowerCase() } : { phone: `${dial}${digits}` });
      const recipient = (r.recipient as { name?: string } | undefined)?.name ?? (by === "email" ? email.trim() : `${dial} ${phone}`);
      toast(`Ticket sent to ${recipient}`, "success");
      onTransferred(recipient);
    } catch (err) {
      const code = isApiError(err) ? err.code : "";
      setError(ERRORS[code] ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Transfer Ticket">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <p className="text-sm text-muted">
          Send this ticket to another Nest user. Their new QR code replaces yours, and the ticket leaves your tickets.
        </p>
        <div className="flex gap-2">
          <Chip size="sm" active={by === "email"} onClick={() => setBy("email")}>
            Email
          </Chip>
          <Chip size="sm" active={by === "phone"} onClick={() => setBy("phone")}>
            Phone
          </Chip>
        </div>
        {by === "email" ? (
          <Field label="Recipient email" error={error ?? undefined}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoFocus />
          </Field>
        ) : (
          <Field label="Recipient phone" error={error ?? undefined}>
            <PhoneInput value={phone} onChange={setPhone} dial={dial} onDialChange={setDial} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!valid}>
            Transfer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
