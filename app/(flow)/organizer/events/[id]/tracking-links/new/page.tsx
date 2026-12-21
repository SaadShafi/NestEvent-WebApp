import { CreateTrackingLink } from "./create-tracking-link";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CreateTrackingLink id={id} />;
}
