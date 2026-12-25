import { useSystem } from "@/components/system-provider";
import { getPendingInvitation } from "@/lib/groups";
import { Redirect } from "expo-router";

export default function Index() {
  const system = useSystem();

  if (!system.supabaseConnector.hasLocalSession()) {
    return <Redirect href="/login" />;
  }

  const groupId = getPendingInvitation(system);

  if (groupId) {
    return <Redirect href={{ pathname: "/protected/groups/[groupId]/import", params: { groupId } }} />;
  }

  return <Redirect href="/protected" />;
}
