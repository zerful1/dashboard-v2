import { describe, it, expect } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateInsightsReaders, invalidateNutritionReaders, invalidateSessionReaders } from "../src/hooks/invalidate";

// Settings can be built beside the page that writes, so its counts must go stale with the write.
describe("Settings' stored-data figures", () => {
  it.each([
    ["a weigh-in", invalidateInsightsReaders],
    ["a session", invalidateSessionReaders],
    ["a diary write", invalidateNutritionReaders],
  ])("are refreshed by %s", (_name, invalidate) => {
    const qc = new QueryClient();
    qc.setQueryData(["dataSummary", "u1"], {});
    invalidate(qc);
    expect(qc.getQueryState(["dataSummary", "u1"])?.isInvalidated).toBe(true);
  });
});
