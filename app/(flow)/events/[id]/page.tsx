import { EventDetails } from "./event-details";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const { ref } = await searchParams;
  return <EventDetails id={id} refCode={typeof ref === "string" ? ref : undefined} />;
}
