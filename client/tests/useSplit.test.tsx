import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { useSplit } from "../src/hooks/useSplit";
import * as apiModule from "../src/lib/api";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

afterEach(() => vi.restoreAllMocks());

describe("useSplit", () => {
  it("refreshes the weekly review, whose training target is the split's, after a save", async () => {
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path === "/api/split") return DEFAULT_SPLIT;
      throw new Error(`unexpected ${path}`);
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const review = ["insightsReview", "u1", "last"];
    qc.setQueryData(review, {});
    const { result } = renderHook(() => useSplit(), {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });

    result.current.saveSplit.mutate(DEFAULT_SPLIT);

    await waitFor(() => expect(qc.getQueryState(review)?.isInvalidated).toBe(true));
  });
});
