import { DoorSalesSetup } from "./door-sales";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DoorSalesSetup id={id} />;
}
