/** A list in a new order, given as its ids; one gone since is left out. */
export function inOrderOf<T extends { id: string }>(ids: readonly string[], list: readonly T[]): T[] {
  const byId = new Map(list.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is T => !!row);
}
