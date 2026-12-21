import { Suspense } from "react";
import { AddValidityRule } from "./add-validity-rule";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <AddValidityRule id={id} />
    </Suspense>
  );
}
