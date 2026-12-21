import { Suspense } from "react";
import { CreateBoost } from "./create-boost";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <CreateBoost />
    </Suspense>
  );
}
