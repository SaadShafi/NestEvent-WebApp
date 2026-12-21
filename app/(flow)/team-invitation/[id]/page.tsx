import { TeamInvitationView } from "./team-invitation";

/** `/team-invitation/<token>`: the segment is the team invite token. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let token = id;
  try {
    token = decodeURIComponent(id);
  } catch {
    /* already decoded */
  }
  return <TeamInvitationView token={token} />;
}
