import { TeamInvitationById, TeamInvitationView } from "./team-invitation";

const isInviteId = (x: string) => /^[a-f0-9]{24}$/i.test(x);

/**
 * `/team-invitation/<x>`: an invite id (24 hex, from the in-app `team_invite` notification) opens the in-app
 * invitation; anything else is the emailed team invite token.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let token = id;
  try {
    token = decodeURIComponent(id);
  } catch {
    /* already decoded */
  }
  if (isInviteId(token)) return <TeamInvitationById id={token} />;
  return <TeamInvitationView token={token} />;
}
