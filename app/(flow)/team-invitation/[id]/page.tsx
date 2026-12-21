import { TeamInvitationView } from "./team-invitation";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamInvitationView id={id} />;
}
