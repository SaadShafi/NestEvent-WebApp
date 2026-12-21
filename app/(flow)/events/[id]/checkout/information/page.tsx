import { AdditionalInformation } from "./additional-information";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdditionalInformation id={id} />;
}
