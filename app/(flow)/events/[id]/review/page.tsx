import { WriteReview } from "./write-review";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WriteReview id={id} />;
}
