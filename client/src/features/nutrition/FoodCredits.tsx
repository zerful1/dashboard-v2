import type { ReactNode } from "react";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  );
}

/** The credit both food databases ask for: each source named and linked, with its licence. */
export function FoodCredits() {
  return (
    <p className="mt-6 text-[13px] leading-snug text-muted">
      Contains information from <Out href="https://world.openfoodfacts.org">Open Food Facts</Out>, made available under the{" "}
      <Out href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</Out>, and from{" "}
      <Out href="https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid">CoFID 2021</Out>, public sector
      information licensed under the{" "}
      <Out href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</Out>.
    </p>
  );
}
