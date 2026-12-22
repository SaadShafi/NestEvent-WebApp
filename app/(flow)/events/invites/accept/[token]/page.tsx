import { AcceptEventInvite } from "./accept-invite";

/** Deep link of an event invite: `/events/invites/accept/<token>` → POST /events/invites/accept/:token → the event. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let t = token;
  try {
    t = decodeURIComponent(token);
  } catch {
    /* already decoded */
  }
  return <AcceptEventInvite token={t} />;
}
