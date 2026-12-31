import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Every zone the browser knows and the server accepts, with `also` kept even where the browser's list lacks it. */
function timeZones(...also: string[]): string[] {
  // Optional call: browsers before 2022 have no list, and then only the saved zone and the device's are offered.
  const known = (Intl.supportedValuesOf?.("timeZone") ?? []).filter((z) => z === "UTC" || z.includes("/"));
  return [...new Set([...known, ...also])].sort();
}

/**
 * The zone, out of some 420. Drawn with the page, that many options took most of the tap that opens Settings, so until the
 * page has been up a second, or the box is touched, the list holds only the zone it shows.
 */
export function TimeZoneSelect({ value, also, onChange }: { value: string; also: string[]; onChange: (zone: string) => void }) {
  const [full, setFull] = useState(false);
  const fill = () => setFull(true);
  useEffect(() => {
    const soon = setTimeout(() => setFull(true), 1000);
    return () => clearTimeout(soon);
  }, []);
  return (
    <div className="relative w-fit max-w-full">
      <select
        aria-label="Timezone"
        aria-describedby="timezone-hint"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPointerDown={fill}
        onFocus={fill}
        className="min-h-11 max-w-full appearance-none bg-bg pr-8 text-base text-text [field-sizing:content]"
      >
        {(full ? timeZones(value, ...also) : [value]).map((z) => (
          <option key={z} value={z}>
            {z.replaceAll("_", " ")}
          </option>
        ))}
      </select>
      <ChevronDown size={18} aria-hidden className="pointer-events-none absolute top-3.5 right-1" />
    </div>
  );
}
