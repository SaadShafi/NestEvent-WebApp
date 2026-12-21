import { RefundStatusView } from "./refund-status";

export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <RefundStatusView orderId={orderId} />;
}
