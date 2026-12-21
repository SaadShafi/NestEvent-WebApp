import { TicketValidityPage } from "./ticket-validity";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TicketValidityPage id={id} />;
}
