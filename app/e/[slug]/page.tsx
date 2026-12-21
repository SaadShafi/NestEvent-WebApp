import { TrackingLanding } from "./tracking-landing";

/** Promoter links `{origin}/e/{slug}?ref={code}`: record the click, keep the ref, open the event. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const { ref } = await searchParams;
  return <TrackingLanding slug={slug} refCode={typeof ref === "string" ? ref : undefined} />;
}
