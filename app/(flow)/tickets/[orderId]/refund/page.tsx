import { RequestRefund } from "./request-refund";

export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <RequestRefund orderId={orderId} />;
}
