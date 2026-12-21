import { Suspense } from "react";
import { TicketIssued } from "./ticket-issued";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <TicketIssued id={id} />
    </Suspense>
  );
}
