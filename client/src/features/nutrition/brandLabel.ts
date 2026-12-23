/** Open Food Facts' brand slugs for display: "aldi, ashfield-farm" is "Aldi". The stored brand keeps its own spelling. */
export function brandLabel(brand: string | null | undefined): string | null {
  const first = (brand ?? "").split(",").map((b) => b.trim()).find((b) => b !== "");
  if (!first) return null;
  // Capitals mean somebody typed it that way.
  if (/\p{Lu}/u.test(first)) return first;
  return first
    // A slug drops the apostrophe: "sainsbury-s". One letter before it is initials ("m-s"), not a possessive.
    .replace(/(\p{L}{2})-s(?=-|$)/gu, "$1's")
    .replaceAll("-", " ")
    .replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}
