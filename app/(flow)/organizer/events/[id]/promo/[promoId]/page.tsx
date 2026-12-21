import { PromoDetail } from "./promo-detail";

export default async function Page({ params }: { params: Promise<{ id: string; promoId: string }> }) {
  const { id, promoId } = await params;
  return <PromoDetail id={id} promoId={promoId} />;
}
