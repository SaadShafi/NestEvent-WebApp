import { TeamInvitationView } from "@/app/(flow)/team-invitation/[id]/team-invitation";

/** Landing of the emailed team invitation link: `{PUBLIC_WEB_ORIGIN}/team/accept?token=…`. */
export default async function TeamAcceptPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <TeamInvitationView token={(Array.isArray(token) ? token[0] : token) ?? ""} />;
}
