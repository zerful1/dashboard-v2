import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FoodCredits } from "@/features/nutrition/FoodCredits";
import { clientPath } from "./clientRoot";

describe("credits the licences ask for", () => {
  it("names and links both food databases and their licences", () => {
    render(<FoodCredits />);
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("Open Food Facts")).toContain("openfoodfacts.org");
    expect(href("ODbL")).toContain("opendatacommons.org");
    expect(href("CoFID 2021")).toContain("gov.uk");
    expect(href("Open Government Licence v3.0")).toContain("nationalarchives.gov.uk");
  });

  it("ships the food data's full wording, and the font's, barcode reader's and body drawings' licences", () => {
    const text = readFileSync(clientPath("public/licences.txt"), "utf8");
    expect(text).toContain("Contains public sector information licensed under the Open Government Licence v3.0");
    expect(text).toContain("SIL Open Font License, Version 1.1");
    expect(text).toContain("The Mona Sans Project Authors");
    expect(text).toContain("zxing-cpp");
    expect(text).toContain("Apache License");
    expect(text).toContain("Copyright (c) 2026 Jsplice / MuscleMap contributors");
    expect(text).toContain("The above copyright notice and this permission notice shall be included in all");
  });
});
