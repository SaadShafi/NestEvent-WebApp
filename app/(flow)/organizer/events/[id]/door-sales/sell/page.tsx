import { SellTicket } from "./sell-ticket";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SellTicket id={id} />;
}
