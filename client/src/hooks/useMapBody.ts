import { useQuery } from "@tanstack/react-query";
import type { Sex } from "@dashboard/shared";
import { profileQuery } from "@/lib/profileQuery";

/** The body the muscle map draws: male until Settings says otherwise, and null while that is still on its way. */
export function useMapBody(): Sex | null {
  const { data, isLoading, errorUpdateCount } = useQuery(profileQuery);
  // Not once it has failed: the editor asks again as it opens, and waiting would take the map, and the editor, away.
  return isLoading && errorUpdateCount === 0 ? null : (data?.map_body ?? "male");
}
