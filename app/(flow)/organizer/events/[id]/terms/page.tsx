import { EventTermsPage } from "./event-terms";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventTermsPage id={id} />;
}
