import type { ReactNode } from "react";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline decoration-raised underline-offset-2">
      {children}
    </a>
  );
}

/** The credit both food databases ask for, kept short; public/licences.txt has the full wording. */
export function FoodCredits() {
  return (
    <p className="mt-6 text-[0.8125rem] leading-snug text-muted">
      Food data: <Out href="https://world.openfoodfacts.org">Open Food Facts</Out> (
      <Out href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</Out>),{" "}
      <Out href="https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid">CoFID 2021</Out> (
      <Out href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</Out>)
    </p>
  );
}
