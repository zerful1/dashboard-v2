import { useQuery } from "@tanstack/react-query";
import type { Profile, Sex } from "@dashboard/shared";
import { profileQuery } from "@/lib/profileQuery";

/** Male until Settings says otherwise. */
export const bodyOf = (profile: Pick<Profile, "map_body"> | undefined): Sex => profile?.map_body ?? "male";

/** The body the muscle map draws, or null while the profile is still on its way. */
export function useMapBody(): Sex | null {
  const { data, isLoading, errorUpdateCount } = useQuery(profileQuery);
  // Not once it has failed: the editor asks again as it opens, and waiting would take the map, and the editor, away.
  return isLoading && errorUpdateCount === 0 ? null : bodyOf(data);
}
