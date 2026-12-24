import { useQuery } from "@tanstack/react-query";
import type { Sex } from "@dashboard/shared";
import { profileQuery } from "@/lib/profileQuery";

/** The body the muscle map draws: male until Settings says otherwise, and null while that is still on its way. */
export function useMapBody(): Sex | null {
  const { data, isLoading } = useQuery(profileQuery);
  return isLoading ? null : (data?.map_body ?? "male");
}
