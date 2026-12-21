import { TrackingLinks } from "./tracking-links";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TrackingLinks id={id} />;
}
