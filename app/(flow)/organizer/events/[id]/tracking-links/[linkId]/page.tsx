import { LinkPerformance } from "./link-performance";

export default async function Page({ params }: { params: Promise<{ id: string; linkId: string }> }) {
  const { id, linkId } = await params;
  return <LinkPerformance id={id} linkId={linkId} />;
}
