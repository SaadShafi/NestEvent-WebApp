import { DoorSalesDashboard } from "./dashboard";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DoorSalesDashboard id={id} />;
}
